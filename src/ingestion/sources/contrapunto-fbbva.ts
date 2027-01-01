import { normalizeText } from '../../lib/domain/normalize.ts';
import { isRealIsoDate } from '../../lib/util/iso-date.ts';
import { isDateInWindow, parseObservedTime } from '../dates.ts';
import { collapseWhitespace, decodeHtmlEntities, flattenHtmlBlocks, stripTags } from '../html.ts';
import { looksLikeMovementLine } from '../observed-cleanup.ts';
import {
  emptyObservedLists, normalizeComposerList, normalizePersonList, normalizeWorkList,
  type ObservedFactPatch, type ObservedPerson, type ObservedWork,
} from '../observed.ts';
import { IncompleteListingError, type RawEvent, type RawOccurrence, type SourceAdapter } from '../types.ts';

const ID = 'contrapunto-fbbva';
const HOME = 'https://www.contrapunto-fbbva.es/';
const RESERVATION_PROCEDURE = `${HOME}procedimiento-reserva-de-entradas-para-temporada-musica/`;

// Season-specific evidence, verified against the official cycle and the
// announcement of its 24 free concerts (not a general BBVA access default):
// https://www.contrapunto-fbbva.es/ciclos/temporada-de-musica-2026-2027/
// https://www.todalamusica.es/la-fundacion-bbva-presenta-su-temporada-musical-2026-2027-con-24-conciertos/
const FREE_SEASON_2026_2027 = {
  name: 'Fundación BBVA — Temporada de música 2026-2027',
  from: '2026-11-20',
  to: '2027-07-23',
  venue: 'fundacion bbva palacio del marques de salamanca',
  evidence: '24 conciertos gratuitos',
};

function fail(message: string): never { throw new Error(`${ID}: ${message}`); }

function eventUrl(href: string): string {
  const url = new URL(decodeHtmlEntities(href), HOME);
  if (url.origin !== new URL(HOME).origin || url.username || url.password || url.search || url.hash
    || !/^\/eventos\/[a-z0-9-]+\/?$/.test(url.pathname)) fail('URL de ficha no reconocida');
  return `${url.origin}${url.pathname.replace(/\/$/, '')}/`;
}

function canonical(body: string): string | undefined {
  return /<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i.exec(body)?.[1];
}

function calendar(text: string): RawOccurrence[] {
  // The actual visible date (not data-dateLimit, which is an expiry clock).
  // Only fully expressed civil dates are accepted; never expand a date range.
  return text.split(/\s*;\s*|\n+/).map(raw => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+a las\s+(\d{1,2})(?::(\d{2}))?\s*h\.?\s*)?$/i.exec(raw.trim());
    if (!m) fail(`calendario no reconocido: ${raw}`);
    const date = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
    const time = m[4] ? parseObservedTime(`${m[4]}:${m[5] ?? '00'}`) : undefined;
    if (!isRealIsoDate(date) || (m[4] && !time)) fail('fecha/hora inválida');
    return { raw, date, ...(time ? { time } : {}) };
  });
}

function occurrenceKey(item: RawOccurrence): string { return `${item.date}|${item.time ?? ''}`; }

function field(body: string, cls: string): string {
  const matches = [...body.matchAll(new RegExp(`<p\\b[^>]*class="${cls}"[^>]*>([\\s\\S]*?)<\\/p>`, 'gi'))];
  if (matches.length !== 1 || !stripTags(matches[0]![1]!)) fail(`campo ${cls} ausente o duplicado`);
  return matches[0]![1]!;
}

function venueLines(html: string): string[] { return flattenHtmlBlocks(html).split('\n').filter(Boolean); }

function outsideMadrid(lines: string[]): boolean {
  // Explicit localities of Contrapunto's other concert programmes, not a
  // genre filter or an assumption that all BBVA activities are in Madrid.
  return /(?:^|\s)(?:Barcelona|Bilbao|Bizkaia|Vizcaya)$/i.test(lines.at(-1) ?? '');
}

