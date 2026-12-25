import { z } from 'zod';
import { parseObservedDateTime, type IngestWindow } from '../dates.ts';
import { decodeHtmlEntities, flattenHtmlBlocks } from '../html.ts';
import { createListingGet } from '../listing-retry.ts';
import {
  isObviousNonPerformer, isUnreliableComposerName, looksLikeComposerLine, looksLikeInstrumentOnly,
  looksLikeMovementLine, looksLikeUnequivocalWorkLine, looksLikeWorkLine,
} from '../observed-cleanup.ts';
import { normalizeWorkList, type ObservedComposer, type ObservedWork } from '../observed.ts';
import type { AdapterContext, RawEvent, SourceAdapter } from '../types.ts';

const ID = 'katarina-gurska';
const ROOT = 'https://katarinagurska.com';
const API = `${ROOT}/wp-json/tribe/events/v1/events`;
const PER_PAGE = 50;
const MAX_PAGES = 20;
const text = z.string();
const eventSchema = z.object({
  id: z.number().int().positive(),
  status: z.literal('publish'),
  url: text,
  title: text,
  description: text,
  start_date: text,
  end_date: text,
  all_day: z.boolean(),
  timezone: z.literal('Europe/Madrid'),
  cost: text,
  categories: z.array(z.object({ name: text })),
  venue: z.union([z.object({
    venue: text,
    address: text.optional(),
    city: text.optional(),
    province: text.optional(),
  }), z.array(z.never())]),
  organizer: z.array(z.object({ organizer: text })),
});
const pageSchema = z.object({
  events: z.array(z.unknown()),
  total: z.number().int().nonnegative(),
  total_pages: z.number().int().nonnegative(),
  rest_url: text,
});

export const katarinaGurskaAdapter: SourceAdapter = {
  id: ID,
  resolveFetchUrls(source, _now, window) {
    if (source.urls.length !== 1 || source.urls[0] !== API) {
      throw new Error(`${ID}: endpoint oficial inesperado`);
    }
    return [katarinaGurskaApiUrl(window)];
  },
  fetchListing(url, ctx) {
    return createListingGet(ctx.get)(url);
  },
  async extract(body, url, ctx) {
    assertApiUrl(url, ctx.window, 1);
    const first = parsePage(body, ctx.window, 1);
    const byId = new Map<string, RawEvent>();
    const byUrl = new Map<string, string>();
    const get = createListingGet(ctx.get);
    for (let page = 1; page <= Math.max(1, first.total_pages); page++) {
      const current = page === 1 ? first : parsePage(
        await get(katarinaGurskaApiUrl(ctx.window, page)), ctx.window, page,
      );
      if (current.total !== first.total || current.total_pages !== first.total_pages) {
        throw new Error(`${ID}: el total cambió durante la paginación`);
      }
      const pageIds = new Set<string>();
      for (const item of current.events) {
        const raw = toRawEvent(item, ctx);
        const id = raw.externalId!;
        const previous = byId.get(id);
        if (previous) {
          if (JSON.stringify(previous) !== JSON.stringify(raw)) {
            throw new Error(`${ID}: hechos contradictorios para el ID ${id}`);
          }
          // A repeated page can hide other events even when its length is correct.
          if (!pageIds.has(id)) throw new Error(`${ID}: identidad repetida entre páginas`);
          continue;
        }
        if (byUrl.has(raw.sourceUrl)) throw new Error(`${ID}: URL compartida por IDs distintos`);
        byId.set(id, raw);
        byUrl.set(raw.sourceUrl, id);
        pageIds.add(id);
      }
    }
    ctx.reportTemporalCoverage?.({
      status: 'complete', interval: ctx.window,
      evidence: 'TEC REST: start_date/end_date y status corroborados en rest_url; todas las páginas y totales validados',
    });
    return [...byId.values()];
  },
};

export function katarinaGurskaApiUrl(window: IngestWindow, page = 1): string {
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGES) {
    throw new Error(`${ID}: página inválida`);
  }
  const url = new URL(API);
  url.searchParams.set('per_page', String(PER_PAGE));
  url.searchParams.set('page', String(page));
  url.searchParams.set('start_date', `${window.from} 00:00:00`);
  url.searchParams.set('end_date', `${window.to} 23:59:59`);
  url.searchParams.set('status', 'publish');
  return url.href;
}

function assertApiUrl(value: string, window: IngestWindow, page: number): void {
  const actual = new URL(value);
  const expected = new URL(katarinaGurskaApiUrl(window, page));
  if (actual.origin !== ROOT || actual.username || actual.password || actual.hash
    || actual.pathname.replace(/\/$/, '') !== expected.pathname
    || [...actual.searchParams].length !== [...expected.searchParams].length
    || [...expected.searchParams].some(([key, val]) => actual.searchParams.get(key) !== val)) {
    throw new Error(`${ID}: URL o filtros de calendario inesperados`);
  }
}

