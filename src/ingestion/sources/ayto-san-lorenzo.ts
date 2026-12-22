import { isRealIsoDate } from '../../lib/util/iso-date.ts';
import { flattenHtmlBlocks, stripTags } from '../html.ts';
import { explicitAccessText } from '../detail/access-evidence.ts';
import { stripTrailingBiographicalYears } from '../knowledge/composers.ts';
import {
  composersFromWorks,
  emptyObservedLists,
  normalizePersonList,
  normalizeWorkList,
} from '../observed.ts';
import type { ObservedFactPatch, ObservedPerson, ObservedWork } from '../observed.ts';
import { IncompleteListingError, type RawEvent, type RawOccurrence, type SourceAdapter } from '../types.ts';

const ID = 'ayto-san-lorenzo';
const ORIGIN = 'https://www.aytosanlorenzo.es';
const LISTING = `${ORIGIN}/eventos/`;
const AJAX = `${ORIGIN}/wp-admin/admin-ajax.php`;
const MAX_PAGES = 80;

type Page = { endDate: string; offset: string; hasMore: boolean };

export const aytoSanLorenzoAdapter: SourceAdapter = {
  id: ID,
  resolveFetchUrls(source) {
    if (source.urls.length !== 1 || source.urls[0] !== LISTING) throw new Error(`${ID}: URL de agenda inesperada`);
    return [LISTING];
  },
  async extract(body, url, ctx) {
    if (url !== LISTING) throw new Error(`${ID}: listado ajeno`);
    // The MEC REST endpoint returns [] even while this official list contains
    // events. Its "Ver más" button uses this POST endpoint and these exact
    // shortcode attributes, which are published in the page itself.
    const config = listConfig(body);
    const view = divById(body, `mec_skin_${config.id}`);
    let page: Page = {
      endDate: config.endDate,
      offset: config.offset,
      hasMore: /class="[^"]*\bmec-load-more-button\b/.test(view),
    };
    const first = readArticles(listHtml(view, config.id), ctx.source.id);
    if (first.count === 0 && !explicitEmptyList(view, config.id)) {
      throw new Error(`${ID}: listado vacío sin estado explícito`);
    }
    const combined = new Map<string, RawEvent>();
    const firstErrors = [...first.errors, ...addPage(combined, first.events)];
    if (firstErrors.length) throw new IncompleteListingError(`${ID}: ${firstErrors.join('; ')}`, [...combined.values()]);
    for (let number = 1; number <= MAX_PAGES; number += 1) {
      if (!page.hasMore || page.endDate > ctx.window.to) return [...combined.values()];
      if (number === MAX_PAGES) break;
      try {
        const next = await loadMore(config.atts, page.endDate, page.offset, page.endDate.slice(0, 4) + page.endDate.slice(5, 7));
        if (next.count === 0) {
          if (next.hasMore) throw new Error(`${ID}: paginación estancada`);
          if (/<article\b/i.test(next.html)) throw new Error(`${ID}: recuento de página incoherente`);
          return [...combined.values()];
        }
        const parsed = readArticles(next.html, ctx.source.id);
        if (parsed.count !== next.count) throw new Error(`${ID}: recuento de página incoherente`);
        if (next.endDate < page.endDate || (next.endDate === page.endDate && next.offset === page.offset)) {
          throw new Error(`${ID}: paginación sin progreso`);
        }
        // The envelope and progress must be valid before salvaging any cards.
        // On a bad card, keep verified siblings, but never certify later pages.
        const errors = [...parsed.errors, ...addPage(combined, parsed.events)];
        if (errors.length) throw new Error(errors.join('; '));
        page = { endDate: next.endDate, offset: next.offset, hasMore: next.hasMore };
      } catch (error) {
        throw new IncompleteListingError(
          `${ID}: página posterior ${number + 1}: ${error instanceof Error ? error.message : String(error)}`,
          [...combined.values()],
        );
      }
    }
    throw new IncompleteListingError(`${ID}: límite de paginación, cobertura no verificable`, [...combined.values()]);
  },
  hydrate: parseDetail,
};

