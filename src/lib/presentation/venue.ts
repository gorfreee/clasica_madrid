import type { Catalog } from '../domain/catalog.ts';
import {
  findVenueBySlug,
  isScheduledUpcoming,
  isUpcomingOccurrence,
  listVenuesWithUpcoming,
  familyVenueIds,
  isChildVenue,
  rootVenue,
  resolveEvent,
  sortOccurrences,
  type Clock,
  type ResolvedOccurrence,
  systemClock,
} from '../domain/index.ts';
import { isMadridMunicipality } from '../domain/normalize.ts';
import { eventComposerNames } from '../domain/repertoire.ts';
import type { Format } from '../schemas/taxonomies.ts';
import { compactText, metadataSentence } from './search-metadata.ts';
import type { Venue } from '../schemas/venue.ts';
import { areaLabels, eventStatusLabel, formatLabels, occurrenceStatusLabels } from './labels.ts';
import { buildVenueJsonLd } from './json-ld.ts';
import { toAgendaItem, type AgendaItemModel } from './agenda.ts';
import { buildVenueOfficialWebAction, type VenueOfficialWebModel } from './external-action.ts';
import { buildPlaceAddress, type PlaceAddressModel } from './place-address.ts';
import { venuePath, VENUES_INDEX_PATH } from './urls.ts';

export type VenueListItemModel = {
  name: string;
  slug: string;
  href: string;
  municipality: string;
  showMunicipality: boolean;
  upcomingCount: number;
  programmeLabel: string;
  nextDate: string | null;
  nextDateLabel: string | null;
  searchHaystack: string;
};

/** Indexed text for the venues list search: name, municipality and address. */
export function venueSearchHaystack(venue: Pick<Venue, 'name' | 'municipality' | 'address'>): string {
  return [venue.name, venue.municipality, venue.address ?? ''].filter(Boolean).join(' ');
}

type VenueProgramme = {
  upcomingCount: number;
  freeCount: number;
  formats: string[];
  composers: string[];
};

export const VENUE_DESCRIPTION_MAX_LENGTH = 160;

export type VenuePageModel = {
  title: string;
  description: string;
  canonicalPath: string;
  id: string;
  name: string;
  slug: string;
  rootVenueSlug: string;
  parentVenue: { name: string; href: string } | null;
  municipality: string;
  showMunicipality: boolean;
  areaLabel: string;
  address: string | null;
  placeAddress: PlaceAddressModel | null;
  url: string | null;
  officialWeb: VenueOfficialWebModel | null;
  upcoming: AgendaItemModel[];
  programme: VenueProgramme | null;
  summary: string | null;
  transit: string | null;
  previous: (AgendaItemModel & { statusLabel: string | null })[];
  hasHistory: boolean;
  indexable: boolean;
  jsonLd: Record<string, unknown>[];
};

export const VENUE_HISTORY_LIMIT = 20;

export type VenuesIndexModel = {
  title: string;
  description: string;
  canonicalPath: string;
  isEmpty: boolean;
  venues: VenueListItemModel[];
};

export function buildVenuesIndexModel(catalog: Catalog, clock: Clock = systemClock): VenuesIndexModel {
  const activeVenueIds = new Set<string>();
  const venues = listVenuesWithUpcoming(catalog, clock).map(({ venue, occurrences }) => {
    activeVenueIds.add(venue.id);
    return toVenueListItem(venue, occurrences);
  }).sort(
    (left, right) =>
      (left.nextDate ?? '').localeCompare(right.nextDate ?? '') || left.name.localeCompare(right.name, 'es'),
  );
  const inactiveVenues = catalog.venues
    .filter((venue) => !isChildVenue(venue) && !activeVenueIds.has(venue.id))
    .map((venue) => toVenueListItem(venue, []))
    .sort((left, right) => left.name.localeCompare(right.name, 'es'));
  return {
    title: 'Lugares de conciertos en Madrid',
    description: 'Teatros, auditorios, iglesias y otros espacios de conciertos de música clásica en Madrid y su entorno.',
    canonicalPath: VENUES_INDEX_PATH,
    isEmpty: venues.length === 0 && inactiveVenues.length === 0,
    venues: [...venues, ...inactiveVenues],
  };
}

export function listVenuePageSlugs(catalog: Catalog): string[] {
  return catalog.venues.map((venue) => venue.slug);
}

