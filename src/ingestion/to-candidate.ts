import { madridToday } from '../lib/domain/dates.ts';
import { normalizeText } from '../lib/domain/normalize.ts';
import type { Catalog } from '../lib/domain/catalog.ts';
import type { Candidate } from '../lib/schemas/candidate.ts';
import type { Event, Occurrence, Venue } from '../lib/schemas/index.ts';
import { canonicalizePerformerList } from './classification/performer-role.ts';
import type { PublishableClassification } from './classification/types.ts';
import { eventIdFor, occurrenceIdFor, uniqueId, uniqueSlug } from './ids.ts';
import { fallbackEventIdentity } from './observed-identity.ts';
import { normalizeUrl } from './urls.ts';
import type { NormalizedEvent } from './normalize.ts';
import type { PipelineSource } from './types.ts';
import { hasSufficientNewVenueLocation, isSufficientProposedVenue, matchVenue, unpublishedMatchedVenue, unpublishedParentVenue } from './venues.ts';
import { defaultIngestWindow, isDateInHarvestScope, resolveOccurrencePrecision, type IngestWindow } from './dates.ts';
import { ID_PREFIX } from '../lib/schemas/taxonomies.ts';
import { SOURCE_REGISTRY, resolveCatalogSource } from './registry.ts';
import { canonicalizeComposerList, canonicalizeWorkList } from './composer-name.ts';
import { canonicalizeEventTitle } from './event-title.ts';
import { resolveObservedEntityReferences } from './entity-references.ts';

export type CandidateBuild = {
  candidate?: Candidate;
  skippedReason?: string;
};

export function newEventPublicationSkip(
  event: NormalizedEvent,
  catalog: Catalog,
  now: Date,
  window: IngestWindow = defaultIngestWindow(now),
): string | undefined {
  if (publicationOccurrences(event, now, { window }).length === 0) {
    return emptyScheduleSkipReason(event, now);
  }
  if (!matchVenue(venueHint(event), catalog)) {
    return unrecognizedVenueReason(event, catalog);
  }
  return undefined;
}

export function toCandidate(
  event: NormalizedEvent,
  source: PipelineSource,
  catalog: Catalog,
  now: Date,
  usedIds: Set<string>,
  usedSlugs: Set<string>,
  classification: PublishableClassification,
  window: IngestWindow = defaultIngestWindow(now),
): CandidateBuild {
  if (event.eventStatus === 'cancelled') {
    return { skippedReason: 'cancelado' };
  }
  const publishableOccurrences = resolveOccurrencePrecision(publicationOccurrences(event, now, { window }));
  if (publishableOccurrences.length === 0) {
    return { skippedReason: emptyScheduleSkipReason(event, now) };
  }
  const venueMatch = matchVenue(venueHint(event), catalog);
  if (!venueMatch) {
    return { skippedReason: unrecognizedVenueReason(event, catalog) };
  }

  const catalogSource = resolveCatalogSource(source, catalog);
  const identity = fallbackEventIdentity(event);
  const eventId = uniqueId(eventIdFor(eventIdSourceKey(source), identity), usedIds);
  usedIds.add(eventId);
  const title = canonicalizeEventTitle(event.title);
  const slug = uniqueSlug(title, usedSlugs);
  usedSlugs.add(slug);
  const verified = madridToday(now);
  const occurrences: Occurrence[] = publishableOccurrences.map((occurrence, index) => ({
    id: occurrenceIdFor(eventId, index),
    date: occurrence.date,
    time: occurrence.time,
    status: 'scheduled',
  }));

  const references = resolveObservedEntityReferences(event, catalog);
  const built: Event = {
    schemaVersion: 1,
    id: eventId,
    slug,
    title,
    status: 'scheduled',
    venueId: venueMatch.venue.id,
    organizerIds: references.organizerIds,
    seriesId: references.seriesIds[0] ?? null,
    occurrences,
    performers: canonicalizePerformerList(event.performers),
    composers: canonicalizeComposerList(event.composers),
    works: canonicalizeWorkList(event.works),
    eras: classification.eras?.value ?? [],
    formats: classification.formats?.value ?? [],
    kind: classification.kind.value,
    access: classification.access?.value ?? 'unknown',
    citations: [
      {
        sourceId: catalogSource.id,
        url: normalizeUrl(event.sourceUrl),
        checkedAt: verified,
        ...(event.externalId ? { externalId: event.externalId } : {}),
      },
    ],
    primarySourceId: catalogSource.id,
    lastVerifiedAt: verified,
  };

  const candidate: Candidate = {
    schemaVersion: 1,
    event: built,
  };
  const unpublished = unpublishedMatchedVenue(venueMatch, catalog);
  if (unpublished) {
    candidate.venue = withVerified(unpublished, verified);
    const parent = unpublishedParentVenue(unpublished, catalog);
    if (parent) candidate.venues = [withVerified(parent, verified)];
  }
  if (!catalog.sources.some((item) => item.id === catalogSource.id)) {
    candidate.sources = [catalogSource];
  }
  return { candidate };
}