function listConfig(body: string): { id: string; atts: string; endDate: string; offset: string } {
  const match = /jQuery\("#mec_skin_(\d+)"\)\.mecListView\(\s*\{([\s\S]*?)\}\s*\)/.exec(body);
  if (!match || !/mec-skin-list-container/.test(body)) throw new Error(`${ID}: falta el calendario MEC de lista`);
  const options = match[2]!;
  const value = (key: string) => {
    const raw = new RegExp(`\\b${key}: ("(?:[^"\\\\]|\\\\.)*")`).exec(options)?.[1];
    return raw ? JSON.parse(raw) as string : undefined;
  };
  const atts = value('atts');
  const endDate = value('end_date');
  const offset = value('offset');
  if (!atts || !endDate || !isRealIsoDate(endDate) || !offset || !/^\d+$/.test(offset) ||
      new URLSearchParams(atts).get('atts[id]') !== match[1]) {
    throw new Error(`${ID}: parámetros de paginación ausentes o inválidos`);
  }
  return { id: match[1]!, atts, endDate, offset };
}

function listHtml(body: string, id: string): string {
  return divById(body, `mec_skin_events_${id}`);
}

/** Bound every signal to the configured MEC view, never a neighbouring skin. */
function divById(body: string, id: string): string {
  const opening = new RegExp(`<div\\b[^>]*\\bid="${id}"[^>]*>`, 'g');
  const matches = [...body.matchAll(opening)];
  if (matches.length !== 1) throw new Error(`${ID}: bloque de lista truncado o ambiguo`);
  const start = matches[0]!.index!;
  const tokens = /<\/?div\b[^>]*>/gi;
  tokens.lastIndex = start;
  let depth = 0;
  for (let token = tokens.exec(body); token; token = tokens.exec(body)) {
    depth += /^<div\b/i.test(token[0]) ? 1 : -1;
    if (depth === 0) return body.slice(start, tokens.lastIndex);
  }
  throw new Error(`${ID}: bloque de lista truncado`);
}

function explicitEmptyList(view: string, id: string): boolean {
  if (!view.includes(`id="mec_skin_no_events_${id}"`)) return false;
  const empty = divById(view, `mec_skin_no_events_${id}`);
  return /^<div\b[^>]*class="[^"]*\bmec-skin-list-no-events-container\b/i.test(empty)
    && /^¡?No hay eventos!$/i.test(stripTags(empty));
}

function readArticles(html: string, sourceId: string) {
  const articles = [...html.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/gi)];
  if (!/<div\b[^>]*class="[^"]*\bmec-event-list-minimal\b/.test(html)) {
    throw new Error(`${ID}: estructura de lista inesperada`);
  }
  if ((html.match(/<article\b/g) ?? []).length !== articles.length) throw new Error(`${ID}: artículo incompleto`);
  const events: RawEvent[] = [], errors: string[] = [];
  for (const [i, article] of articles.entries()) {
    if (!/^<article\b[^>]*class="[^"]*\bmec-event-article\b[^"]*"/i.test(article[0])) {
      errors.push(`${ID}: tarjeta ${i + 1} con estructura inesperada`);
      continue;
    }
    const heading = /<h4\b[^>]*class="[^"]*\bmec-event-title\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(article[0]);
    const attributes = heading?.[1] ?? '';
    const id = /\bdata-event-id="(\d+)"/.exec(attributes)?.[1];
    const href = /\bhref="([^"]+)"/.exec(attributes)?.[1];
    const title = stripTags(heading?.[2] ?? '');
    // MEC's time query can be an opaque Unix occurrence key. The visible
    // card clock is the official local start; do not convert that key by timezone.
    const timeText = stripTags(/<div\b[^>]*class="[^"]*\bmec-event-time\b[^>]*>([\s\S]*?)<\/div>/i.exec(article[0])?.[1] ?? '');
    const visibleTime = /^([01]?\d|2[0-3]):([0-5]\d)(?:\s*-\s*(?:[01]?\d|2[0-3]):[0-5]\d)?$/.exec(timeText);
    const clock = visibleTime ? `${visibleTime[1]!.padStart(2, '0')}:${visibleTime[2]}` : undefined;
    const link = href && eventLink(href, clock);
    if (!id || !title || !link) {
      errors.push(`${ID}: tarjeta ${i + 1} sin identidad, fecha o título`);
      continue;
    }
    const venueText = stripTags(/<(span|div)\b[^>]*class="[^"]*\bmec-event-loc-place\b[^>]*>([\s\S]*?)<\/\1>/i.exec(article[0])?.[2] ?? '');
    events.push({
      sourceId, sourceUrl: link.url, externalId: id,
      listingDateText: link.occurrence.date,
      observed: {
        title, ...(venueText ? { venueText } : {}),
        occurrences: [link.occurrence], ...emptyObservedLists(),
      },
    });
  }
  return { events, errors, count: articles.length };
}