export function katarinaGurskaEventUrl(value: string): string | undefined {
  try {
    const url = new URL(decodeHtmlEntities(value));
    if (url.origin !== ROOT || url.username || url.password
      || !/^\/evento\/[a-z0-9-]+\/?$/i.test(url.pathname)) return undefined;
    // Only tracking parameters are safe to discard from an event identity.
    if ([...url.searchParams.keys()].some(key => !/^(?:utm_\w+|fbclid)$/i.test(key))) return undefined;
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/?$/, '/');
    return url.href;
  } catch { return undefined; }
}

function parsePage(body: string, window: IngestWindow, page: number) {
  let value: z.infer<typeof pageSchema>;
  try { value = pageSchema.parse(JSON.parse(body)); }
  catch { throw new Error(`${ID}: documento TEC JSON inválido o incompleto`); }
  assertApiUrl(value.rest_url, window, page);
  if (value.total_pages !== Math.ceil(value.total / PER_PAGE) || value.total_pages > MAX_PAGES) {
    throw new Error(`${ID}: totales de paginación inválidos`);
  }
  const expected = Math.min(PER_PAGE, Math.max(0, value.total - (page - 1) * PER_PAGE));
  if (value.events.length !== expected) throw new Error(`${ID}: cobertura incompleta en página ${page}`);
  return value;
}

function toRawEvent(value: unknown, ctx: AdapterContext): RawEvent {
  const result = eventSchema.safeParse(value);
  if (!result.success) throw new Error(`${ID}: evento incompleto o estructura inesperada`);
  const item = result.data;
  const sourceUrl = katarinaGurskaEventUrl(item.url);
  const title = flattenHtmlBlocks(item.title);
  const start = parseObservedDateTime(item.start_date);
  const end = parseObservedDateTime(item.end_date);
  if (!sourceUrl || !title || !start || !end || item.start_date > item.end_date
    || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.start_date)
    || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.end_date)) {
    throw new Error(`${ID}: identidad o calendario inválido`);
  }
  const description = flattenHtmlBlocks(item.description);
  const venue = Array.isArray(item.venue) ? undefined : item.venue;
  const venueText = venue ? flattenHtmlBlocks(venue.venue) : '';
  const venueAddress = venue
    ? [venue.address, venue.city, venue.province].filter(Boolean).map(v => flattenHtmlBlocks(v!)).join(', ')
    : '';
  const categoryText = [...new Set(item.categories.map(c => flattenHtmlBlocks(c.name)).filter(Boolean))].join('; ');
  const organizerText = [...new Set(item.organizer.map(o => flattenHtmlBlocks(o.organizer)))].filter(Boolean).join('; ');
  const accessText = flattenHtmlBlocks(item.cost);
  const programme = programFromDescription(item.description);
  // A published Escenario Joven poster (26/01/2027) explicitly says 19H
  // while TEC has the generic 08:00–17:00 envelope. Keep that day but do
  // not promote the likely default to a clock, or infer the usual 19:00.
  const unconfirmedClock = /^Escenario Joven\b/i.test(title) && /^Auditorio Galileo$/i.test(venueText)
    && start.date === end.date && start.time === '08:00' && end.time === '17:00';
  return {
    sourceId: ctx.source.id, externalId: String(item.id), sourceUrl,
    listingDateText: `${item.start_date} / ${item.end_date}`,
    ...(venueAddress ? { venueAddress } : {}),
    observed: {
      title,
      ...(description ? { description } : {}),
      ...(venueText ? { venueText } : {}),
      ...(categoryText ? { categoryText } : {}),
      ...(organizerText ? { organizerText } : {}),
      ...(accessText ? { accessText } : {}),
      ...(programme.programText ? { programText: programme.programText } : {}),
      // TEC start/end describe an interval, not daily performances. Keep its
      // explicit start only; all-day midnight never becomes a concert clock.
      occurrences: [{ raw: item.start_date, date: start.date,
        ...(!item.all_day && !unconfirmedClock && start.time ? { time: start.time } : {}) }],
      composers: programme.composers,
      works: programme.works,
      performers: description.split('\n').flatMap(line => {
        const credit = performerCredit(line);
        return credit ? [credit] : [];
      }),
    },
  };
}

