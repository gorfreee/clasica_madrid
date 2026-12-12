import { basilicaEventUrl, parseBasilicaDateTime } from '../detail/basilica-san-miguel.ts';
import { explicitAccessText } from '../detail/access-evidence.ts';
import { decodeHtmlEntities, stripTags } from '../html.ts';
import { emptyObservedLists } from '../observed.ts';
import { reportAdapterDiscard, type AdapterContext, type RawEvent, type SourceAdapter, type SourceDefinition } from '../types.ts';
import type { IngestWindow } from '../dates.ts';

const PER_PAGE = 50;
const MAX_PAGES = 20;

type TecList = {
  events?: unknown;
  total?: unknown;
  total_pages?: unknown;
};

type TecEvent = {
  id?: unknown;
  status?: unknown;
  url?: unknown;
  title?: unknown;
  description?: unknown;
  start_date?: unknown;
  end_date?: unknown;
  all_day?: unknown;
  cost?: unknown;
  cost_details?: unknown;
  categories?: unknown;
  venue?: unknown;
  organizer?: unknown;
};

export const basilicaSanMiguelAdapter: SourceAdapter = {
  id: 'basilica-san-miguel',
  resolveFetchUrls(source: SourceDefinition, _now: Date, window: IngestWindow): string[] {
    const base = source.urls[0];
    if (!base) throw new Error('basilica-san-miguel: falta la URL del calendario JSON');
    const url = new URL(base);
    url.searchParams.set('per_page', String(PER_PAGE));
    url.searchParams.set('page', '1');
    url.searchParams.set('start_date', `${window.from} 00:00:00`);
    url.searchParams.set('end_date', `${window.to} 23:59:59`);
    url.searchParams.set('status', 'publish');
    return [url.href];
  },
  async extract(body, url, ctx) {
    const first = parseTecList(body);
    const pages = [first];
    const totalPages = first.totalPages;
    if (totalPages > MAX_PAGES) {
      throw new Error(`basilica-san-miguel: demasiadas páginas (${totalPages})`);
    }
    for (let page = 2; page <= totalPages; page += 1) {
      pages.push(parseTecList(await ctx.get(withPage(url, page))));
    }
    const items = pages.flatMap((page) => page.events);
    if (first.total > 0 && items.length !== first.total) {
      throw new Error(
        `basilica-san-miguel: cobertura distinta del total declarado (${items.length}/${first.total})`,
      );
    }
    const events: RawEvent[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const raw = toRawEvent(item, ctx);
      if (!raw) continue;
      if (seen.has(raw.sourceUrl) || (raw.externalId && seen.has(raw.externalId))) {
        throw new Error('basilica-san-miguel: evento duplicado');
      }
      seen.add(raw.sourceUrl);
      if (raw.externalId) seen.add(raw.externalId);
      events.push(raw);
    }
    if (items.length > 0 && events.length === 0) {
      throw new Error('basilica-san-miguel: el calendario no contiene eventos con título, URL y fecha');
    }
    return events.sort((left, right) => left.sourceUrl.localeCompare(right.sourceUrl));
  },
};

function parseTecList(body: string): { events: unknown[]; total: number; totalPages: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'JSON inválido';
    throw new Error(`basilica-san-miguel: JSON inválido (${detail})`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('events' in parsed)) {
    throw new Error('basilica-san-miguel: se esperaba un documento The Events Calendar con events');
  }
  const doc = parsed as TecList;
  if (!Array.isArray(doc.events)) {
    throw new Error('basilica-san-miguel: events no es un array');
  }
  const total = Number(doc.total ?? doc.events.length);
  const totalPages = Number(doc.total_pages ?? (doc.events.length ? 1 : 0));
  if (!Number.isFinite(total) || total < 0 || !Number.isInteger(totalPages) || totalPages < 0) {
    throw new Error('basilica-san-miguel: total o total_pages inválidos');
  }
  return { events: doc.events, total, totalPages };
}

function withPage(url: string, page: number): string {
  const next = new URL(url);
  next.searchParams.set('page', String(page));
  return next.href;
}

