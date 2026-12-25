import { parseObservedDateTime } from '../dates.ts';
import { decodeHtmlEntities, flattenHtmlBlocks, stripTags } from '../html.ts';
import { emptyObservedLists, normalizePersonList, type ObservedFactPatch, type ObservedPerson } from '../observed.ts';
import { IncompleteListingError, reportAdapterDiscard, type AdapterContext, type RawEvent, type RawOccurrence } from '../types.ts';
import { parseCanalProgrammeConcerts, parseScheduleDates } from './teatros-canal.ts';
import { sourceConflict } from './conflicts.ts';
import { normalizeText } from '../../lib/domain/normalize.ts';
import { madridToday } from '../../lib/domain/dates.ts';

export const CDCM_ROOT = 'https://www.cdcm.madrid';
export const CDCM_CANAL_LIST = `${CDCM_ROOT}/teatroscanal/programacion/categoria/musica`;
export const CDCM_ESCORIAL_LIST = `${CDCM_ROOT}/auditorioescorial/programacion`;
const METADATA_ORIGIN = 'https://origin202603-cdcm.cdcm.madrid';
type Site = 'teatroscanal' | 'auditorioescorial';
function siteFor(sourceId: string): Site {
  if(sourceId === 'teatros-canal') return 'teatroscanal';
  if(sourceId === 'teatro-auditorio-escorial') return 'auditorioescorial';
  throw new Error('CDCM: fuente no permitida');
}
export function isCdcmUrl(url: string): boolean {
  try { return new URL(url).origin === CDCM_ROOT; } catch { return false; }
}
function publicUrl(value: unknown, site: Site, metadata = false): string | undefined {
  if(typeof value !== 'string') return undefined;
  try {
    const u = new URL(decodeHtmlEntities(value), CDCM_ROOT);
    if(u.username || u.password || u.port || u.search || u.hash ||
      (u.origin !== CDCM_ROOT && !(metadata && u.origin === METADATA_ORIGIN)) ||
      !new RegExp(`^/${site}/espectaculo/[a-z0-9-]+/?$`).test(u.pathname)) return undefined;
    return `${CDCM_ROOT}${u.pathname.replace(/\/$/, '')}`;
  } catch { return undefined; }
}
function jsonScripts(body: string, type: string): Record<string, any>[] {
  const out: Record<string, any>[] = [];
  for(const m of body.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let doc: unknown;
    try { doc = JSON.parse(m[1]!); } catch { throw Error('CDCM: JSON-LD inválido'); }
    const nodes = Array.isArray(doc) ? doc : [doc];
    for(const n of nodes) if(n && typeof n === 'object' && n['@type'] === type) out.push(n);
  }
  return out;
}
/** Balanced, source-local field extraction: nested room/media articles cannot end a ficha. */
function elements(body: string, className: string): string[] {
  const result: string[] = [];
  const open = /<(div|article|section|p|span)\b[^>]*class=["']([^"']*)["'][^>]*>/gi;
  for(const m of body.matchAll(open)) {
    if(!m[2]!.split(/\s+/).includes(className)) continue;
    const tags = new RegExp(`<\\/?${m[1]}\\b[^>]*>`, 'gi');
    tags.lastIndex = m.index! + m[0].length;
    const start = tags.lastIndex;
    let depth = 1, t: RegExpExecArray | null;
    while((t = tags.exec(body))) {
      depth += t[0].startsWith('</') ? -1 : 1;
      if(depth === 0) { result.push(body.slice(start, t.index)); break; }
    }
    if(depth !== 0) throw Error(`CDCM: bloque ${className} truncado`);
  }
  return result;
}
function field(body: string, name: string): string {
  const found = elements(body, `field--name-field-${name}`);
  if(found.length > 1) throw Error(`CDCM: campo ${name} ambiguo`);
  return found[0] ?? '';
}
function canonical(body: string): URL {
  const links = [...body.matchAll(/<link\b(?=[^>]*rel=["']canonical["'])[^>]*href=["']([^"']+)["'][^>]*>/gi)];
  if(links.length !== 1) throw Error('CDCM: falta canonical único');
  const u = new URL(decodeHtmlEntities(links[0]![1]!));
  if(![CDCM_ROOT, METADATA_ORIGIN].includes(u.origin) || u.username || u.password || u.port || u.search || u.hash) throw Error('CDCM: canonical ajeno');
  return u;
}
function yearsRange(text: string): { from: string; to: string } {
  const years = [...text.matchAll(/\b20\d{2}\b/g)].map(m => m[0]);
  if(!years.length || new Set(years).size > 2) throw Error('CDCM: fecha visible sin año verificable');
  return { from: `${years[0]}-01-01`, to: `${years.at(-1)}-12-31` };
}
function visibleDates(text: string, range: { from: string; to: string }): RawOccurrence[] {
  const parsed = parseScheduleDates(text, range);
  const dateGroups = [...text.matchAll(/(\d{1,2}(?:\s*,\s*\d{1,2})*(?:\s+y\s+\d{1,2})?)\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/gi)];
  const count = dateGroups.reduce((sum, m) => sum + [...m[1]!.matchAll(/\d+/g)].length, 0);
  if(!parsed.length || parsed.length !== count) throw Error('CDCM: calendario visible sin fechas explícitas verificables');
  return parsed;
}

function parseListingPage(body: string, url: string, site: Site, today: string) {
  const requested = new URL(url);
  if(requested.origin !== CDCM_ROOT || canonical(body).pathname !== requested.pathname) throw Error('CDCM: identidad de listado distinta');
  const script = /<script\b[^>]*data-drupal-selector="drupal-settings-json"[^>]*>([\s\S]*?)<\/script>/i.exec(body)?.[1];
  let settings: any;
  try { settings = JSON.parse(script ?? ''); } catch { throw Error('CDCM: falta configuración Views'); }
  const views = Object.values(settings?.views?.ajaxViews ?? {}) as any[];
  const expectedView = site === 'teatroscanal' ? 'tdc_show_search' : 'te_show_search';
  const matchingViews = views.filter(v => v.view_name === expectedView && v.view_display_id === 'page_show_schedule_search' &&
    v.view_path === requested.pathname);
  if(matchingViews.length !== 1) throw Error('CDCM: vista de programación no verificada');
  const view = matchingViews[0]!;
  if(!/^[a-f0-9]{64}$/.test(view.view_dom_id)) throw Error('CDCM: identidad Views inválida');
  const docs = jsonScripts(body, 'CollectionPage');
  if(docs.length !== 1 || docs[0]!.mainEntity?.['@type'] !== 'ItemList' || !Array.isArray(docs[0]!.mainEntity.itemListElement)) throw Error('CDCM: listado sin ItemList');
  const schema = docs[0]!.mainEntity.itemListElement as any[];
  const cards = elements(body, 'event-card');
  if(!cards.length && !/class="view-empty"/.test(body)) throw Error('CDCM: tarjetas y listado estructurado incompletos');
  const parsed = parseCards(cards, site, today, schema);
  if(cards.length !== schema.length) {
    parsed.errors.unshift('CDCM: tarjetas y listado estructurado incompletos');
    parsed.prefixVerified = false;
  }
  return { ...parsed, view };
}

/** The December portal exposes both the original nested Event and a flat
 * ListItem name/url. Never fall back to flat metadata when an item is present
 * but malformed or contradictory. */
function schemaItem(item: any): { url: unknown; name: unknown } | undefined {
  if(item?.['@type'] !== 'ListItem') return undefined;
  if(item.item === undefined) return item;
  if(item.item?.['@type'] !== 'Event') return undefined;
  if((item.url !== undefined && item.url !== item.item.url) ||
    (item.name !== undefined && item.name !== item.item.name)) return undefined;
  return item.item;
}

type CardSlot = {
  fingerprint: string;
  event?: RawEvent;
  archived?: { sourceUrl: string; title: string; dates: string[] };
};

/** Only the dedicated disabled ticket control signals that the performance
 * has ended. 'En cartel', sold-out and arbitrary prose are not archive markers. */
function isFinalized(card: string): boolean {
  const controls = [...card.matchAll(/<p\b[^>]*class=["']([^"']*)["'][^>]*>([\s\S]*?)<\/p>/gi)]
    .filter(match => match[1]!.split(/\s+/).includes('buy-tickets'));
  return controls.length === 1 && controls[0]![1]!.split(/\s+/).includes('disabled') &&
    stripTags(controls[0]![2]!).toUpperCase() === 'FINALIZADO';
}

function parseCards(cards: string[], site: Site, today: string, schema?: any[]) {
  // Retain original positions (including archived/undated cards) for the
  // cumulative AJAX prefix. Quarantine repeated URLs even when the date fails.
  const links = cards.map(card => [...card.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*class="event-card__title-link"[^>]*>([\s\S]*?)<\/a>/g)]);
  const repeated = (urls: Array<string | undefined>) => {
    const seen = new Set<string>(), duplicates = new Set<string>();
    for(const url of urls) if(url) {
      if(seen.has(url)) duplicates.add(url);
      seen.add(url);
    }
    return duplicates;
  };
  const duplicateCards = repeated(links.flatMap(list => list.map(link => publicUrl(link[1], site))));
  const schemaUrls = schema?.map(item => publicUrl(item?.item === undefined ? item?.url : item.item?.url, site, true)) ?? [];
  const duplicateSchema = repeated(schema?.flatMap(item => [...new Set([
    publicUrl(item?.url, site, true), publicUrl(item?.item?.url, site, true),
  ])]) ?? []);
  const errors: string[] = [];
  let prefixVerified = true;
  const slots = cards.map((card, i): CardSlot | undefined => {
    let slot: CardSlot | undefined;
    try {
      const ownLinks = links[i]!;
      const sourceUrl = ownLinks.length === 1 && publicUrl(ownLinks[0]![1], site);
      const title = ownLinks.length === 1 && stripTags(ownLinks[0]![2]!);
      const dateText = stripTags(elements(card, 'event-card__date')[0] ?? '');
      const category = stripTags(elements(card, 'event-card__category')[0] ?? '');
      const schemaIndex = sourceUrl ? schemaUrls.indexOf(sourceUrl) : -1;
      const item = schema?.[schemaIndex];
      const schemaName = schemaItem(item)?.name;
      if(!sourceUrl || !title || !dateText || duplicateCards.has(sourceUrl) || duplicateSchema.has(sourceUrl) ||
        (schema && (schemaIndex < 0 || item?.position !== schemaIndex + 1 ||
        typeof schemaName !== 'string' || stripTags(schemaName) !== title))) {
        throw Error('CDCM: tarjeta sin identidad, título o fecha coherentes');
      }
      if(schema && schemaIndex !== i) {
        errors.push(`tarjeta ${i + 1}: orden ItemList incoherente`);
        prefixVerified = false;
      }
      if(!category || (site === 'teatroscanal' && category !== 'MÚSICA')) throw Error('CDCM: categoría del listado inesperada');
      const finalized = isFinalized(card);
      slot = { fingerprint: JSON.stringify([sourceUrl, title, dateText, category, finalized]) };
      const hasYear = /\b\d{4}\b/.test(dateText);
      if(finalized) {
        // An archived range is not a set of performances. Its endpoints are
        // only checked for a contradiction with the published archive badge.
        const isRange = /\s+al\s+/i.test(dateText);
        const dates = hasYear
          ? visibleDates(dateText.replace(/^Del\s+/i, '').replace(/\s+al\s+/gi, '; '), yearsRange(dateText)).flatMap(o => o.date ? [o.date] : [])
          : [];
        if(dates.some(date => date >= today)) throw Error('CDCM: tarjeta finalizada con fecha no pasada');
        slot.archived = { sourceUrl, title, dates: isRange ? [] : dates };
        return slot;
      }
      // A date label without the year is only a hint. Test its day/month
      // syntax with a leap year, but never emit that synthetic calendar.
      // The detail must later corroborate the entire date set against schema.
      let dates: RawOccurrence[] = [];
      if(hasYear) dates = visibleDates(dateText, yearsRange(dateText));
      else visibleDates(dateText, { from: '2000-01-01', to: '2000-12-31' });
      slot.event = {
        sourceId: site === 'teatroscanal' ? 'teatros-canal' : 'teatro-auditorio-escorial', sourceUrl,
        listingDateText: dateText, observed: {
          title, categoryText: category,
          occurrences: dates, ...emptyObservedLists()
        }
      };
    } catch(error) {
      errors.push(`tarjeta ${i + 1}: ${error instanceof Error ? error.message : String(error)}`);
      if(!slot) prefixVerified = false;
    }
    return slot;
  });
  return { slots, errors, prefixVerified };
}
function nextPage(body: string, url: string, site: Site, page: number): number | undefined {
  const requested = new URL(url);
  const pagerClass = site === 'teatroscanal' ? 'view-tdc-show-schedule__pager' : 'view-te-show-schedule__pager';
  const pagers = elements(body, pagerClass);
  if(pagers.length !== 1) throw Error('CDCM: falta el contenedor de paginación');
  const pager = pagers[0]!;
  const next = new Set<number>();
  for(const link of pager.matchAll(/href="([^"]+)"/g)) {
    const u = new URL(decodeHtmlEntities(link[1]!), requested);
    if(u.origin !== CDCM_ROOT || u.pathname !== requested.pathname || u.username || u.password || u.hash ||
      [...u.searchParams.keys()].some(k => k !== 'page') || !/^\d+$/.test(u.searchParams.get('page') ?? '')) throw Error('CDCM: paginación fuera del listado');
    const n = Number(u.searchParams.get('page'));
    if(n > 19) throw Error('CDCM: límite de paginación');
    if(n > page) {
      if(n !== page + 1) throw Error('CDCM: salto de paginación');
      next.add(n);
    }
  }
  return [...next][0];
}

/** Drupal's advertised Views GET returns a cumulative infinite-scroll view.
 * Normal ?page= URLs were verified to repeat page zero; never use them as proof.
 */
export function cdcmAjaxUrl(view: Record<string, any>, page: number): string {
  const url = new URL('/views/ajax', CDCM_ROOT);
  for(const key of ['view_name', 'view_display_id', 'view_args', 'view_path', 'view_base_path', 'view_dom_id', 'pager_element']) {
    if(typeof view[key] !== 'string' && typeof view[key] !== 'number') throw Error('CDCM: contrato Views incompleto');
    url.searchParams.set(key, String(view[key]));
  }
  url.searchParams.set('page', String(page));
  url.searchParams.set('_wrapper_format', 'drupal_ajax');
  url.searchParams.set('_drupal_ajax', '1');
  return url.href;
}
function ajaxView(body: string, view: Record<string, any>): string {
  let commands: any;
  try { commands = JSON.parse(body); } catch { throw Error('CDCM: JSON AJAX inválido'); }
  if(!Array.isArray(commands)) throw Error('CDCM: respuesta AJAX incompleta');
  const inserts = commands.filter(c => c?.command === 'insert' && ['infiniteScrollInsertView', 'replaceWith'].includes(c.method) && c.selector === `.js-view-dom-id-${view.view_dom_id}`);
  if(inserts.length !== 1 || typeof inserts[0].data !== 'string' || !inserts[0].data.includes(`js-view-dom-id-${view.view_dom_id}`) || !inserts[0].data.includes(`view-id-${view.view_name}`)) throw Error('CDCM: vista AJAX distinta');
  return inserts[0].data;
}

export async function extractCdcm(body: string, url: string, ctx: AdapterContext): Promise<RawEvent[]> {
  const site = siteFor(ctx.source.id);
  const today = madridToday(ctx.now);
  const first = parseListingPage(body, url, site, today);
  let slots = first.slots;
  const errors = new Set(first.errors);
  const finish = (incomplete = false): RawEvent[] => {
    for(const slot of slots) if(slot?.archived) {
      const { sourceUrl, title } = slot.archived;
      reportAdapterDiscard(ctx, { sourceUrl, title, reason: 'archived' });
    }
    return withListingPeers(slots, incomplete);
  };
  const incomplete = (reason: string) => new IncompleteListingError(
    `CDCM: listado incompleto (${reason})`, finish(true),
  );
  try {
    let page = nextPage(body, url, site, 0);
    let fetched = 1;
    let prefixVerified = first.prefixVerified;
    while(page !== undefined) {
      if(!prefixVerified) throw Error('CDCM: identidad del prefijo AJAX no verificada');
      if(fetched++ >= 20) throw Error('CDCM: límite de páginas');
      const html = ajaxView(await ctx.get(cdcmAjaxUrl(first.view, page)), first.view);
      const cumulative = parseCards(elements(html, 'event-card'), site, today);
      // Compare the entire original logical card prefix, not merely the
      // accepted events. A calendar error can be isolated; a damaged identity,
      // changed prefix or repeated page can never establish further progress.
      if(cumulative.slots.length <= slots.length || slots.some((slot, i) =>
        !slot || slot.fingerprint !== cumulative.slots[i]?.fingerprint)) throw Error('CDCM: página AJAX repetida, truncada o contradictoria');
      slots = [...slots, ...cumulative.slots.slice(slots.length)];
      for(const error of cumulative.errors) errors.add(error);
      prefixVerified = cumulative.prefixVerified;
      page = nextPage(html, url, site, page);
    }
  } catch(error) {
    errors.add(error instanceof Error ? error.message : String(error));
  }
  if(errors.size) throw incomplete([...errors].join('; '));
  // Empty rendered pager proves no navigable continuation, not a publication horizon.
  // No disappearance is ever inferred from this migrated, undated-horizon listing.
  ctx.reportTemporalCoverage?.({ status: 'unknown', evidence: 'CDCM Views + ItemList + tarjetas y pager verificados; sin horizonte temporal publicado' });
  return finish();
}

function withListingPeers(slots: Array<CardSlot | undefined>, incomplete: boolean): RawEvent[] {
  const events = slots.flatMap(slot => slot?.event ? [slot.event] : []);
  const peers = slots.flatMap(slot => slot?.event ? [{
    url: slot.event.sourceUrl, title: slot.event.observed.title, dates: slot.event.observed.occurrences.flatMap(o => o.date ? [o.date] : []),
  }] : slot?.archived ? [{
    url: slot.archived.sourceUrl, title: slot.archived.title, dates: slot.archived.dates,
  }] : []);
  return events.map(event => ({ ...event, cdcmListingEvents: peers, ...(incomplete ? { cdcmListingIncomplete: true } : {}) }));
}

function detailFacts(event: RawEvent, body: string) {
  const site = siteFor(event.sourceId);
  const articles = elements(body, 'node--view-mode-full');
  if(articles.length !== 1) throw Error('CDCM: falta ficha de evento única');
  const own = articles[0]!.split(/<div\b[^>]*class="content-other--events\b/)[0]!;
  const title = stripTags(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(own)?.[1] ?? '');
  const schemas = jsonScripts(body, 'Event');
  if(schemas.length !== 1 || publicUrl(canonical(body).href, site, true) !== event.sourceUrl ||
    publicUrl(schemas[0]!.url, site, true) !== event.sourceUrl || title !== event.observed.title || stripTags(schemas[0]!.name ?? '') !== title) {
    throw sourceConflict('CDCM: identidad de ficha contradictoria', 'identity', [{ surface: 'listing', value: event.sourceUrl }, { surface: 'detail', value: schemas[0]?.url ?? '' }]);
  }
  const schema = schemas[0]!;
  const statuses: Record<string, 'scheduled'|'cancelled'|'postponed'>={
    'https://schema.org/EventScheduled':'scheduled', 'https://schema.org/EventCancelled':'cancelled', 'https://schema.org/EventPostponed':'postponed',
  };
  const eventStatus = schema.eventStatus === undefined ? undefined : statuses[schema.eventStatus];
  if (schema.eventStatus !== undefined && !eventStatus) throw Error('CDCM: estado de evento no soportado');
  if (event.eventStatus && eventStatus && event.eventStatus !== eventStatus) throw Error('CDCM: estados de evento contradictorios');
  const schemaRoom = verifiedRoom(schema.location, site);
  const { parsed, from, to } = structuredSchedule(schema);
  const display = stripTags(field(own, 'display-date'));
  const visible = visibleDates(display, { from, to });
  if(visible.some(o => !parsed.some(s => o.date! >= s.start.date && o.date! <= s.end.date)) ||
    parsed.some(s => !visible.some(o => o.date === s.start.date) || !visible.some(o => o.date === s.end.date))) throw Error('CDCM: fechas visibles y schema contradictorios');
  const listed = (event.observed.occurrences.length ? event.observed.occurrences : visibleDates(event.listingDateText ?? '', { from, to })).map(o => o.date).sort();
  if(JSON.stringify(listed) !== JSON.stringify(visible.map(o => o.date).sort())) throw sourceConflict('CDCM: fecha de ficha distinta del listado', 'date', [{ surface: 'listing', value: JSON.stringify(listed) }, { surface: 'detail', value: display }]);
  return { own, site, parsed, from, to, visible, eventStatus, schemaRoom };
}

function verifiedRoom(place: any, site: Site): string | undefined {
  const location = site === 'teatroscanal' ? 'Teatros del Canal' : 'Auditorio Escorial';
  const street = site === 'teatroscanal' ? /Cea Bermúdez/i : /Parque Felipe II/i;
  const parent = place?.containedInPlace;
  const addressMatches = (venue: any) => street.test(venue?.address?.streetAddress ?? '') && venue?.address?.addressCountry === 'ES';
  if(place?.['@type'] === 'Place' && !parent && place.name === location && addressMatches(place)) return undefined;
  // The new Canal Event schema identifies a child room and its enclosing venue.
  // Validate both the parent's civic address and the child's explicit room;
  // later cross-check the room against the visible schedule.
  if(site === 'teatroscanal' && place?.['@type'] === 'Place' && parent?.['@type'] === 'PerformingArtsTheater' &&
    parent.name === location && addressMatches(parent) && street.test(place.address?.streetAddress ?? '') &&
    ['Sala Roja Concha Velasco', 'Sala Verde', 'Sala Negra', 'Sala de Cristal'].includes(place.name)) return place.name;
  throw Error('CDCM: sede o dirección no verificadas');
}

function structuredSchedule(schema: Record<string, any>) {
  const schedules = schema.eventSchedule === undefined ? [schema] : schema.eventSchedule;
  if(!Array.isArray(schedules) || !schedules.length) throw Error('CDCM: calendario estructurado incompleto');
  const parsed = schedules.map((s: any) => {
    if((schema.eventSchedule !== undefined && s?.['@type'] !== 'Schedule') || typeof s?.startDate !== 'string' || typeof s?.endDate !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/.test(s.startDate) || !/(?:Z|[+-]\d\d:\d\d)$/.test(s.endDate)) throw Error('CDCM: calendario sin offset');
    const start = parseObservedDateTime(s.startDate), end = parseObservedDateTime(s.endDate);
    if(!start || !end || new Date(s.endDate).getTime() < new Date(s.startDate).getTime()) throw Error('CDCM: calendario estructurado inválido');
    return { start, end, envelope: start.time === '00:00' && end.time === '23:59' && new Date(s.startDate).getUTCSeconds() === 0 && new Date(s.startDate).getUTCMilliseconds() === 0, raw: s.startDate };
  });
  for(let i = 0;i < parsed.length;i++) for(let j = i + 1;j < parsed.length;j++) {
    if(parsed[i]!.start.date <= parsed[j]!.end.date && parsed[j]!.start.date <= parsed[i]!.end.date) throw Error('CDCM: sesiones estructuradas solapadas no verificables');
  }
  const from = parsed.map(s => s.start.date).sort()[0]!, to = parsed.map(s => s.end.date).sort().at(-1)!;
  return { parsed, from, to };
}
function cycleConcerts(event: RawEvent, own: string, range: { from: string; to: string }) {
  const info = field(own, 'info');
  const all = parseCanalProgrammeConcerts(`<div class="tab-content" id="tabs1-info">${info}</div>`, range);
  const linked = new Set<string>();
  for(const paragraph of info.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const url = /href="([^"]+)"/.exec(paragraph[1]!)?.[1];
    const linkedUrl = url && publicUrl(url, 'teatroscanal');
    if(!linkedUrl) continue;
    const peer=event.cdcmListingEvents?.find(item=>item.url===linkedUrl);
    const concert = parseCanalProgrammeConcerts(`<div class="tab-content" id="tabs1-info"><p>${paragraph[1]}</p></div>`, range);
    for(const c of concert) {
      if(peer?.dates.includes(c.date) && normalizeText(peer.title)===normalizeText(c.name)) linked.add(c.date);
      else if((event.cdcmListingIncomplete || (peer && !peer.dates.length)) && all.length > 1) {
        // The missing peer may be a broken card, not an absent standalone ficha.
        // Do not publish a second identity for that concert as part of the cycle.
        throw sourceConflict('CDCM: identidad de ciclo no verificable con listado incompleto', 'identity', [
          { surface: 'detail', value: linkedUrl }, { surface: 'listing', value: 'ficha relacionada no corroborada' },
        ]);
      }
    }
  }
  return { all, remaining: all.filter(c => !linked.has(c.date)) };
}
function roomName(text: string): string | undefined {
  const names = [...text.matchAll(/\bSala (?:Roja(?: Concha Velasco)?|Verde|Negra|de Cristal)\b/gi)].map(m => /Roja/i.test(m[0]) ? 'Sala Roja Concha Velasco' : m[0]);
  const unique = [...new Set(names.map(n => n.replace(/^sala /i, 'Sala ')))];
  return unique.length === 1 ? unique[0] : undefined;
}
export function parseCdcmDetail(event: RawEvent, body: string): ObservedFactPatch {
  const facts = detailFacts(event, body);
  const { own, site, parsed, from, to, visible, eventStatus, schemaRoom } = facts;
  const schedule = flattenHtmlBlocks(field(own, 'dates-times'));
  const info = field(own, 'info');
  const cycle = cycleConcerts(event, own, { from, to });
  if(cycle.all.length > 1) {
    if(schemaRoom && cycle.all.some(c => c.venueText !== schemaRoom)) throw Error('CDCM: sala de ciclo contradictoria');
    if(JSON.stringify(cycle.all.map(c => c.date).sort()) !== JSON.stringify(visible.map(o => o.date).sort()) || cycle.all.some(c => !c.time) || !cycle.remaining.length) throw Error('CDCM: ciclo sin sesiones independientes verificadas');
    const one = cycle.remaining.length === 1 ? cycle.remaining[0] : undefined;
    return {
      ...(one ? { venueText: one.venueText, performers: [{ name: one.name }] } : {}),
      ...(eventStatus ? {eventStatus}:{}),
      occurrences: cycle.remaining.map(c => ({ raw: c.raw, date: c.date, time: c.time })), description: flattenHtmlBlocks(info), categoryText: 'Música contemporánea', accessText: /Entrada libre/i.test(own) ? 'Entrada libre hasta completar aforo' : undefined
    };
  }
  const scheduled = schedule ? parseScheduleDates(schedule, { from, to }) : [];
  if(scheduled.length && JSON.stringify(scheduled.map(o => o.date).sort()) !== JSON.stringify(visible.map(o => o.date).sort())) throw Error('CDCM: calendario visible de horarios contradictorio');
  const occurrences = visible.map(o => {
    const schema = parsed.find(s => o.date! >= s.start.date && o.date! <= s.end.date)!;
    const blocks = schedule.split('\n');
    const dateIndex = blocks.findIndex(line => parseScheduleDates(line, { from, to }).some(d => d.date === o.date));
    const local = dateIndex >= 0 ? blocks.slice(dateIndex, blocks.findIndex((line, i) => i > dateIndex && parseScheduleDates(line, { from, to }).length) > dateIndex ? blocks.findIndex((line, i) => i > dateIndex && parseScheduleDates(line, { from, to }).length) : blocks.length).join(' ') : '';
    const clocks = [...local.matchAll(/\b(\d{1,2})[.:]([0-5]\d)\s*h\b/gi)].map(m => `${m[1]!.padStart(2, '0')}:${m[2]}`);
    if((/\b\d{1,2}[.:]\d{2}\s*h\b/i.test(local) && !clocks.length) || new Set(clocks).size > 1 || clocks.some(t => Number(t.slice(0, 2)) > 23)) throw Error('CDCM: hora visible ambigua o inválida');
    const explicit = clocks[0];
    const structured = !schema.envelope && schema.start.date === schema.end.date ? schema.start.time : undefined;
    if(explicit && structured && explicit !== structured) throw sourceConflict('CDCM: horas visible y estructurada contradictorias', 'time', [{ surface: 'visible', value: explicit }, { surface: 'schema', value: structured }]);
    const time = explicit ?? structured;
    const listingClock = event.observed.occurrences.find(item => item.date === o.date)?.time;
    if(listingClock && time && listingClock !== time) throw sourceConflict('CDCM: hora de ficha distinta del listado', 'time', [{ surface: 'listing', value: listingClock }, { surface: 'detail', value: time }]);
    return { raw: `${o.raw}${time ? ` ${time}` : ''}`, date: o.date, ...(time ? { time } : {}) };
  });
  const room = roomName(schedule || stripTags(/<h2\b[^>]*>[\s\S]*?Sala[\s\S]*?<\/h2>/i.exec(own)?.[0] ?? ''));
  if(site === 'teatroscanal' && !room) throw Error('CDCM: sala de Canal no verificable');
  if(schemaRoom && schemaRoom !== room) throw sourceConflict('CDCM: sala visible y estructurada contradictorias', 'venue', [{ surface: 'visible', value: room ?? '' }, { surface: 'schema', value: schemaRoom }]);
  const artistic = field(own, 'artistic-sheet');
  const program = programme(artistic);
  const creditHtml = artistic.split(/<p[^>]*>\s*(?:<strong>)?\s*Programa\b/i)[0] ?? '';
  const performers: ObservedPerson[] = flattenHtmlBlocks(creditHtml).split('\n').flatMap(line => {
    const m = /^([^,:]{2,100}),\s*(piano|soprano|tenor|órgano|guitarras?|clarinete|percusión|directora?(?:\s+.*)?)$/iu.exec(line);
    if(m) return m[1]!.split(/\s+&\s+/).map(name => ({ name: name.trim(), roleText: m[2]!.trim() }));
    const director = /^Director(?:a)?(?: del coro| JORCAM)?:\s*(.+)$/iu.exec(line);
    if(director) return [{ name: director[1]!.trim(), roleText: 'director' }];
    if(/^(?:Orquesta y Coro|Coro|Joven Orquesta|Joven Camerata|Pequeños Cantores)\b/i.test(line) && line.length < 160) return [{ name: line.replace(/:$/, '').trim() }];
    return [];
  });
  return {
    ...(eventStatus ? {eventStatus}:{}),
    occurrences, venueText: site === 'teatroscanal' ? room! : 'Teatro Auditorio de San Lorenzo de El Escorial',
    description: [stripTags(elements(own, 'field-pretitle')[0] ?? ''), stripTags(field(own, 'press-quote')), flattenHtmlBlocks(info)].filter(Boolean).join('\n'),
    categoryText: [stripTags(field(own, 'main-event-category')), flattenHtmlBlocks(field(own, 'event-tags'))].filter(Boolean).join('; '),
    ...(program ? { programText: program.text, works: program.works, composers: program.composers } : {}),
    ...(performers.length ? { performers: normalizePersonList(performers) } : {}),
    ...(/Entrada libre/i.test(own) ? { accessText: 'Entrada libre hasta completar aforo' } : field(own, 'price') ? { accessText: stripTags(field(own, 'price')) } : {}),
  };
}
/** Programme only: explicit author/italic work paragraphs, never synopsis or production credits. */
function programme(html: string) {
  const start = /\bPrograma\s*:?\s*(?:<\/strong>)?/i.exec(html);
  if(!start) return undefined;
  const section = html.slice(start.index + start[0].length);
  const works: Array<{ title: string; composerName: string }> = [];
  for(const p of section.matchAll(/(?:^|<p\b[^>]*>)([\s\S]*?)<\/p>/gi)) {
    const paragraph = p[1]!.replace(/^(?:\s|<br\s*\/?>)+/gi, '');
    const parts = paragraph.split(/<br\s*\/?>/i);
    if(parts.length < 2) continue;
    const composerName = stripTags(parts[0]!).replace(/\s*\(\d{4}[^)]*\)/g, '').replace(/:$/, '').trim();
    const work = parts.slice(1).join('<br>');
    const m = /^\s*<em>([\s\S]*?)<\/em>([^<]*)/i.exec(work);
    // Mixed/compound credits remain explicit programme text, never composer names.
    if(!m || !/^[\p{L}.'’ -]+$/u.test(composerName) || !composerName.includes(' ') || /^(?:Programa|Música|Tradicional)\b/i.test(composerName)) continue;
    const title = stripTags(`${m[1]}${m[2]}`).replace(/[,;]$/, '').trim();
    if(title) works.push({ title, composerName });
  }
  return { text: flattenHtmlBlocks(section), works, composers: [...new Set(works.map(w => w.composerName))].map(name => ({ name })) };
}
export function expandCdcm(event: RawEvent, body: string): RawEvent[] | undefined {
  // hydrate already validated identity, venue and the full schema/visible date set.
  const own = elements(body, 'node--view-mode-full')[0]!.split(/<div\b[^>]*class="content-other--events\b/)[0]!;
  const { from, to } = structuredSchedule(jsonScripts(body, 'Event')[0]!);
  const range = { from, to };
  const cycle = cycleConcerts(event, own, range);
  if(cycle.all.length < 2 || !cycle.remaining.length) return undefined;
  return cycle.remaining.map(c => ({ ...event, observed: { ...event.observed, title: `${event.observed.title}: ${c.name}`, venueText: c.venueText, occurrences: [{ raw: c.raw, date: c.date, time: c.time }], performers: [{ name: c.name }] } }));
}
