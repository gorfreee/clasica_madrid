import type { CalendarEvidence } from './calendar-evidence.ts';
import { planCalendar, combineCalendarEvidence, calendarObservationConflict } from './calendar-evidence.ts';
import { madridToday } from '../lib/domain/dates.ts';
import type { Catalog } from '../lib/domain/catalog.ts';
import { normalizeText } from '../lib/domain/normalize.ts';
import { canonicalValuesEqual } from '../lib/validation/promote.ts';
import type { Candidate } from '../lib/schemas/candidate.ts';
import type { Citation, Composer, Event, Occurrence, Performer, Venue, Work } from '../lib/schemas/index.ts';
import { canonicalizePerformerList } from './classification/performer-role.ts';
import { isPublishableInclude, type ClassificationResult } from './classification/types.ts';
import { occurrenceIdFor, uniqueId } from './ids.ts';
import { auditorioIdentityRepresentationsEquivalent } from './identity.ts';
import { materialEventDiffs } from './material-diff.ts';
import type { NormalizedEvent } from './normalize.ts';
import {
  canonicalizeComposerList,
  canonicalizeComposerName,
  canonicalizeWorkList,
  publishedComposerIdentity,
  rewritePublishedComposerName,
  rewritePublishedWorkComposer,
  stripLeadingComposerCreditLabel,
} from './composer-name.ts';
import { canonicalizeEventTitle, canonicalizePerformerName } from './event-title.ts';
import { combineObservedEntityReferences, resolveObservedEntityReferences, type ObservedEntityReferences } from './entity-references.ts';
import { publicationOccurrences } from './to-candidate.ts';
import { normalizeUrl, urlPathIdentity, urlsEquivalent } from './urls.ts';
import { mergeObservedCalendars, resolveOccurrencePrecision, type IngestWindow } from './dates.ts';

export type EventProposal = {
  title: string;
  status?: Event['status'];
  venueId?: string;
  venue?: Venue;
  entityReferences?: ObservedEntityReferences;
  occurrences: Array<{ date: string; time: string | null }>;
  performers: Event['performers'];
  composers: Event['composers'];
  works: Event['works'];
  eras?: Event['eras'];
  formats?: Event['formats'];
  kind?: Event['kind'];
  access?: Event['access'];
  citations: Citation[];
  dateFromDetail?: boolean;
  calendarEvidence?: CalendarEvidence;
  eventStatus?: NormalizedEvent['eventStatus'];
};

export type MergedEvent = {
  event: Event;
  diffs: string[];
  /** Incoming values that were not applied to published canonical/enrichment fields. */
  diagnostics: string[];
  /** The published event is returned untouched when occurrence IDs cannot be assigned. */
  ambiguousReason?: string;
};

export function proposalFromObservation(
  event: NormalizedEvent,
  options: {
    catalogSourceId: string;
    now: Date;
    catalog?: Catalog;
    venueId?: string;
    venue?: Venue;
    classification?: ClassificationResult;
    window?: IngestWindow;
  },
): EventProposal {
  const verified = madridToday(options.now);
  const classification = options.classification;
  const include = classification && isPublishableInclude(classification);
  const citation: Citation = {
    sourceId: options.catalogSourceId,
    url: normalizeUrl(event.sourceUrl),
    checkedAt: verified,
    ...(event.externalId ? { externalId: event.externalId } : {}),
  };

  const proposal: EventProposal = {
    title: canonicalizeEventTitle(event.title),
    status: observedStatus(event),
    venueId: options.venueId,
    ...(options.catalog ? { entityReferences: resolveObservedEntityReferences(event, options.catalog) } : {}),
    occurrences: event.calendarEvidence
      ? event.occurrences.filter(o => o.date >= verified)
      : observedSchedule(event, options.now, options.window),
    performers: canonicalizePerformerList(event.performers),
    composers: canonicalizeComposerList(event.composers),
    works: canonicalizeWorkList(event.works),
    citations: [citation],
    ...(event.calendarEvidence ? { calendarEvidence: event.calendarEvidence } : {}),
    ...(event.dateFromDetail ? { dateFromDetail: true } : {}),
    ...(event.eventStatus ? { eventStatus: event.eventStatus } : {}),
  };
  if (options.venue) proposal.venue = options.venue;
  if (include) {
    proposal.eras = classification.eras?.value ?? [];
    proposal.formats = classification.formats?.value ?? [];
    proposal.kind = classification.kind.value;
    proposal.access = classification.access?.value ?? 'unknown';
  }
  return proposal;
}