function withVerified(venue: Venue, lastVerifiedAt: string): Venue {
  return { ...venue, lastVerifiedAt };
}

/**
 * Occurrences that may become a new published event. The hydrated date must
 * still fall inside the active ingest window (default: today → +120 days):
 * a listing inside the window whose detail page moves the concert beyond it
 * is out of scope for create.
 *
 * Existing events may still accept an explicit out-of-window postponement;
 * that path passes `{ allowOutOfWindowDetail: true }`.
 */
export function publicationOccurrences(
  event: NormalizedEvent,
  now: Date,
  options?: { allowOutOfWindowDetail?: boolean; window?: IngestWindow },
): Array<{ date: string; time: string | null }> {
  const window = options?.window ?? defaultIngestWindow(now);
  const today = madridToday(now);
  const future = event.occurrences.filter((occurrence) => occurrence.date >= today);
  const inWindow = future.filter((occurrence) => isDateInHarvestScope(occurrence.date, now, window));
  if (inWindow.length > 0) return inWindow;
  if (options?.allowOutOfWindowDetail && event.dateFromDetail && future.length > 0) {
    return future;
  }
  return [];
}

function emptyScheduleSkipReason(event: NormalizedEvent, now: Date): string {
  const today = madridToday(now);
  const hasFuture = event.occurrences.some((occurrence) => occurrence.date >= today);
  if (!hasFuture && event.dateFromDetail) return 'fecha pasada';
  return 'fuera de ventana';
}

function unrecognizedVenueReason(event: NormalizedEvent, catalog: Catalog): string {
  if (!event.proposedVenue) {
    if (event.sourceId === 'madrid-datos' && event.venueFacilityId) {
      return 'lugar nuevo con datos insuficientes';
    }
    return 'lugar no reconocido';
  }
  if (!isSufficientProposedVenue(event.proposedVenue)) {
    return 'lugar nuevo con datos insuficientes';
  }
  const needle = normalizeText(event.proposedVenue.name);
  const named = catalog.venues.filter((venue) => normalizeText(venue.name) === needle);
  const located = event.proposedVenue.municipality
    ? named.filter(
        (venue) => normalizeText(venue.municipality) === normalizeText(event.proposedVenue!.municipality!),
      )
    : named;
  if (located.length > 1) return 'lugar ambiguo';
  if (located.length === 0 && !hasSufficientNewVenueLocation(event.proposedVenue)) {
    return 'lugar nuevo con datos insuficientes';
  }
  return 'lugar ambiguo';
}

/**
 * Harvest IDs stay keyed by the registry id (`teatro-real` → `evt_teatro_real_…`).
 * Discovery must not bake an operational `discovery` namespace into Event.id:
 * use the canonical Source tail so a later adapter keeps the same identity.
 */
export function eventIdSourceKey(source: PipelineSource): string {
  if (SOURCE_REGISTRY.some((item) => item.id === source.id)) return source.id;
  if (source.catalogSourceId.startsWith(ID_PREFIX.source)) {
    return source.catalogSourceId.slice(ID_PREFIX.source.length);
  }
  return source.id;
}

function venueHint(event: NormalizedEvent) {
  return {
    venueText: event.venueText,
    sourceId: event.sourceId,
    facilityId: event.venueFacilityId,
    address: event.venueAddress,
    proposed: event.proposedVenue,
  };
}