function eventLink(href: string, visibleTime?: string): { url: string; occurrence: RawOccurrence } | undefined {
  try {
    const canonical = eventUrl(href);
    if (!canonical) return undefined;
    const parsed = new URL(href.replace(/&amp;/g, '&'));
    const date = parsed.searchParams.get('occurrence');
    if (!date || !isRealIsoDate(date)) return undefined;
    const key = parsed.searchParams.get('time');
    const clockKey = key && /^([01]\d|2[0-3]):[0-5]\d$/.test(key) ? key : undefined;
    if (key && !clockKey && !/^[1-9]\d{9}$/.test(key)) return undefined;
    if (clockKey && visibleTime && clockKey !== visibleTime) return undefined;
    const time = clockKey ?? visibleTime;
    return {
      url: canonical,
      occurrence: { raw: time ? `${date} ${time}` : date, date, ...(time ? { time } : {}) },
    };
  } catch { return undefined; }
}

/** Validate the raw path before WHATWG URL resolution can remove dot segments. */
function eventUrl(href: string): string | undefined {
  try {
    if (/[\\\s\p{Cc}]/u.test(href)) return undefined;
    const rawPath = /^https:\/\/[^/?#]+(\/[^?#]*)/i.exec(href)?.[1];
    const slug = rawPath && /^\/agenda-eventos\/([^/]+)\/$/.exec(rawPath)?.[1];
    if (!slug) return undefined;
    const decoded = decodeURIComponent(slug).normalize('NFC');
    // WordPress slugs may contain Unicode letters and symbols (including emoji).
    // One decoding only: '%' rejects double-encoded separators/traversal too.
    if (!/^[\p{L}\p{M}\p{N}\p{S}_-]+$/u.test(decoded)) return undefined;
    const url = new URL(href.replace(/&amp;/g, '&'));
    if (url.protocol !== 'https:' || url.hostname !== 'www.aytosanlorenzo.es' ||
        url.port || url.username || url.password) return undefined;
    return `${ORIGIN}/agenda-eventos/${encodeURIComponent(decoded)}/`;
  } catch { return undefined; }
}

/** Merge one validated page by identity. If repeated ID facts conflict,
 * withhold that identity's whole page contribution; preserve earlier pages
 * and unrelated cards. Never commit a partial mutation to an earlier event. */
function addPage(combined: Map<string, RawEvent>, events: RawEvent[]): string[] {
  const groups = new Map<string, RawEvent[]>();
  for (const event of events) {
    const id = event.externalId!;
    const group = groups.get(id) ?? [];
    group.push(event);
    groups.set(id, group);
  }
  const errors: string[] = [];
  for (const [id, group] of groups) {
    const verified = combined.get(id);
    const proposed = new Map<string, RawEvent>();
    if (verified) proposed.set(id, {
      ...verified, observed: { ...verified.observed, occurrences: [...verified.observed.occurrences] },
    });
    try {
      for (const event of group) addEvent(proposed, event);
      combined.set(id, proposed.get(id)!);
    } catch (error) {
      errors.push(`${ID}: ID ${id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return errors;
}

function addEvent(events: Map<string, RawEvent>, event: RawEvent): void {
  const key = event.externalId!;
  const previous = events.get(key);
  if (!previous) { events.set(key, event); return; }
  if (previous.sourceUrl !== event.sourceUrl || previous.observed.title !== event.observed.title ||
      previous.observed.venueText !== event.observed.venueText) {
    throw new Error(`${ID}: mismo ID con datos contradictorios`);
  }
  const occurrence = event.observed.occurrences[0]!;
  if (!previous.observed.occurrences.some((item) => item.date === occurrence.date && item.time === occurrence.time)) {
    previous.observed.occurrences.push(occurrence);
  }
  previous.listingDateText = previous.observed.occurrences.map((item) => item.date).join(' / ');
}

type More = { html: string; endDate: string; offset: string; count: number; hasMore: boolean };

async function loadMore(atts: string, endDate: string, offset: string, divider: string): Promise<More> {
  const body = new URLSearchParams({
    action: 'mec_list_load_more', mec_start_date: endDate, mec_offset: offset,
    current_month_divider: divider, apply_sf_date: '0',
  });
  // Preserve the source's own list settings, including future plugin changes.
  new URLSearchParams(atts).forEach((value, key) => body.append(key, value));
  const response = await fetch(AJAX, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body, signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${ID}: paginación HTTP ${response.status}`);
  let parsed: unknown;
  try { parsed = await response.json(); } catch { throw new Error(`${ID}: respuesta de paginación inválida`); }
  if (!parsed || typeof parsed !== 'object') throw new Error(`${ID}: paginación sin datos`);
  const doc = parsed as Record<string, unknown>;
  const count = Number(doc.count);
  const more = doc.has_more_event;
  if (typeof doc.html !== 'string' || typeof doc.end_date !== 'string' || !isRealIsoDate(doc.end_date) ||
      !/^(0|[1-9]\d*)$/.test(String(doc.offset)) || !Number.isSafeInteger(count) || count < 0 ||
      ![0, 1, '0', '1', false, true].includes(more as string)) {
    throw new Error(`${ID}: respuesta de paginación incompleta`);
  }
  return { html: doc.html, endDate: doc.end_date, offset: String(doc.offset), count, hasMore: more === 1 || more === '1' || more === true };
}

export function parseDetail(event: RawEvent, body: string): ObservedFactPatch {
  const canonical = /<link\b(?=[^>]*rel="canonical")[^>]*href="([^"]+)"/i.exec(body)?.[1];
  const url = canonical && eventUrl(canonical);
  if (!url || url !== event.sourceUrl || !/\bmec-single-event\b/.test(body)) {
    throw new Error(`${ID}: ficha sin identidad canónica`);
  }
  const title = stripTags(/<h1\b[^>]*class="[^"]*\bmec-single-title\b[^>]*>([\s\S]*?)<\/h1>/i.exec(body)?.[1] ?? '');
  if (title !== event.observed.title) throw new Error(`${ID}: título de ficha distinto`);
  const description = /<div\b[^>]*class="[^"]*\bmec-single-event-description\b[^>]*>([\s\S]*?)<\/div>/i.exec(body)?.[1];
  const copy = description && flattenHtmlBlocks(description).slice(0, 5000);
  const accessText = explicitAccessText(copy?.match(/(?:entrada gratuita|acceso libre|entrada libre|\bgratis\b)[^\n.]*/i)?.[0]);
  const program = description ? programFromMunicipalDescription(description) : undefined;
  const performers = description ? explicitPerformerCredits(description) : [];
  const patch: ObservedFactPatch = {
    ...(copy ? { description: copy } : {}),
    ...(accessText ? { accessText } : {}),
    ...(program?.programText ? { programText: program.programText } : {}),
    ...(performers.length > 0 ? { performers } : {}),
    ...(program && program.composers.length > 0 ? { composers: program.composers } : {}),
    ...(program && program.works.length > 0 ? { works: program.works } : {}),
  };
  // A detail page only describes the selected/default occurrence. Never
  // apply its time to other dates in a recurring event.
  if (event.observed.occurrences.length === 1) {
    const label = stripTags(/class="mec-start-date-label"[^>]*>([^<]+)</i.exec(body)?.[1] ?? '');
    const month: Record<string, string> = { Ene: '01', Feb: '02', Mar: '03', Abr: '04', May: '05', Jun: '06', Jul: '07', Ago: '08', Sep: '09', Oct: '10', Nov: '11', Dic: '12' };
    const parts = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(label);
    const date = parts && month[parts[2]!] && `${parts[3]}-${month[parts[2]!]}-${parts[1]!.padStart(2, '0')}`;
    if (!date || date !== event.observed.occurrences[0]!.date) throw new Error(`${ID}: fecha de ficha distinta`);
    const time = /<div\b[^>]*class="[^"]*\bmec-single-event-time\b[^>]*>[\s\S]*?<abbr\b[^>]*>(\d{1,2}:[0-5]\d)/i.exec(body)?.[1];
    if (time) patch.occurrences = [{ raw: `${date} ${time}`, date, time: time.padStart(5, '0') }];
  }
  return patch;
}