export function mergeProposals(base: EventProposal, incoming: EventProposal): EventProposal {
  return {
    title: incoming.title || base.title,
    status: incoming.status ?? base.status,
    venueId: incoming.venueId ?? base.venueId,
    venue: incoming.venue ?? base.venue,
    entityReferences: combineObservedEntityReferences(base.entityReferences, incoming.entityReferences),
    occurrences: mergeObservedCalendars(base, incoming),
    performers: preferNonEmpty(base.performers, incoming.performers),
    composers: preferNonEmpty(base.composers, incoming.composers),
    works: preferNonEmpty(base.works, incoming.works),
    eras: preferOptionalArray(base.eras, incoming.eras),
    formats: preferOptionalArray(base.formats, incoming.formats),
    kind: incoming.kind ?? base.kind,
    access: mergeAccess(base.access, incoming.access),
    citations: mergeCitationLists(base.citations, incoming.citations),
    calendarEvidence: combineCalendarEvidence(base.calendarEvidence, incoming.calendarEvidence),
    dateFromDetail: base.dateFromDetail || incoming.dateFromDetail,
    eventStatus: incoming.eventStatus ?? base.eventStatus,
  };
}

/**
 * Merge an observation into a published event.
 *
 * Source-owned fields may update: status, occurrences, venueId (when matched),
 * citations, lastVerifiedAt.
 *
 * Canonical/enrichment fields stay conservative: prefer the published value
 * over a later classifier or a thinner scrape. Empty incoming lists never
 * wipe published data. `title`, `kind` and `eras`/`formats` keep the published
 * value when both sides have one (union/replace would drop `choral`).
 * `performers`, `composers` and `works` grow monotonically: a later observation
 * may append identities only when it is a compatible superset of everything
 * already published. Matching items may still gain `role` / `composerName`;
 * an incoming item without `role` never removes a published one. A later
 * scrape of the same source that omits a heading-like name or a previously
 * inferred role is not a compatible superset, so those corrections are not
 * applied here.
 * A Music/Música credit label is the same identity as the person it wraps, so
 * a cleaner observation can replace `Music Gioachino Rossini` with
 * `Gioachino Rossini` without dropping other published composers.
 * A poorer or conflicting observation never deletes published identities.
 * Organizer references follow the same conservative superset policy; a series
 * can fill an empty field only from one unambiguous resolved reference.
 * Typographic title equivalents are not a disagreement.
 */