function toRawEvent(value: unknown, ctx: AdapterContext): RawEvent | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const item = value as TecEvent;
  const title = asNonEmptyString(item.title);
  const sourceUrl = typeof item.url === 'string' ? basilicaEventUrl(item.url) : undefined;
  const id = asId(item.id);
  const start = asNonEmptyString(item.start_date);
  const end = asNonEmptyString(item.end_date);
  const discard = (reason: string) => {
    reportAdapterDiscard(ctx, {
      reason,
      ...(title ? { title } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(id ? { externalId: id } : {}),
    });
  };
  if (asNonEmptyString(item.status) && asNonEmptyString(item.status) !== 'publish') {
    discard('unpublished');
    return undefined;
  }
  if (!title) {
    discard('missing-title');
    return undefined;
  }
  if (!sourceUrl) {
    discard('missing-url');
    return undefined;
  }
  if (!id) {
    discard('missing-id');
    return undefined;
  }
  if (!start || !end) {
    discard('missing-date');
    return undefined;
  }
  const allDay = item.all_day === true || item.all_day === '1' || item.all_day === 1;
  const startOcc = parseBasilicaDateTime(start, allDay);
  const endOcc = parseBasilicaDateTime(end, true);
  if (!startOcc?.date || !endOcc?.date) {
    discard('invalid-date');
    return undefined;
  }
  const sameDay = startOcc.date === endOcc.date;
  const categories = categoryNames(item.categories);
  const cancelled = categories.some((item) => /^(cancelado|suspendido)$/i.test(item.slug));
  const description = htmlText(item.description);
  const venueText = venueName(Array.isArray(item.venue) && item.venue.length === 1 ? item.venue[0] : item.venue)
    ?? (sameDay && startOcc.time && Array.isArray(item.venue) && item.venue.length === 0
      ? confirmedConcertVenue(id, sourceUrl, start, title, description)
      : undefined);
  const organizerText = organizerName(item.organizer);
  const accessText = basilicaAccessText(item);
  const cycle = categories.find((item) => /ciclo/i.test(item.name) || /ciclo/i.test(item.slug));
  return {
    sourceId: ctx.source.id,
    sourceUrl,
    externalId: id,
    listingDateText: sameDay ? startOcc.date : `${startOcc.date} / ${endOcc.date}`,
    ...(cancelled ? { eventStatus: 'cancelled' as const } : {}),
    observed: {
      title,
      categoryText: categories.map((item) => item.name).join('; ') || undefined,
      ...(cycle ? { seriesText: cycle.name } : {}),
      ...(venueText ? { venueText } : {}),
      ...(organizerText ? { organizerText } : {}),
      ...(description ? { description } : {}),
      ...(accessText ? { accessText } : {}),
      occurrences: sameDay
        ? [{ raw: start, date: startOcc.date, ...(startOcc.time ? { time: startOcc.time } : {}) }]
        : [],
      ...emptyObservedLists(),
    },
  };
}

function categoryNames(value: unknown): Array<{ name: string; slug: string }> {
  if (!Array.isArray(value)) return [];
  const names: Array<{ name: string; slug: string }> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const name = asNonEmptyString((item as { name?: unknown }).name);
    const slug = asNonEmptyString((item as { slug?: unknown }).slug);
    if (name && slug) names.push({ name, slug });
  }
  return names;
}

// The official Christmas programme names the venue omitted by TEC (venue: []).
// https://basilicadesanmiguel.org/wp-content/uploads/2026/12/PROGRAMACION-MUSICAL-NAVIDAD-2026.jpg
// Keep poster evidence tied to the exact performance, never to the whole calendar.
const confirmedConcerts = new Set([
  '4970|villancicos-para-el-recuerdo|2026-12-16 19:30:00',
  '4973|gran-concierto-solidario-de-navidad-orquesta-filarmonica-proarte|2026-12-18 19:30:00',
  '4976|aba-taano|2026-12-21 19:30:00',
  '4994|concierto-splendor-por-antara-korai|2026-12-23 19:30:00',
]);

function confirmedConcertVenue(
  id: string, url: string, start: string, title: string, description?: string,
): string | undefined {
  const name = 'Basílica Pontificia de San Miguel';
  if (/^Lugar:\s*Basílica (?:Pontificia )?de San Miguel\.?$/iu.test(description ?? '')) return name;
  const slug = new URL(url).pathname.split('/').at(-1);
  return !description && /\bconcierto\b/iu.test(title) && confirmedConcerts.has(`${id}|${slug}|${start}`)
    ? name : undefined;
}

function venueName(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return asNonEmptyString((value as { venue?: unknown }).venue);
}

function organizerName(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const names = value
    .map((item) => {
      if (!item || typeof item !== 'object') return undefined;
      return asNonEmptyString((item as { organizer?: unknown; name?: unknown }).organizer)
        ?? asNonEmptyString((item as { name?: unknown }).name);
    })
    .filter((item): item is string => Boolean(item));
  return names.join('; ') || undefined;
}

function basilicaAccessText(item: TecEvent): string | undefined {
  const fromCost = explicitAccessText(asNonEmptyString(item.cost));
  if (fromCost) return fromCost;
  const details = item.cost_details;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const values = (details as { values?: unknown }).values;
  if (!Array.isArray(values)) return undefined;
  const joined = values
    .map((value) => asNonEmptyString(value))
    .filter((value): value is string => Boolean(value))
    .join(' ');
  return explicitAccessText(joined);
}

function htmlText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return stripTags(value) || undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const trimmed = decodeHtmlEntities(String(value)).trim();
  return trimmed || undefined;
}

function asId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return value.trim();
  return undefined;
}