const PERSON_CREDIT = /^([^,;:()\d]+),\s*(piano|viol[ií]n|viola|violonchelo|flauta|oboe|clarinete|saxof[oó]n|guitarra|soprano|tenor|bar[ií]tono|canto)$/iu;
function performerCredit(line: string): { name: string; roleText: string } | undefined {
  const match = PERSON_CREDIT.exec(line);
  if (!match) return undefined;
  const name = match[1]!.trim();
  const roleText = match[2]!;
  // Credits are a personal name followed by a role, not a title ending in
  // an instrumentation label or a bare instrument.
  if (!/^[\p{Lu}\p{Lt}][\p{L}\p{M}.’' -]+\s+[\p{L}\p{M}.’'-]+$/u.test(name)
    || isObviousNonPerformer(name, roleText)) return undefined;
  return { name, roleText };
}
const PROGRAMME_MARKER = /^DESCARG(?:A (?:AQU[IÍ] EL PROGRAMA|EL PROGRAMA AQU[IÍ])|AR PROGRAMA)$/iu;
// Explicit name + biographical span, never a work's single composition year.
const COMPOSER_HEADING = /^([\p{L}\p{M} .’'-]+)\s*\(\s*\d{4}\s*[-–—]\s*\d{0,4}\s*\)(?:\s*[-–—]\s*(.+))?$/u;

/** Recognize a wrapped title only with a visible syntactic continuation.
 * Keep movement lists and ambiguous unlabelled lines in programme text. */
function continuesWork(title: string, line: string): boolean {
  return /[,;:]$|\b(?:de|del|sobre|para|of|for|in)$/iu.test(title)
    || /^(?:en|in)\s+\p{L}/u.test(line)
    || /^(?:Op\.|BWV|D\.|K\.|KV\.|Wq\.|H\.|FP|S\.)\s*\d/iu.test(line);
}

/** Match only the attributed programme paragraphs, with heading scope reset
 * at performer credits, paragraph boundaries and any ambiguous continuation.
 * Both TEC formats occur: NAME (years) – work, and NAME (years)<br>work.
 * Never infer a composer from the title of a work borrowing another author. */
function programFromDescription(html: string): {
  programText?: string; composers: ObservedComposer[]; works: ObservedWork[];
} {
  const blocks = html.split(/<\/?(?:p|h[1-6])\b[^>]*>/i).map(flattenHtmlBlocks).filter(Boolean);
  const marker = blocks.findIndex(block => PROGRAMME_MARKER.test(block));
  // Without a programme marker, only accept the source's explicitly attributed
  // paragraphs. A biography with a lifespan followed by prose is not repertoire.
  const programmeBlocks = marker >= 0 ? blocks.slice(marker + 1) : blocks.filter(block => {
    const [first, second] = block.split('\n');
    const heading = COMPOSER_HEADING.exec(first ?? '');
    return !!heading && (heading[2] !== undefined || (!!second && looksLikeUnequivocalWorkLine(second)));
  });
  const names = new Set<string>();
  const works: ObservedWork[] = [];
  for (const block of programmeBlocks) {
    let composerName: string | undefined;
    let title: string | undefined;
    let firstWork = false;
    const finishWork = () => {
      if (composerName && title) works.push({ title, composerName });
      title = undefined;
      firstWork = false;
    };
    const close = () => {
      finishWork();
      composerName = undefined;
    };
    for (const line of block.split('\n')) {
      const heading = COMPOSER_HEADING.exec(line);
      if (heading) {
        close();
        const name = heading[1]!.trim();
        if (isUnreliableComposerName(name) || !looksLikeComposerLine(line.slice(0, line.indexOf(')') + 1))) continue;
        composerName = name;
        names.add(name);
        firstWork = true;
        if (heading[2] && looksLikeWorkLine(heading[2])) title = heading[2].trim();
        continue;
      }
      if (!composerName) continue;
      if (performerCredit(line) || looksLikeInstrumentOnly(line)
        || looksLikeComposerLine(line) || /^[-–—*+]/u.test(line)) {
        close();
        continue;
      }
      if (looksLikeMovementLine(line)) {
        finishWork();
        continue;
      }
      if (title && continuesWork(title, line)) {
        title += ` ${line}`;
      } else if (looksLikeWorkLine(line) && ((!title && firstWork) || looksLikeUnequivocalWorkLine(line))) {
        finishWork();
        title = line;
      } else {
        // Unmarked titles, biographies, announcements, etc. must not inherit
        // a composer by proximity. Their text remains available to readers.
        close();
      }
    }
    close();
  }
  return {
    programText: programmeBlocks.join('\n') || undefined,
    composers: [...names].map(name => ({ name })),
    works: normalizeWorkList(works),
  };
}