const PROGRAM_STOP =
  /<strong>\s*(?:NOTAS(?:\s+AL\s+PROGRAMA)?|BIOGRAF[IÍ]A|INT[EÉ]RPRETES)\b/i;
const WORK_CREDIT = /<strong>([^<]*)<\/strong>\s*de\s*([^<]+)/gi;
const PERFORMER_CREDIT =
  /^(\p{Lu}[\p{L}.'’-]*(?:\s+(?:de|del|la|las|los|y|e|da|di|van|von)|\s+\p{Lu}[\p{L}.'’-]*){1,6}),\s*(\p{L}[\p{L} .'-]{1,40})$/u;

/**
 * The municipal MEC ficha publishes one labelled programme list and then
 * notes plus a biography. Only the list between those headings is repertoire.
 * A later page without that boundary is left unstructured.
 */
function programFromMunicipalDescription(html: string): {
  programText?: string;
  composers: ReturnType<typeof composersFromWorks>;
  works: ObservedWork[];
} | undefined {
  const start = html.search(/<strong>\s*PROGRAMA\s*<\/strong>/i);
  if (start < 0) return undefined;
  const rest = html.slice(start);
  const stopAt = rest.search(PROGRAM_STOP);
  if (stopAt <= 0) return undefined;
  const block = rest.slice(0, stopAt);
  const works: ObservedWork[] = [];
  WORK_CREDIT.lastIndex = 0;
  for (const match of block.matchAll(WORK_CREDIT)) {
    const title = stripTags(match[1] ?? '');
    const composerName = cleanProgrammeComposer(match[2] ?? '');
    if (!title || !composerName) continue;
    works.push({ title, composerName });
  }
  const normalized = normalizeWorkList(works);
  if (normalized.length === 0) return undefined;
  const programText = flattenHtmlBlocks(block)
    .replace(/^PROGRAMA\s*/i, '')
    .trim();
  return {
    ...(programText ? { programText } : {}),
    composers: composersFromWorks(normalized),
    works: normalized,
  };
}

function cleanProgrammeComposer(raw: string): string {
  const clipped = stripTags(raw).replace(/\s*\[.*$/u, '').trim();
  return stripTrailingBiographicalYears(clipped).replace(/[.,;:]+$/u, '').trim();
}

/** A whole paragraph that is itself `Nombre, rol`. Prose and notes are not credits. */
function explicitPerformerCredits(html: string): ObservedPerson[] {
  const people: ObservedPerson[] = [];
  for (const paragraph of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = stripTags(paragraph[1] ?? '');
    const match = PERFORMER_CREDIT.exec(text);
    if (!match?.[1] || !match[2]) continue;
    const roleText = match[2].trim();
    if (roleText.split(/\s+/).length > 4) continue;
    people.push({ name: match[1], roleText });
  }
  return normalizePersonList(people);
}
