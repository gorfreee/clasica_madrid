import type { CalendarEvidence } from './calendar-evidence.ts';
import type { Catalog } from '../lib/domain/catalog.ts';
import { isExclusiveScheduleVenueId } from '../lib/domain/venues.ts';
import { normalizeText } from '../lib/domain/normalize.ts';
import type { Event } from '../lib/schemas/index.ts';
import { compareMusicalFacts, musicalFactsFrom } from './musical-identity.ts';
import { normalizeUrl, urlIdentifiesSingleEvent, urlPathIdentity, urlsEquivalent } from './urls.ts';
import {
  compareRecyclableIdentity,
  compareSourceIdentity,
  sourceIdentityCanRecycle,
  type VenueRelation,
} from './source-identity-policy.ts';

export type IdentityMethod = 'externalId' | 'url' | 'alias' | 'strong' | 'slot';

/**
 * Small typed alias from a harvest identifier to a published event.
 * Not a general mapping store: only explicit, reviewed identities.
 */
export type EventIdentityAlias = {
  eventId: string;
  catalogSourceId?: string;
  externalId?: string;
  url?: string;
  /** Reviewed platform migrations apply only to these observed representation dates. */
  dates?: readonly string[];
};

/**
 * Production aliases. Only explicit, reviewed cross-source identities —
 * not a general mapping store and not a substitute for matching.
 */
export const EVENT_IDENTITY_ALIASES: readonly EventIdentityAlias[] = [
  // KG's official ficha and the published municipal listing identify the same
  // Escenario Joven at Galileo, 17/11/2026 19:00. Keep the published slug.
  {
    eventId: 'evt_madrid_datos_50441364',
    catalogSourceId: 'src_katarinagurska_com',
    externalId: '27377',
    url: 'https://katarinagurska.com/evento/escenario-joven-17-noviembre-2026/',
    dates: ['2026-11-17'],
  },
  // CDCM migration: URLs, dates, room and programme compared with the official
  // fichas and published catalogue on 2026-11-12. Never applies to another season.
  {
    eventId: 'evt_teatros_canal_100116_2026_12_02',
    catalogSourceId: 'src_teatros_canal',
    url: 'https://www.cdcm.madrid/teatroscanal/espectaculo/grupo-enigma-0',
    dates: ['2026-12-02'],
  },
  {
    eventId: 'evt_teatros_canal_donde_nace_la_voz_20270324',
    catalogSourceId: 'src_teatros_canal',
    url: 'https://www.cdcm.madrid/teatroscanal/espectaculo/estibaliz-martyn-sergio-kuhlmann',
    dates: ['2027-03-24'],
  },
  {
    eventId: 'evt_fundacion_orcam_la_fundacion_orquesta_y_coro_de_la_comunidad_de_madrid_presenta_la_primera_temporada_de_su_ciclo_de',
    catalogSourceId: 'src_teatro_auditorio_escorial',
    url: 'https://www.cdcm.madrid/auditorioescorial/espectaculo/concierto-navidad-2026',
    dates: ['2026-12-22'],
  },
  {
    eventId: 'evt_auditorio_nacional_orcam_sinfonico_11_final_del_viaje',
    catalogSourceId: 'src_fundacion_orcam',
    externalId: '4861',
    url: 'https://fundacionorcam.org/conciertos/2026-27/final-del-viaje/',
  },
  {
    eventId: 'evt_excelentia_chaikovsky_sibelius_20260930',
    catalogSourceId: 'src_auditorio_nacional',
    externalId: 'excelentia-violin-chaikovsky-y-sinfonia-2-sibelius',
    url: 'https://auditorionacional.inaem.gob.es/es/programacion/excelentia-violin-chaikovsky-y-sinfonia-2-sibelius',
  },
  {
    eventId: 'evt_auditorio_nacional_cndm_lucie_zakova',
    catalogSourceId: 'src_cndm',
    externalId: '23846',
    url: 'https://cndm.inaem.gob.es/node/23846',
  },
  {
    eventId: 'evt_madrid_tempo_inauguracion_20260901',
    catalogSourceId: 'src_madrid_a_tempo',
    externalId: 'cc99d72e-7aa5-4eea-b32c-8eb17a8dce00',
    url: 'https://www.madridatempo.com/post/ii-festival-internacional-de-piano-madrid-a-tempo-concierto-de-inauguración',
  },
  {
    eventId: 'evt_madrid_datos_50265531',
    catalogSourceId: 'src_fundacionpiumosso_com',
    externalId: '2187',
    url: 'https://www.fundacionpiumosso.com/evento/victor-tretyakov-piano',
  },
];