export function buildVenuePageModel(
  catalog: Catalog,
  slug: string,
  clock: Clock = systemClock,
): VenuePageModel | null {
  const venue = findVenueBySlug(catalog, slug);
  if (!venue) return null;
  const isChild = isChildVenue(venue);
  const scopeIds = isChild ? new Set([venue.id]) : familyVenueIds(venue, catalog);
  const now = clock.now();
  const scheduled: ResolvedOccurrence[] = [];
  const historical: ResolvedOccurrence[] = [];
  for (const event of catalog.events) {
    if (!scopeIds.has(event.venueId)) continue;
    const resolved = resolveEvent(event, catalog);
    for (const occurrence of event.occurrences) {
      if (event.status === 'scheduled' && isScheduledUpcoming(occurrence, now)) {
        scheduled.push({ resolved, occurrence });
      } else if (!isUpcomingOccurrence(occurrence.date, occurrence.time, now)) {
        historical.push({ resolved, occurrence });
      }
    }
  }
  const upcoming = sortOccurrences(scheduled).map(toAgendaItem);
  const programme = scheduled.length > 0 ? summariseProgramme(scheduled) : null;
  const hasHistory = historical.length > 0;
  // The archive is a fallback for spaces with no upcoming programme. Keep
  // cancelled/postponed records, with their status, rather than lose history.
  const previous = upcoming.length > 0 ? [] : sortOccurrences(historical)
    .reverse()
    .slice(0, VENUE_HISTORY_LIMIT)
    .map((item) => ({
      ...toAgendaItem(item),
      statusLabel: item.resolved.event.status !== 'scheduled'
        ? eventStatusLabel(item.resolved.event.status)
        : item.occurrence.status !== 'scheduled'
          ? occurrenceStatusLabels[item.occurrence.status]
          : null,
    }));
  const principal = rootVenue(venue, catalog);
  const pageName = isChild ? venue.name : principal.name;
  const showMunicipality = !isMadridMunicipality(principal.municipality);
  const address = principal.address ?? venue.address ?? null;
  const url = principal.url ?? venue.url ?? null;
  return {
    title: venueDocumentTitle(pageName),
    description: venueDescription(venue, programme),
    canonicalPath: venuePath(venue.slug),
    id: venue.id,
    name: pageName,
    slug: venue.slug,
    rootVenueSlug: principal.slug,
    parentVenue: principal.id === venue.id ? null : { name: principal.name, href: venuePath(principal.slug) },
    municipality: principal.municipality,
    showMunicipality,
    areaLabel: areaLabels[principal.area],
    address,
    placeAddress: buildPlaceAddress({
      address,
      municipality: principal.municipality,
      showMunicipality,
    }),
    url,
    officialWeb: buildVenueOfficialWebAction(url),
    upcoming,
    programme,
    summary: venue.summary ?? null,
    transit: venue.transit ?? null,
    previous,
    hasHistory,
    indexable: !isChild && (upcoming.length > 0 || hasHistory),
    jsonLd: buildVenueJsonLd(venue, principal),
  };
}

/** SEO / document title for a venue ficha. Layout appends the site brand. */
export function venueDocumentTitle(venueName: string): string {
  return `Conciertos en ${venueName}`;
}

function venueDescription(venue: Venue, programme: VenueProgramme | null): string {
  const place = isMadridMunicipality(venue.municipality) ? venue.name : `${venue.name}, ${venue.municipality}`;
  const prefix = programme ? 'Próximos conciertos de música clásica en ' : 'Conciertos de música clásica en ';
  const description = metadataSentence(`${prefix}${compactText(place, VENUE_DESCRIPTION_MAX_LENGTH - prefix.length - 1)}`);
  const summary = venue.summary?.trim().replace(/\s+/gu, ' ');
  if (summary) {
    const first = metadataSentence(summary.match(/^.*?[.!?](?=\s|$)/u)?.[0] ?? summary);
    if (description.length + first.length + 1 <= VENUE_DESCRIPTION_MAX_LENGTH) {
      return `${description} ${first}`;
    }
    // The editorial fact takes precedence over repetitive boilerplate.
    const short = metadataSentence(`${programme ? 'Próximos conciertos en ' : 'Conciertos en '}${place}`);
    const budget = VENUE_DESCRIPTION_MAX_LENGTH - short.length - 1;
    if (first.length <= budget) return `${short} ${first}`;
    if (budget >= 30) {
      // Prefer a complete sourced sentence; an explicit excerpt is the fallback.
      const sentences = summary.match(/[^.!?]+[.!?](?=\s|$)/gu) ?? [];
      const complete = sentences.map(metadataSentence).find((sentence) => sentence.length <= budget);
      return `${short} ${complete ?? metadataSentence(compactText(first, budget))}`;
    }
  }
  const free = programme?.freeCount ?? 0;
  const freeLabel = free === 1 ? '1 función gratuita.' : `${free} funciones gratuitas.`;
  return free > 0 && description.length + freeLabel.length + 1 <= VENUE_DESCRIPTION_MAX_LENGTH
    ? `${description} ${freeLabel}` : description;
}

function summariseProgramme(scheduled: ResolvedOccurrence[]): VenueProgramme {
  const formats = new Map<Format, number>();
  const composers = new Map<string, number>();
  const seen = new Set<string>();
  let freeCount = 0;
  for (const { resolved: { event } } of scheduled) {
    if (event.access === 'free') freeCount += 1;
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    for (const format of new Set(event.formats)) {
      if (format !== 'other') formats.set(format, (formats.get(format) ?? 0) + 1);
    }
    for (const composer of eventComposerNames(event)) {
      composers.set(composer, (composers.get(composer) ?? 0) + 1);
    }
  }
  return {
    upcomingCount: scheduled.length,
    freeCount,
    formats: mostProgrammed(formats, (format) => formatLabels[format]),
    composers: mostProgrammed(composers, (name) => name),
  };
}

function mostProgrammed<T extends string>(counts: Map<T, number>, label: (key: T) => string): string[] {
  return [...counts].map(([key, count]) => ({ name: label(key), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'))
    .slice(0, 3)
    .map(({ name }) => name);
}

export function venueUpcomingSummary(count: number): string {
  if (count <= 0) return 'Sin programación próxima';
  if (count === 1) return '1 concierto próximo';
  return `${count} conciertos próximos`;
}

function toVenueListItem(
  venue: Venue,
  occurrences: ReadonlyArray<{ occurrence: { date: string } }>,
): VenueListItemModel {
  const upcomingCount = occurrences.length;
  const nextDate = occurrences[0]?.occurrence.date ?? null;
  return {
    name: venue.name,
    slug: venue.slug,
    href: venuePath(venue.slug),
    municipality: venue.municipality,
    showMunicipality: !isMadridMunicipality(venue.municipality),
    upcomingCount,
    programmeLabel: venueUpcomingSummary(upcomingCount),
    nextDate,
    nextDateLabel: nextDate ? shortDate(nextDate) : null,
    searchHaystack: venueSearchHaystack(venue),
  };
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00Z`));
}