export const contrapuntoFbbvaAdapter: SourceAdapter = {
  id: ID,
  resolveFetchUrls(source) {
    if (source.urls.length !== 1 || source.urls[0] !== HOME) fail('agenda oficial inesperada');
    return [HOME];
  },
  extract(body, url, ctx) {
    if (url !== HOME || canonical(body) !== HOME || !/<\/html>\s*(?:<!--[\s\S]*?-->\s*)?$/i.test(body.trim())) fail('portada incompleta o ajena');
    const section = /<section\b[^>]*>\s*(?:<!--[\s\S]*?-->\s*)?<div class="container paragraphAgendaHome">([\s\S]*?)<\/section>/i.exec(body)?.[1];
    if (!section || !/<h4\b[^>]*>[\s\S]*?>\s*AGENDA\s*<\//i.test(section)
      || !section.includes('class="diary-slider"') || !section.includes('class="content-slider"')) fail('agenda ausente o truncada');
    // All cards are server-rendered in this slider. The other galleries
    // are audiovisual archives and cycle/news promotions, not the agenda.
    const starts = [...section.matchAll(/<div\b[^>]*class="slide"[^>]*>/gi)];
    if (!starts.length) fail('agenda vacía sin estado vacío explícito');
    if ((section.match(/\bdata-date="/g) ?? []).length !== starts.length
      || /href="[^"]*\/eventos\//i.test(section.slice(0, starts[0]!.index))) fail('tarjetas de agenda no reconocidas');
    if (/\b(?:pagination|load-more|load_more)\b/i.test(section)) fail('paginación no reconocida');
    const events = new Map<string, RawEvent>();
    const conflicts = new Set<string>();
    const errors: string[] = [];
    for (const [index, start] of starts.entries()) {
      try {
        const card = section.slice(start.index, starts[index + 1]?.index ?? section.length);
        const links = [...card.matchAll(/<a\b[^>]*href="([^"]+)"/gi)];
        if (links.length !== 1) fail('tarjeta sin enlace único');
        const sourceUrl = eventUrl(links[0]![1]!);
        const title = stripTags(/<h6\b[^>]*class="title"[^>]*>([\s\S]*?)<\/h6>/i.exec(card)?.[1] ?? '');
        const categoryText = stripTags(/<div class="tag">([\s\S]*?)<\/div>/i.exec(card)?.[1] ?? '');
        const place = venueLines(field(card, 'place'));
        const dateHtml = field(card, 'date');
        const anchor = /\bdata-date="(\d{2})-(\d{2})-(\d{4})"/.exec(start[0]);
        if (!title || !categoryText || !place[0] || !anchor) fail('tarjeta sin hechos esenciales');
        if (outsideMadrid(place)) continue;
        const occurrences = calendar(flattenHtmlBlocks(dateHtml));
        const firstDate = `${anchor[3]}-${anchor[2]}-${anchor[1]}`;
        if (!occurrences.some(item => item.date === firstDate)) fail('fecha estructurada contradictoria');
        const event: RawEvent = {
          sourceId: ctx.source.id, sourceUrl,
          externalId: new URL(sourceUrl).pathname.split('/')[2],
          listingDateText: flattenHtmlBlocks(dateHtml),
          observed: { title, categoryText, venueText: place[0], occurrences, ...emptyObservedLists() },
        };
        if (place[0].startsWith('Fundación BBVA')) event.observed.organizerText = 'Fundación BBVA';
        const prev = events.get(sourceUrl);
        if (prev) {
          if (normalizeText(prev.observed.title) !== normalizeText(title)
            || normalizeText(prev.observed.venueText!) !== normalizeText(place[0])
            || prev.observed.categoryText !== categoryText) {
            conflicts.add(sourceUrl);
            fail('identidad repetida con datos contradictorios');
          }
          prev.observed.occurrences = [...new Map([...prev.observed.occurrences, ...occurrences]
            .map(item => [occurrenceKey(item), item])).values()];
        } else events.set(sourceUrl, event);
      } catch (error) { errors.push(String(error)); }
    }
    const scoped = [...events.values()].filter(event => !conflicts.has(event.sourceUrl)
      && event.observed.occurrences.some(item => isDateInWindow(item.date!, ctx.window)));
    if (errors.length) throw new IncompleteListingError(`${ID}: ${errors.join('; ')}`, scoped);
    // No declared temporal bounds or empty-state guarantee for this agenda.
    ctx.reportTemporalCoverage?.({ status: 'unknown', evidence: 'Agenda oficial completa en HTML, sin horizonte temporal explícito' });
    return scoped;
  },
  hydrate(event, body) {
    return parseDetail(event, body);
  },
};

function labelledField(aside: string, label: string): string | undefined {
  return new RegExp(`<h3\\b[^>]*>\\s*<b>${label}<\\/b>\\s*<\\/h3>\\s*<p\\b[^>]*>([\\s\\S]*?)<\\/p>`, 'i').exec(aside)?.[1];
}

// The portal omits its own institution in this particular cycle's epigraph.
// Qualify just that observed label so the shared exact-name resolution can
// match existing season entities, without teaching it fuzzy/global aliases.
function canonicalSeriesName(label: string): string {
  const match = /^temporada de musica (\d{4}) (\d{4})$/.exec(normalizeText(label));
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return label;
  return `Fundación BBVA — Temporada de música ${match[1]}-${match[2]}`;
}

function observedAccessText(access: string, series: string, place: string[], occurrences: RawOccurrence[], aside: string): string {
  // Recognize only the current season's actual reservation-only messages.
  // An explicit price/free text, unfamiliar wording, a missing reservation
  // procedure, another location or another season must retain the ficha's own
  // evidence. A reservation, by itself, does not imply free admission.
  const text = normalizeText(access);
  const reservationOnly = /^reserva de entradas a partir del \d{1,2} \d{1,2} \d{4} a las \d{1,2} \d{2} h$/.test(text)
    || text === 'proximamente se abrira el plazo de reserva de entradas'
    || text === 'la reserva de entradas estara disponible proximamente en esta misma pagina';
  if (series !== FREE_SEASON_2026_2027.name || !reservationOnly
    || normalizeText(place[0] ?? '') !== FREE_SEASON_2026_2027.venue
    || normalizeText(place.at(-1) ?? '') !== 'madrid'
    || !occurrences.every(item => item.date && isDateInWindow(item.date, FREE_SEASON_2026_2027))
    || !aside.includes(`href="${RESERVATION_PROCEDURE}"`)) return access;
  // The documented access conditions of this particular season complement
  // the otherwise non-price-bearing text in its linked reservation fichas.
  return `${access} · ${FREE_SEASON_2026_2027.evidence}`;
}

function parseDetail(event: RawEvent, body: string): ObservedFactPatch {
  if (!canonical(body) || eventUrl(canonical(body)!) !== event.sourceUrl || !/<\/html>\s*(?:<!--[\s\S]*?-->\s*)?$/i.test(body.trim())) fail('identidad canónica de ficha inválida');
  const banner = /<section class="banner-mobile">([\s\S]*?)<\/section>/i.exec(body)?.[1] ?? '';
  // data-fixed-title includes literal HTML inside a quoted attribute.
  const title = stripTags(/<h1 class="title" data-fixed-title="[^"]*">([\s\S]*?)<\/h1>/i.exec(banner)?.[1] ?? '');
  if (!title || normalizeText(title) !== normalizeText(event.observed.title)) fail('título de ficha contradictorio');
  const aside = /<aside\b[^>]*>\s*<div class="aside-content">([\s\S]*?)<\/aside>/i.exec(body)?.[1] ?? '';
  const dates = labelledField(aside, 'FECHA Y HORA');
  const place = labelledField(aside, 'LUGAR');
  if (!dates || !place || normalizeText(venueLines(place)[0] ?? '') !== normalizeText(event.observed.venueText ?? '')) fail('calendario o sede de ficha no corroborados');
  const occurrences = calendar(flattenHtmlBlocks(dates));
  if (event.observed.occurrences.some(item => !occurrences.some(detail =>
    item.date === detail.date && (!item.time || item.time === detail.time)))) fail('calendario de ficha contradictorio');
  const seriesText = canonicalSeriesName(stripTags(/<p class="epigraph">([\s\S]*?)<\/p>/i.exec(banner)?.[1] ?? ''));
  const description = stripTags(/<h2 class="epigraph">([\s\S]*?)<\/h2>/i.exec(banner)?.[1] ?? '');
  const accessText = observedAccessText(stripTags(labelledField(aside, 'AFORO') ?? ''), seriesText, venueLines(place), occurrences, aside);
  const credits = /<div class="description paragraphAuto">([\s\S]*?)<!-- \.body-content -->/i.exec(body)?.[1];
  if (!credits) fail('cuerpo de ficha no reconocido');
  const programme = /<section\b[^>]*id="programa"[^>]*>([\s\S]*?)<\/section>/i.exec(body)?.[1];
  const programHtml = programme && /<div class="section-data">([\s\S]*?)<\/div>\s*<!-- \.section-data -->/i.exec(programme)?.[1];
  if ((programme || /href="#programa"/i.test(body)) && !programHtml) fail('programa truncado');
  return {
    ...(seriesText ? { seriesText } : {}),
    ...(description ? { description } : {}),
    ...(accessText ? { accessText } : {}),
    occurrences,
    performers: performers(credits),
    ...(programHtml ? musicalFacts(programHtml) : {}),
  };
}

// Remove institutional prize/biographical links from the actual credits and
// programme; neither linked names nor award years describe the performance.
function withoutAwards(html: string): string {
  return html.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (whole, inner: string) =>
    /(?:Beca Leonardo|Premio Fundación BBVA)/i.test(stripTags(inner)) ? '' : whole);
}

function performers(html: string): ObservedPerson[] {
  const lines = flattenHtmlBlocks(withoutAwards(html)).split('\n');
  const start = lines.findIndex(line => /^INTÉRPRETES?$/i.test(line));
  // Some pages have no heading, but their credit lines use the same explicit
  // pipe separator. Do not scrape arbitrary descriptive prose.
  const selected = start < 0 && !lines.some(line => line.includes('|')) ? [] : lines.slice(start + 1);
  return normalizePersonList(selected.flatMap(line => {
    const cleaned = line.replace(/\s*\(\s*\)\s*$/, '').replace(/[,\s]+$/, '');
    const [name, ...roles] = cleaned.split(/\s*\|\s*|,\s+/);
    const roleText = roles.join(', ');
    if (!name || !/^[\p{Lu}][\p{L}\p{M}’'. -]{2,100}$/u.test(name)
      || /^(?:INTÉRPRETES?|Descargue|Programa de mano|Beca Leonardo)/i.test(name)) return [];
    return [{ name, ...(roleText ? { roleText } : {}) }];
  }));
}

function musicalFacts(html: string): Pick<ObservedFactPatch, 'programText' | 'works' | 'composers'> {
  const cleaned = withoutAwards(html);
  const programText = flattenHtmlBlocks(cleaned);
  // List items are movements/sections of the work above. Keep them in the
  // text, but do not manufacture independent works from those headings.
  const rows = cleaned.replace(/<(?:ol|ul)\b[^>]*>[\s\S]*?<\/(?:ol|ul)>/gi, '')
    .split(/<\/?p\b[^>]*>|<br\s*\/?>/i);
  const composers: { name: string }[] = [];
  const works: ObservedWork[] = [];
  let active: string | undefined;
  let attributed = false;
  let first = false;
  for (const row of rows) {
    // Unlike stripTags, inline formatting may split a single word.
    const line = collapseWhitespace(decodeHtmlEntities(row.replace(/<[^>]*>/g, ''))).replace(/\p{Cf}/gu, '');
    if (!line) continue;
    const bold = /^\s*<(?:strong|b)\b/i.test(row);
    const italic = /<(?:em|i)\b/i.test(row);
    const names = line.split(/\s+[/&]\s+/).map(part =>
      /^([\p{L}\p{M}’'. -]{2,100})\s*\((?:c\.\s*|fl\.\s*)?[^)]*\d{3,4}[^)]*\)[,\s]*$/u.exec(part)?.[1]?.trim());
    if (bold && !italic && names.every(Boolean)) {
      composers.push(...names.map(name => ({ name: name! })));
      active = names.length === 1 ? names[0] : undefined;
      attributed = first = true;
      continue;
    }
    // A repeat of a previously observed composer may omit their years.
    if (bold && !italic) {
      active = composers.find(composer => normalizeText(composer.name) === normalizeText(line))?.name;
      attributed = first = Boolean(active);
      continue;
    }
    // Duration-marked rows are individual pieces even when they start with
    // "Aria de..." rather than italics. Unmarked pieces must begin with a
    // title directly after a composer heading, not a movement or prose.
    const beginsTitle = /^\s*(?:\p{Cf}|de\s+)*<(?:em|i)\b/iu.test(row);
    const duration = /\s*\(\d+\s*(?:min\.?|[’′'])\)/i;
    if (attributed && italic && !looksLikeMovementLine(line) && (duration.test(line) || (first && beginsTitle))) {
      const title = line.replace(new RegExp(duration.source + '.*$', 'i'), '').trim();
      if (title) works.push({ title, ...(active ? { composerName: active } : {}) });
      first = false;
    }
  }
  return { programText, composers: normalizeComposerList(composers), works: normalizeWorkList(works) };
}