export type IdentityFacts = {
  sourceUrl: string;
  externalId?: string;
  title: string;
  occurrences: Array<{ date: string; time: string | null; status?: string }>;
  performers?: Array<{ name: string; role?: string }>;
  composers?: Array<{ name: string }>;
  works?: Array<{ title: string; composerName?: string }>;
  dateFromDetail?: boolean;
  calendarEvidence?: CalendarEvidence;
  eventStatus?: 'scheduled' | 'cancelled' | 'postponed';
};

export type SharedSourceAssignment = {
  event: Event;
  occurrences: Array<{ date: string; time: string | null }>;
};

export type IdentityMatch =
  | { kind: 'unmatched' }
  | { kind: 'matched'; event: Event; method: IdentityMethod }
  | {
      kind: 'matched-many';
      events: Event[];
      method: IdentityMethod;
      assigned: SharedSourceAssignment[];
      /** Recycled identities cannot cancel all historical owners of a URL. */
      scopeCancellationToAssignments?: boolean;
    }
  | { kind: 'ambiguous'; events: Event[]; methods: IdentityMethod[]; reason: string };

const METHOD_RANK: Record<IdentityMethod, number> = {
  externalId: 0,
  url: 1,
  alias: 2,
  strong: 3,
  slot: 4,
};

const SOURCE_IDENTITY_METHODS = new Set<IdentityMethod>(['externalId', 'url', 'alias']);

export function matchEventIdentity(
  catalog: Catalog,
  observed: IdentityFacts,
  options: {
    catalogSourceId: string;
    venueId?: string;
    aliases?: readonly EventIdentityAlias[];
    /** Slot matching is the ingest reconciler's second line. Batch apply keeps high-precision methods only. */
    allowSlot?: boolean;
  },
): IdentityMatch {
  const hits: Array<{ event: Event; method: IdentityMethod }> = [];

  if (observed.externalId) {
    for (const event of catalog.events) {
      if (eventMatchesExternalId(event, options.catalogSourceId, observed.externalId)) {
        hits.push({ event, method: 'externalId' });
      }
    }
  }

  const fichaOwners = auditorioFichaOwners(catalog, observed, options.catalogSourceId);
  const representationOwners = auditorioRepresentationOwners(catalog, observed, options.catalogSourceId);
  for (const event of catalog.events) {
    if (
      eventMatchesUrl(event, observed.sourceUrl, {
        catalogSourceId: options.catalogSourceId,
        observedExternalId: observed.externalId,
        // A shared ficha stays on the strict externalId check. Equivalence
        // applies only when one published citation owns that URL.
        acceptEquivalentExternalId: fichaOwners.length === 1,
      })
    ) {
      hits.push({ event, method: 'url' });
    }
  }

  const aliases = options.aliases ?? EVENT_IDENTITY_ALIASES;
  for (const alias of aliases) {
    if (!aliasMatches(alias, observed, options.catalogSourceId)) continue;
    const event = catalog.events.find((item) => item.id === alias.eventId);
    if (event) hits.push({ event, method: 'alias' });
  }

  if (options.venueId) {
    for (const event of catalog.events) {
      if (eventMatchesStrong(event, observed, options.venueId, options.catalogSourceId)) {
        hits.push({ event, method: 'strong' });
      }
    }
  }

  const guarded = guardSourceHits(hits, observed, options, catalog);
  if (guarded.kind === 'ambiguous') return guarded;
  const precise = collapseHits(guarded.hits, observed);
  if (precise.kind === 'matched-many' && guarded.recyclable) {
    return { ...precise, scopeCancellationToAssignments: true };
  }
  if (precise.kind !== 'unmatched') return precise;
  if (fichaOwners.length > 1 && representationOwners.length > 0) {
    return {
      kind: 'ambiguous',
      events: fichaOwners,
      methods: fichaOwners.map(() => 'url'),
      reason: `source-identity-review: ficha del Auditorio compartida por identificadores distintos (${fichaOwners.map((event) => event.id).join(', ')})`,
    };
  }
  if (options.allowSlot === false) return { kind: 'unmatched' };
  return matchExclusiveSlot(catalog, observed, options.venueId);
}