export function mergeExistingEvent(existing: Event, proposal: EventProposal, now: Date): MergedEvent {
  const planned = proposal.calendarEvidence ? planCalendar(existing.occurrences, proposal.occurrences, proposal.calendarEvidence, existing.id, madridToday(now)) : undefined;
  const ambiguousReason = planned?.reason ?? occurrenceMergeConflict(existing, proposal);
  if (ambiguousReason) return { event: existing, diffs: [], diagnostics: [ambiguousReason], ambiguousReason };
  const verified = madridToday(now);
  const status = mergeStatus(existing.status, proposal.status);
  const occurrences = planned?.occurrences?.map(item => withOccurrenceStatus(item, status === 'cancelled')) ?? mergeOccurrences(existing, proposal, status);
  const title = mergePublishedTitle(existing.title, proposal.title);
  const kind = mergePublishedKind(existing.kind, proposal.kind);
  const eras = mergePublishedTaxonomy('eras', existing.eras, proposal.eras);
  const formats = mergePublishedTaxonomy('formats', existing.formats, proposal.formats);
  const performers = mergePublishedList(
    'performers',
    existing.performers.map(withCanonicalPerformerName),
    proposal.performers.map(withCanonicalPerformerName),
    (item) => normalizeText(item.name),
    enrichPerformer,
  );
  const composers = mergePublishedList(
    'composers',
    existing.composers.map(rewritePublishedComposerName),
    canonicalizeComposerList(proposal.composers),
    (item) => publishedComposerIdentity(item.name),
    enrichComposer,
  );
  const works = mergePublishedList(
    'works',
    existing.works.map(rewritePublishedWorkComposer),
    canonicalizeWorkList(proposal.works),
    (item) => normalizeText(item.title),
    enrichWork,
  );
  const organizers = mergePublishedList(
    'organizerIds', existing.organizerIds, proposal.entityReferences?.organizerIds ?? [],
    id => id, id => id,
  );
  const series = mergePublishedSeries(existing.seriesId, proposal.entityReferences?.seriesIds ?? []);
  // A direct organizer correction outranks later automated access classifications.
  // Availability applies to the confirmed calendar only, not to newly added dates.
  const manualTicketing = existing.manualTicketing && (
    canonicalValuesEqual(existing.occurrences, occurrences)
      ? existing.manualTicketing
      : { checkedAt: existing.manualTicketing.checkedAt }
  );
  const merged: Event = {
    schemaVersion: existing.schemaVersion,
    id: existing.id,
    slug: existing.slug,
    ...(existing.slugAliases ? { slugAliases: existing.slugAliases } : {}),
    title: title.value,
    status,
    venueId: proposal.venueId ?? existing.venueId,
    organizerIds: organizers.value,
    seriesId: series.value,
    occurrences,
    performers: performers.value,
    composers: composers.value,
    works: works.value,
    eras: eras.value,
    formats: formats.value,
    kind: kind.value,
    access: manualTicketing ? existing.access : (mergeAccess(existing.access, proposal.access) ?? existing.access),
    ...(manualTicketing ? { manualTicketing } : {}),
    citations: mergeCitationLists(existing.citations, proposal.citations),
    primarySourceId: existing.primarySourceId,
    lastVerifiedAt: verified,
  };
  return {
    event: merged,
    diffs: materialEventDiffs(existing, merged),
    diagnostics: [
      title.diagnostic,
      kind.diagnostic,
      eras.diagnostic,
      formats.diagnostic,
      performers.diagnostic,
      composers.diagnostic,
      works.diagnostic,
      organizers.diagnostic,
      series.diagnostic,
    ].filter((item): item is string => Boolean(item)),
  };
}

export function materialProposalConflict(left: EventProposal, right: EventProposal): string | undefined {
  if (left.venueId && right.venueId && left.venueId !== right.venueId) {
    return `venue conflict: ${left.venueId} vs ${right.venueId}`;
  }
  const statuses = [left.status, right.status].filter(Boolean);
  if (statuses.includes('cancelled') && statuses.some((status) => status && status !== 'cancelled')) {
    return 'status conflict: cancelled vs active';
  }
  return calendarObservationConflict(left, right);
}

export function withCandidateEvent(event: Event, venue?: Venue): Candidate {
  const candidate: Candidate = { schemaVersion: 1, event };
  if (venue) candidate.venue = venue;
  return candidate;
}

export function scheduleChangeOf(
  event: NormalizedEvent,
  previous?: Event,
): 'cancelled' | 'postponed' | undefined {
  if (event.eventStatus === 'cancelled') return 'cancelled';
  if (event.eventStatus === 'postponed') return 'postponed';
  if (event.calendarEvidence?.changes?.length && previous) return 'postponed';
  return undefined;
}

function observedStatus(event: NormalizedEvent): Event['status'] | undefined {
  if (event.eventStatus === 'cancelled') return 'cancelled';
  if (event.eventStatus === 'postponed') {
    return event.dateFromDetail ? 'scheduled' : 'postponed';
  }
  if (event.eventStatus === 'scheduled') return 'scheduled';
  return undefined;
}