function guardSourceHits(
  hits: Array<{ event: Event; method: IdentityMethod }>,
  observed: IdentityFacts,
  options: { catalogSourceId: string; venueId?: string; aliases?: readonly EventIdentityAlias[] },
  catalog: Catalog,
): { kind: 'filtered'; hits: typeof hits; recyclable: boolean } | Extract<IdentityMatch, { kind: 'ambiguous' }> {
  const accepted: typeof hits = [];
  const reviews: typeof hits = [];
  const rejected: typeof hits = [];
  const guardedIds = new Set<string>();
  let recyclableSource = false;
  for (const hit of hits) {
    // URL identity can cross sources (e.g. Discovery): use the provenance of
    // the matching citation too, rather than just the incoming source.
    const recyclable = sourceIdentityCanRecycle(options.catalogSourceId) || hit.event.citations.some((citation) =>
      sourceIdentityCanRecycle(citation.sourceId) && urlsEquivalent(citation.url, observed.sourceUrl),
    );
    // Reviewed aliases retain their explicit mapping, except for known
    // recyclable sources. Strong/slot hits already require independent facts.
    if (!recyclable && hit.method !== 'url' && hit.method !== 'externalId') {
      accepted.push(hit); continue;
    }
    recyclableSource ||= recyclable;
    // Even for cancellations, an attested calendar owner must win over an
    // unrelated older performance that happens to share the source identity.
    guardedIds.add(hit.event.id);
    const relation = catalogVenueRelation(options.venueId, hit.event.venueId, catalog.venues);
    const verdict = (recyclable ? compareRecyclableIdentity : compareSourceIdentity)(
      observed, hit.event, options.venueId, hit.event.venueId, relation,
    );
    if (verdict === 'compatible') accepted.push(hit);
    // Persisting the new URL must not undo an already reviewed alias for this
    // exact event. Keep reviews for competing events and recyclable sources;
    // date-bound aliases have already rejected missing/different-season dates.
    const reviewedAlias = !recyclable && (options.aliases ?? EVENT_IDENTITY_ALIASES).some(alias =>
      alias.dates && alias.eventId === hit.event.id && aliasMatches(alias, observed, options.catalogSourceId),
    );
    if (verdict === 'review' && !reviewedAlias) reviews.push(hit);
    if (verdict === 'incompatible' && !recyclable) rejected.push(hit);
  }
  // A stale external ID competing with an independent strong match remains
  // an explicit conflict, as before; do not silently repair published history.
  const hasCurrentExternalOwner = accepted.some(hit => hit.method === 'externalId');
  const competingIds = rejected.filter(hit => !hasCurrentExternalOwner && hit.method === 'externalId' &&
    accepted.some(other => other.method === 'strong' && other.event.id !== hit.event.id));
  if (competingIds.length > 0) {
    const conflict = collapseHits([...competingIds, ...accepted.filter(hit => hit.method === 'strong')], observed);
    if (conflict.kind === 'ambiguous') return conflict;
  }
  // Prefer a current calendar owner to plausible reprogramming of another
  // edition with the same title/music and recycled ID. Never suppress a
  // competing precise hit. General detail URLs also prefer an attested
  // calendar owner over a merely plausible historical reprogramming.
  const ownsObservedDate = (event: Event) => observed.occurrences.some((incoming) =>
    event.occurrences.some((previous) => incoming.date === previous.date),
  );
  const hasCalendarOwner = accepted.some((hit) => guardedIds.has(hit.event.id) && ownsObservedDate(hit.event));
  const compatible = hasCalendarOwner
    ? accepted.filter((hit) => !guardedIds.has(hit.event.id) || ownsObservedDate(hit.event))
    : accepted;
  const unresolved = hasCalendarOwner
    ? reviews.filter((hit) => ownsObservedDate(hit.event))
    : reviews;
  if (unresolved.length > 0) {
    const byId = new Map<string, (typeof hits)[number]>();
    for (const hit of [...compatible, ...unresolved]) {
      const current = byId.get(hit.event.id);
      if (!current || METHOD_RANK[hit.method] < METHOD_RANK[current.method]) byId.set(hit.event.id, hit);
    }
    const plausible = [...byId.values()];
    return {
      kind: 'ambiguous',
      events: plausible.map((hit) => hit.event),
      methods: plausible.map((hit) => hit.method),
      reason: `source-identity-review: varios eventos plausibles o falta evidencia de continuidad/reprogramación (${plausible.map((hit) => hit.event.id).join(', ')})`,
    };
  }
  return { kind: 'filtered', hits: compatible, recyclable: recyclableSource };
}

type VenueParent = { id: string; parentVenueId?: string };

/**
 * Parent/child comes from the catalog, not from splitting a name.
 * A missing id is absence. Sibling rooms are not the same place.
 */
export function catalogVenueRelation(
  observedVenueId: string | undefined,
  existingVenueId: string | undefined,
  venues: readonly VenueParent[],
): VenueRelation {
  if (!observedVenueId || !existingVenueId) return 'absent';
  if (observedVenueId === existingVenueId) return 'same';
  const observed = venues.find((venue) => venue.id === observedVenueId);
  const existing = venues.find((venue) => venue.id === existingVenueId);
  if (observed?.parentVenueId === existingVenueId) return 'refinement';
  if (existing?.parentVenueId === observedVenueId) return 'coarser';
  if (
    observed?.parentVenueId &&
    existing?.parentVenueId &&
    observed.parentVenueId === existing.parentVenueId
  ) {
    return 'sibling';
  }
  return 'unrelated';
}

/**
 * Keeping the identity does not authorize replacing a published room
 * with the building that contains it. A child observation may still
 * refine a published building.
 */
export function preservePreciseVenue(
  observedVenueId: string | undefined,
  publishedVenueId: string | undefined,
  venues: readonly VenueParent[],
): string | undefined {
  if (!publishedVenueId) return observedVenueId;
  if (catalogVenueRelation(observedVenueId, publishedVenueId, venues) === 'coarser') {
    return publishedVenueId;
  }
  return observedVenueId;
}

export function eventMatchesExternalId(event: Event, catalogSourceId: string, externalId: string): boolean {
  return event.citations.some(
    (citation) => citation.sourceId === catalogSourceId && citation.externalId === externalId,
  );
}

const AUDITORIO_CATALOG_SOURCE_ID = 'src_auditorio_nacional';
const PLONE_UUID = /^[0-9a-f]{32}$/i;

/**
 * Plone UUID and the ficha path slug are two representations of one Auditorio
 * concert only when both cite that same event URL. A different UUID, a slug
 * that is not the path, another host, or another source stays incompatible:
 * the URL does not override those externalIds.
 */
export function auditorioIdentityRepresentationsEquivalent(
  leftId: string | undefined,
  leftUrl: string,
  rightId: string | undefined,
  rightUrl: string,
  catalogSourceId: string,
): boolean {
  if (catalogSourceId !== AUDITORIO_CATALOG_SOURCE_ID) return false;
  if (!leftId || !rightId || leftId === rightId) return false;
  if (!urlsEquivalent(leftUrl, rightUrl) || !isAuditorioFichaUrl(leftUrl)) return false;
  const pathId = urlPathIdentity(leftUrl);
  const slug = leftId === pathId ? leftId : rightId === pathId ? rightId : undefined;
  const uuid = slug === leftId ? rightId : slug === rightId ? leftId : undefined;
  return Boolean(slug && uuid && PLONE_UUID.test(uuid));
}

function isAuditorioFichaUrl(url: string): boolean {
  try {
    const parsed = new URL(normalizeUrl(url));
    if (parsed.hostname !== 'auditorionacional.inaem.gob.es') return false;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const programacion = parts.lastIndexOf('programacion');
    return programacion >= 0 && parts.length === programacion + 2;
  } catch {
    return false;
  }
}