function observedSchedule(
  event: NormalizedEvent,
  now: Date,
  window?: IngestWindow,
): Array<{ date: string; time: string | null }> {
  if (event.eventStatus === 'cancelled') return [];
  return publicationOccurrences(event, now, { allowOutOfWindowDetail: true, window });
}

function mergeStatus(existing: Event['status'], incoming: Event['status'] | undefined): Event['status'] {
  return incoming ?? existing;
}

function mergeAccess(
  existing: Event['access'] | undefined,
  incoming: Event['access'] | undefined,
): Event['access'] | undefined {
  if (incoming === undefined) return existing;
  if (incoming === 'unknown' && (existing === 'free' || existing === 'paid')) return existing;
  return incoming;
}

function mergePublishedTitle(
  existing: string,
  incoming: string,
): { value: string; diagnostic?: string } {
  if (!incoming || incoming === existing) return { value: existing };
  if (normalizeText(incoming) === normalizeText(existing)) return { value: existing };
  return {
    value: existing,
    diagnostic: `title: se conserva el canónico «${existing}»; la observación proponía «${incoming}»`,
  };
}

function mergePublishedKind(
  existing: Event['kind'],
  incoming: Event['kind'] | undefined,
): { value: Event['kind']; diagnostic?: string } {
  if (incoming === undefined || incoming === existing) return { value: existing };
  return {
    value: existing,
    diagnostic: `kind: se conserva «${existing}»; la observación proponía «${incoming}»`,
  };
}

function mergePublishedSeries(
  existing: Event['seriesId'],
  incoming: string[],
): { value: Event['seriesId']; diagnostic?: string } {
  if (incoming.length === 0) return { value: existing };
  if (incoming.length === 1 && (!existing || existing === incoming[0])) {
    return { value: incoming[0]! };
  }
  return {
    value: existing,
    diagnostic: `seriesId: se conserva la información canónica; la observación proponía ${JSON.stringify(incoming)}`,
  };
}

function mergePublishedTaxonomy<T>(
  field: string,
  existing: T[],
  incoming: T[] | undefined,
): { value: T[]; diagnostic?: string } {
  if (!incoming || incoming.length === 0) return { value: existing };
  if (existing.length === 0) return { value: incoming };
  if (canonicalValuesEqual(existing, incoming)) return { value: existing };
  return {
    value: existing,
    diagnostic: `${field}: se conservan los valores publicados; la observación proponía ${JSON.stringify(incoming)}`,
  };
}

function mergePublishedList<T>(
  field: string,
  existing: T[],
  incoming: T[],
  identityOf: (item: T) => string,
  enrich: (canonical: T, observed: T) => T,
): { value: T[]; diagnostic?: string } {
  if (incoming.length === 0) return { value: existing };
  if (existing.length === 0) return { value: incoming };

  const used = new Set<number>();
  const value = existing.map((item) => {
    const key = identityOf(item);
    if (!key) return item;
    const index = incoming.findIndex((observed, offset) => !used.has(offset) && identityOf(observed) === key);
    if (index < 0) return item;
    used.add(index);
    return enrich(item, incoming[index]!);
  });

  const compatibleSuperset = incomingCoversPublished(existing, incoming, identityOf);
  if (compatibleSuperset) {
    appendUnmatchedIncoming(value, incoming, used, identityOf);
  }

  if (canonicalValuesEqual(value, incoming)) return { value };
  if (compatibleSuperset && value.length > existing.length) return { value };
  return {
    value,
    diagnostic: `${field}: se conserva la información canónica; la observación difería`,
  };
}

function incomingCoversPublished<T>(
  existing: T[],
  incoming: T[],
  identityOf: (item: T) => string,
): boolean {
  return existing.every((item) => {
    const key = identityOf(item);
    if (!key) return true;
    return incoming.some((observed) => identityOf(observed) === key);
  });
}