function auditorioFichaOwners(
  catalog: Catalog,
  observed: IdentityFacts,
  catalogSourceId: string,
): Event[] {
  if (catalogSourceId !== AUDITORIO_CATALOG_SOURCE_ID || !isAuditorioFichaUrl(observed.sourceUrl)) return [];
  return catalog.events.filter((event) => event.citations.some((citation) =>
    citation.sourceId === catalogSourceId &&
    urlIdentifiesSingleEvent(citation.url) &&
    urlsEquivalent(citation.url, observed.sourceUrl),
  ));
}

function auditorioRepresentationOwners(
  catalog: Catalog,
  observed: IdentityFacts,
  catalogSourceId: string,
): Event[] {
  if (!observed.externalId) return [];
  return catalog.events.filter((event) => event.citations.some((citation) =>
    citation.sourceId === catalogSourceId &&
    auditorioIdentityRepresentationsEquivalent(
      citation.externalId,
      citation.url,
      observed.externalId,
      observed.sourceUrl,
      catalogSourceId,
    ),
  ));
}

/** Same-URL matching is only for event-detail URLs. Listing pages are citations, not identity.
 * Differing externalIds still reject the URL. The only exception is a verified
 * Auditorio UUID/slug pair, and only when the caller has already checked that
 * a single citation owns the ficha. */
export function eventMatchesUrl(
  event: Event,
  sourceUrl: string,
  options?: { catalogSourceId?: string; observedExternalId?: string; acceptEquivalentExternalId?: boolean },
): boolean {
  if (!urlIdentifiesSingleEvent(sourceUrl)) return false;
  return event.citations.some((citation) => {
    if (!urlIdentifiesSingleEvent(citation.url)) return false;
    if (!urlsEquivalent(citation.url, sourceUrl)) return false;
    if (
      options?.observedExternalId &&
      options.catalogSourceId &&
      citation.sourceId === options.catalogSourceId &&
      citation.externalId &&
      citation.externalId !== options.observedExternalId &&
      !(
        options.acceptEquivalentExternalId &&
        auditorioIdentityRepresentationsEquivalent(
          citation.externalId,
          citation.url,
          options.observedExternalId,
          sourceUrl,
          options.catalogSourceId,
        )
      )
    ) {
      return false;
    }
    return true;
  });
}

/** Source hints shared by two observations, with the same provenance rules
 * used against published citations. This is not an equivalence verdict. */
export function sharesObservedSourceIdentity(
  left: IdentityFacts, leftSourceId: string,
  right: IdentityFacts, rightSourceId: string,
): boolean {
  if (leftSourceId === rightSourceId && left.externalId && right.externalId) {
    if (left.externalId === right.externalId) return true;
    return auditorioIdentityRepresentationsEquivalent(
      left.externalId, left.sourceUrl, right.externalId, right.sourceUrl, leftSourceId,
    );
  }
  return urlIdentifiesSingleEvent(left.sourceUrl) && urlIdentifiesSingleEvent(right.sourceUrl) &&
    urlsEquivalent(left.sourceUrl, right.sourceUrl);
}

export function newObservationKeys(
  observed: IdentityFacts,
  catalogSourceId: string,
  venueId?: string,
): string[] {
  const keys: string[] = [];
  const url = normalizeUrl(observed.sourceUrl);
  const dated = observed.occurrences.filter((item) => item.date);
  const recyclable = sourceIdentityCanRecycle(catalogSourceId);
  const urlKey = (suffix: string) =>
    (observed.externalId ? `${suffix}:ext:${observed.externalId}` : suffix) +
    (recyclable ? `:facts:${normalizeText(observed.title)}:${dated.map((item) => `${item.date}:${item.time ?? ''}`).join('|')}` : '');
  if (urlIdentifiesSingleEvent(url)) {
    if (dated.length === 0) {
      keys.push(urlKey(`url:${url}`));
    } else {
      for (const occurrence of dated) {
        keys.push(
          urlKey(
            venueId
              ? `url:${url}:${occurrence.date}:${venueId}`
              : `url:${url}:${occurrence.date}`,
          ),
        );
      }
    }
  } else {
    const title = normalizeText(observed.title);
    if (dated.length === 0) {
      keys.push(urlKey(`listing:${url}:${title}`));
    } else {
      for (const occurrence of dated) {
        keys.push(
          urlKey(
            venueId
              ? `listing:${url}:${occurrence.date}:${venueId}:${title}`
              : `listing:${url}:${occurrence.date}:${title}`,
          ),
        );
      }
    }
  }
  if (venueId) {
    const title = normalizeText(observed.title);
    for (const occurrence of observed.occurrences) {
      keys.push(`strong:${venueId}:${occurrence.date}:${occurrence.time ?? ''}:${title}`);
      const orcamTitle = orcamIdentityTitle(observed.title, catalogSourceId);
      if (orcamTitle && occurrence.time) keys.push(`orcam:${venueId}:${occurrence.date}:${occurrence.time}:${orcamTitle}`);
      const cndmTitle = cndmAuditorioIdentityTitle(observed.title, catalogSourceId);
      if (cndmTitle && occurrence.time) keys.push(`cndm:${venueId}:${occurrence.date}:${occurrence.time}:${cndmTitle}`);
      const cndmLiedTitle = cndmZarzuelaIdentityTitle(observed.title, catalogSourceId);
      if (cndmLiedTitle && occurrence.time) keys.push(`cndm-lied:${venueId}:${occurrence.date}:${occurrence.time}:${cndmLiedTitle}`);
    }
  }
  return keys;
}

export function exclusiveSlotKeys(
  venueId: string | undefined,
  occurrences: Array<{ date: string; time: string | null; status?: string }>,
): string[] {
  if (!venueId) return [];
  return occurrences
    .filter((item) => item.date && item.time && item.status !== 'cancelled')
    .map((item) => `slot:${venueId}:${item.date}:${item.time}`);
}

export function slotIdentityVerdict(left: IdentityFacts, right: IdentityFacts) {
  return compareMusicalFacts(musicalFactsFrom(left), musicalFactsFrom(right));
}

function aliasMatches(
  alias: EventIdentityAlias,
  observed: IdentityFacts,
  catalogSourceId: string,
): boolean {
  if (alias.dates && (!observed.occurrences.length || observed.occurrences.some(o => !alias.dates!.includes(o.date)))) return false;
  if (alias.dates && alias.catalogSourceId !== catalogSourceId) return false;
  if (alias.url && urlsEquivalent(alias.url, observed.sourceUrl)) return true;
  if (
    alias.externalId &&
    observed.externalId &&
    alias.externalId === observed.externalId &&
    (!alias.catalogSourceId || alias.catalogSourceId === catalogSourceId)
  ) {
    return true;
  }
  return false;
}

function matchExclusiveSlot(
  catalog: Catalog,
  observed: IdentityFacts,
  venueId: string | undefined,
): IdentityMatch {
  if (!isExclusiveScheduleVenueId(venueId, catalog)) return { kind: 'unmatched' };
  const observedKeys = exclusiveSlotKeys(venueId, observed.occurrences);
  if (observedKeys.length === 0) return { kind: 'unmatched' };

  const matches: Event[] = [];
  const conflicts: Array<{ event: Event; reasons: string[] }> = [];
  const reviews: Event[] = [];
  for (const event of catalog.events) {
    if (event.venueId !== venueId) continue;
    if (event.status === 'cancelled') continue;
    const eventKeys = exclusiveSlotKeys(event.venueId, event.occurrences);
    if (!eventKeys.some((key) => observedKeys.includes(key))) continue;
    const verdict = compareMusicalFacts(musicalFactsFrom(observed), musicalFactsFrom(event));
    if (verdict.kind === 'match') matches.push(event);
    else if (verdict.kind === 'conflict') conflicts.push({ event, reasons: verdict.reasons });
    else reviews.push(event);
  }

  const conflictIds = [...new Set([...matches, ...conflicts.map((item) => item.event)].map((event) => event.id))];
  if (conflicts.length > 0 && matches.length === 0) {
    const first = conflicts[0]!;
    return {
      kind: 'ambiguous',
      events: conflicts.map((item) => item.event),
      methods: ['slot'],
      reason: `schedule-conflict: ${slotConflictLabel(venueId!, observed)} (${first.reasons.join('; ')})`,
    };
  }
  if (matches.length === 1 && conflicts.length === 0) {
    return { kind: 'matched', event: matches[0]!, method: 'slot' };
  }
  if (matches.length > 1 || (matches.length > 0 && conflicts.length > 0)) {
    return {
      kind: 'ambiguous',
      events: [...matches, ...conflicts.map((item) => item.event)],
      methods: ['slot'],
      reason: `schedule-conflict: ${slotConflictLabel(venueId!, observed)}: varios eventos en el mismo hueco (${conflictIds.join(', ')})`,
    };
  }
  if (reviews.length > 0) {
    const ids = reviews.map((event) => event.id).join(', ');
    return {
      kind: 'ambiguous',
      events: reviews,
      methods: ['slot'],
      reason: `schedule-review: ${slotConflictLabel(venueId!, observed)}: evidencia insuficiente para fusionar o contradecir (${ids})`,
    };
  }
  return { kind: 'unmatched' };
}