function appendUnmatchedIncoming<T>(
  value: T[],
  incoming: T[],
  used: Set<number>,
  identityOf: (item: T) => string,
): void {
  const seen = new Set(value.map(identityOf).filter(Boolean));
  for (const [index, observed] of incoming.entries()) {
    if (used.has(index)) continue;
    const key = identityOf(observed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    value.push(observed);
  }
}

function withCanonicalPerformerName(performer: Performer): Performer {
  const name = canonicalizePerformerName(performer.name);
  if (name === performer.name) return performer;
  return performer.role ? { name, role: performer.role } : { name };
}

function enrichPerformer(canonical: Performer, observed: Performer): Performer {
  if (canonical.role || !observed.role) return canonical;
  return { name: canonical.name, role: observed.role };
}

function enrichComposer(canonical: Composer, observed: Composer): Composer {
  if (canonical.name === observed.name) return canonical;
  if (!isCleanerComposerCredit(observed.name, canonical.name)) return canonical;
  return { name: observed.name };
}

/**
 * Same person, cleaner spelling: published still has a Music/Música wrapper
 * that the incoming observation no longer carries.
 */
function isCleanerComposerCredit(observed: string, published: string): boolean {
  if (publishedComposerIdentity(observed) !== publishedComposerIdentity(published)) return false;
  const publishedStripped = stripLeadingComposerCreditLabel(published);
  const observedStripped = stripLeadingComposerCreditLabel(observed);
  const publishedHadLabel = publishedStripped !== published.trim();
  const observedHadLabel = observedStripped !== observed.trim();
  return publishedHadLabel && !observedHadLabel;
}

function enrichWork(canonical: Work, observed: Work): Work {
  if (canonical.composerName || !observed.composerName) return canonical;
  const composerName = canonicalizeComposerName(observed.composerName);
  if (!composerName) return canonical;
  return { title: canonical.title, composerName };
}

function preferNonEmpty<T>(existing: T[], incoming: T[]): T[] {
  return incoming.length > 0 ? incoming : existing;
}

function preferOptionalArray<T>(existing: T[] | undefined, incoming: T[] | undefined): T[] | undefined {
  if (incoming && incoming.length > 0) return incoming;
  if (existing && existing.length > 0) return existing;
  return incoming ?? existing;
}

/** A published unknown occurrence owns an ID; several new times cannot tell us which one. */
export function occurrenceMergeConflict(existing: Event, proposal: EventProposal): string | undefined {
  if (proposal.occurrences.length === 0) return undefined;
  for (const current of existing.occurrences) {
    if (current.time !== null) continue;
    const observedTimes = proposal.occurrences
      .filter(item => item.date === current.date && item.time !== null).map(item => item.time);
    const times = new Set([...existing.occurrences, ...proposal.occurrences]
      .filter(item => item.date === current.date && item.time !== null).map(item => item.time));
    const replacingSingle = existing.occurrences.length === 1 && proposal.dateFromDetail &&
      !proposal.occurrences.some(item => item.date === current.date);
    if ((observedTimes.length > 0 && times.size > 1) ||
      (replacingSingle && resolveOccurrencePrecision(proposal.occurrences).length > 1)) {
      return `schedule-review: no se puede asignar ${current.id} sin hora a varias sesiones acreditadas`;
    }
  }
  return undefined;
}

function mergeOccurrences(existing: Event, proposal: EventProposal, status: Event['status']): Occurrence[] {
  const incoming = resolveOccurrencePrecision(proposal.occurrences, existing.occurrences);
  const cancelled = status === 'cancelled';
  if (incoming.length === 0) {
    return existing.occurrences.map((item) => withOccurrenceStatus(item, cancelled));
  }

  if (existing.occurrences.length === 1 && incoming.length === 1 &&
      (existing.status === 'postponed' || proposal.eventStatus === 'postponed')) {
    const current = existing.occurrences[0]!;
    const next = incoming[0]!;
    return [
      withOccurrenceStatus(
        {
          ...current,
          date: next.date,
          // Precision from a previous date is not evidence for a postponement.
          time: next.time,
        },
        cancelled,
      ),
    ];
  }

  const used = new Set(existing.occurrences.map((item) => item.id));
  const unmatchedExisting = [...existing.occurrences];
  const result: Occurrence[] = [];
  const calendar = resolveOccurrencePrecision([...existing.occurrences, ...incoming]);
  const soleTimeOnDate = (date: string): string | undefined => {
    const sameDate = calendar.filter(item => item.date === date);
    return sameDate.length === 1 ? sameDate[0]!.time ?? undefined : undefined;
  };

  for (const observed of incoming) {
    const exact = takeOccurrence(
      unmatchedExisting,
      (item) => item.date === observed.date && item.time === observed.time,
    );
    const byDate =
      exact ??
      takeOccurrence(
        unmatchedExisting,
        (item) => item.date === observed.date && item.time === null &&
          observed.time !== null && soleTimeOnDate(observed.date) === observed.time,
      );
    if (byDate) {
      result.push(
        withOccurrenceStatus(
          {
            ...byDate,
            date: observed.date,
            time: observed.time ?? byDate.time,
          },
          cancelled,
        ),
      );
      continue;
    }
    const id = uniqueId(occurrenceIdFor(existing.id, result.length + unmatchedExisting.length), used);
    used.add(id);
    result.push(
      withOccurrenceStatus(
        {
          id,
          date: observed.date,
          time: observed.time,
          status: 'scheduled',
        },
        cancelled,
      ),
    );
  }

  for (const leftover of unmatchedExisting) {
    result.push(withOccurrenceStatus(leftover, cancelled));
  }
  return result.sort(compareOccurrence);
}

function takeOccurrence(
  items: Occurrence[],
  predicate: (item: Occurrence) => boolean,
): Occurrence | undefined {
  const index = items.findIndex(predicate);
  if (index < 0) return undefined;
  return items.splice(index, 1)[0];
}

function withOccurrenceStatus(occurrence: Occurrence, cancelled: boolean): Occurrence {
  return cancelled ? { ...occurrence, status: 'cancelled' } : occurrence;
}

/**
 * Union citations without mixing identity across sources.
 * Only the same source + equivalent URL collapses to one citation. Distinct
 * URLs from one source and references from other sources retain their provenance.
 * A re-verification of an Auditorio ficha by its path slug must not replace
 * an already observed persistent FullCalendar UUID of that same ficha.
 */
export function mergeCitationLists(existing: Citation[], incoming: Citation[]): Citation[] {
  const result = [...existing];
  for (const citation of incoming) {
    const index = result.findIndex(
      (item) => item.sourceId === citation.sourceId && urlsEquivalent(item.url, citation.url),
    );
    if (index < 0) {
      result.push(citation);
      continue;
    }
    const current = result[index]!;
    const incomingId = citation.externalId;
    const derivedAuditorioSlug = incomingId && auditorioIdentityRepresentationsEquivalent(
      current.externalId, current.url, incomingId, citation.url, current.sourceId,
    ) && incomingId === urlPathIdentity(citation.url) && !/^[0-9a-f]{32}$/i.test(incomingId);
    // Two persistent-looking IDs are not a downgrade, even if one matches
    // the path. Do not prevent an already-reconciled correction.
    const externalId = derivedAuditorioSlug ? current.externalId : incomingId ?? current.externalId;
    result[index] = {
      sourceId: current.sourceId,
      url: current.url,
      checkedAt: citation.checkedAt || current.checkedAt,
      ...(externalId ? { externalId } : {}),
    };
  }
  return result;
}

function compareOccurrence(
  left: { date: string; time: string | null },
  right: { date: string; time: string | null },
): number {
  if (left.date !== right.date) return left.date.localeCompare(right.date);
  return (left.time ?? '').localeCompare(right.time ?? '');
}