function slotConflictLabel(venueId: string, observed: IdentityFacts): string {
  const slot = observed.occurrences.find((item) => item.date && item.time);
  return `${venueId} ${slot?.date ?? ''} ${slot?.time ?? ''}`.trim();
}

function eventMatchesStrong(event: Event, observed: IdentityFacts, venueId: string, catalogSourceId: string): boolean {
  if (event.venueId !== venueId) return false;
  // Both title paths require a compatible slot. Reject unrelated dates before
  // comparing repertoire and credits, even at venues with a large archive.
  const compatibleSlot = event.occurrences.some((existing) =>
    observed.occurrences.some((incoming) =>
      incoming.date === existing.date && timesCompatible(incoming.time, existing.time),
    ),
  );
  if (!compatibleSlot) return false;
  if (compareMusicalFacts({ ...musicalFactsFrom(event), title: '' }, { ...musicalFactsFrom(observed), title: '' }).kind === 'conflict') return false;
  if (normalizeText(event.title) !== normalizeText(observed.title)) {
    const equivalent = [
      [orcamIdentityTitle(observed.title, catalogSourceId), orcamIdentityTitle(event.title, event.primarySourceId)],
      [cndmAuditorioIdentityTitle(observed.title, catalogSourceId), cndmAuditorioIdentityTitle(event.title, event.primarySourceId)],
      [cndmZarzuelaIdentityTitle(observed.title, catalogSourceId), cndmZarzuelaIdentityTitle(event.title, event.primarySourceId)],
      [ateneoIdentityTitle(observed.title, catalogSourceId), ateneoIdentityTitle(event.title, event.primarySourceId)],
    ].some(([incoming, existing]) => Boolean(incoming) && incoming === existing);
    if (!equivalent) return false;
    // This source-specific title equivalence requires two explicit equal
    // times; unlike the general exact-title match, unknown time is not enough.
    return event.occurrences.some((a) => observed.occurrences.some((b) =>
      a.date === b.date && Boolean(a.time) && a.time === b.time,
    ));
  }
  return true;
}

/** Auditorio prefixes ORCAM's official title with the cycle and concert
 * number. Keep published titles/slugs and observed facts unchanged; only
 * identity compares the exact remaining title, venue, date and time.
 * Separate keys ensure this does not relax matching for other sources. */
function orcamIdentityTitle(title: string, catalogSourceId: string): string | undefined {
  if (catalogSourceId === 'src_fundacion_orcam') return normalizeText(title) || undefined;
  if (catalogSourceId !== 'src_auditorio_nacional') return undefined;
  const match = /^ORCAM\.\s+(?:Sinfónico|Tiempo de Cámara)\s+\d+\.\s+(.+)$/iu.exec(title);
  return match ? normalizeText(match[1]!) || undefined : undefined;
}

/** CNDM fichas omit the "CNDM." prefix used by the Auditorio calendar. */
function cndmAuditorioIdentityTitle(title: string, catalogSourceId: string): string | undefined {
  if (catalogSourceId === 'src_cndm') {
    return normalizeText(title.replace(/^\[(?:aplazado|cancelado)\]\s*/iu, '')) || undefined;
  }
  if (catalogSourceId !== 'src_auditorio_nacional') return undefined;
  const match = /^CNDM\.\s+(.+)$/iu.exec(title);
  return match ? normalizeText(match[1]!) || undefined : undefined;
}

/** CNDM names both Lied performers while Zarzuela publishes the principal
 * artist as title. Venue, date and explicit time remain mandatory. */
function cndmZarzuelaIdentityTitle(title: string, catalogSourceId: string): string | undefined {
  if (catalogSourceId === 'src_cndm') {
    const principal = title.replace(/^\[(?:aplazado|cancelado)\]\s*/iu, '').split(/\s+&\s+/u)[0];
    return principal ? normalizeText(principal) || undefined : undefined;
  }
  return catalogSourceId === 'src_teatro_zarzuela' ? normalizeText(title) || undefined : undefined;
}

/**
 * Ateneo prefixes partner listings with its cycle or the word "Concierto",
 * and sometimes inserts the solo instrument between artist and programme.
 * This equivalence remains gated by exact venue, date and explicit time.
 */
function ateneoIdentityTitle(title: string, catalogSourceId: string): string | undefined {
  if (![
    'src_ateneo_madrid',
    'src_fundacionpiumosso_com',
    'src_tala_producciones_es',
  ].includes(catalogSourceId)) return undefined;
  const comparable = title
    .replace(/^[«“"']?Ciclo\s+El\s+Sal[oó]n\s+del\s+Ateneo[»”"']?\.\s*/iu, '')
    .replace(/^Concierto\s+/iu, '')
    .replace(/\s+piano\s*[-–—]\s*/iu, '. ');
  return normalizeText(comparable) || undefined;
}

function timesCompatible(left: string | null, right: string | null): boolean {
  if (!left || !right) return true;
  return left === right;
}

function collapseHits(
  hits: Array<{ event: Event; method: IdentityMethod }>,
  observed: IdentityFacts,
): IdentityMatch {
  if (hits.length === 0) return { kind: 'unmatched' };

  const byId = new Map<string, { event: Event; method: IdentityMethod }>();
  for (const hit of hits) {
    const current = byId.get(hit.event.id);
    if (!current || METHOD_RANK[hit.method] < METHOD_RANK[current.method]) {
      byId.set(hit.event.id, hit);
    }
  }

  const unique = [...byId.values()];
  if (unique.length === 1) {
    const only = unique[0]!;
    return { kind: 'matched', event: only.event, method: only.method };
  }

  const ids = unique.map((item) => item.event.id).join(', ');
  if (!unique.every((item) => SOURCE_IDENTITY_METHODS.has(item.method))) {
    return {
      kind: 'ambiguous',
      events: unique.map((item) => item.event),
      methods: unique.map((item) => item.method),
      reason: `varios eventos plausibles: ${ids}`,
    };
  }

  const events = unique.map((item) => item.event);
  const split = assignOccurrences(observed, events);
  if (split.overlap) {
    return {
      kind: 'ambiguous',
      events,
      methods: unique.map((item) => item.method),
      reason: `varios eventos plausibles con fechas solapadas: ${ids}`,
    };
  }

  const method = unique.reduce(
    (best, item) => (METHOD_RANK[item.method] < METHOD_RANK[best] ? item.method : best),
    unique[0]!.method,
  );
  return {
    kind: 'matched-many',
    events,
    method,
    assigned: unique.map((item) => ({
      event: item.event,
      occurrences: split.byEventId.get(item.event.id) ?? [],
    })),
  };
}

function assignOccurrences(
  observed: IdentityFacts,
  events: Event[],
): {
  overlap: boolean;
  byEventId: Map<string, Array<{ date: string; time: string | null }>>;
} {
  const byEventId = new Map<string, Array<{ date: string; time: string | null }>>();
  for (const event of events) byEventId.set(event.id, []);
  let overlap = false;
  for (const incoming of observed.occurrences) {
    const owners = events.filter((event) =>
      event.occurrences.some(
        (existing) =>
          existing.date === incoming.date && timesCompatible(existing.time, incoming.time),
      ),
    );
    if (owners.length > 1) {
      overlap = true;
      continue;
    }
    if (owners.length === 1) {
      byEventId.get(owners[0]!.id)!.push({ date: incoming.date, time: incoming.time });
    }
  }
  return { overlap, byEventId };
}
