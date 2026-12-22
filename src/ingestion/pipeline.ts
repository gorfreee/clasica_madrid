import type { Catalog } from '../lib/domain/catalog.ts';
import type { Candidate } from '../lib/schemas/candidate.ts';
import type { AiClassifier, AiCallDiagnostics, AiCallPurpose } from './classification/ai.ts';
import { classifyObserved } from './classification/enrich.ts';
import { isTechnicalClassificationFailure, type ClassificationResult } from './classification/types.ts';
import { isEditorialAiUncertain } from './classification/eligibility-grounding.ts';
import { collapseWhitespace } from './html.ts';
import { discoveryToRawEvents, type DiscoveryBatch } from './discovery.ts';
import { getAdapter } from './registry.ts';
import { resolveIngestSources } from './select-sources.ts';
import { enrichNormalizedEvent } from './enrich-normalized.ts';
import { normalizeRawEvent, normalizeSkipReason, observedFactsFromNormalized } from './normalize.ts';
import { applyCandidateBatch, type BatchApplyResult } from './batch.ts';
import { findPossiblyMissing, type PossiblyMissingEvent } from './disappear.ts';
import { matchEventIdentity, type EventIdentityAlias } from './identity.ts';
import { countHydration, hydrateEvents, memoizeGet, requiredHydrationCoverage } from './hydrate.ts';
import { evaluateIngestHealth } from './health.ts';
import { defaultIngestWindow, type IngestWindow } from './dates.ts';
import {
  reconcileHarvest,
  shouldClassifyObservation,
  type HarvestObservation,
} from './reconcile.ts';
import { attachFailureContext, type IngestObservability } from './observability.ts';
import { decisionHasUnresolvedComposers } from './outcome.ts';
import { buildEventDecision, type IngestEventDecision } from './report.ts';
import { matchVenue } from './venues.ts';
import type {
  AdapterContext,
  AdapterDiscard,
  AdapterDiscardReport,
  IngestAiSummary,
  IngestRunSummary,
  PipelineSource,
  ProposedVenueFacts,
  RawEvent,
  SourceDefinition,
  SourceFailure,
  SourceTemporalCoverage,
  SourceIngestResult,
} from './types.ts';
import {
  emptyAdapterDiscardCounts,
  emptyIngestAiSummary,
  emptyIngestQualitySummary,
  IncompleteListingError,
  tallyAdapterDiscards,
} from './types.ts';
import { takeBrowserFetchAttempts } from './browser-fetch.ts';
import { getText, HttpError, resolveFetchRelay, takeRecordedHttpAttempts, takeRelayRecoveries } from './http.ts';
import { normalizeUrl, urlIdentifiesSingleEvent } from './urls.ts';

export type IngestOptions = {
  dataDir: string;
  catalog: Catalog;
  now: Date;
  dryRun: boolean;
  sourceIds?: string[];
  excludeSourceIds?: string[];
  window?: IngestWindow;
  get?: (url: string) => Promise<string>;
  /** Injected by the CLI. Absent → deterministic path only; uncertain stays unpublished. */
  ai?: AiClassifier;
  identityAliases?: readonly EventIdentityAlias[];
  /** Optional run observability. Must not affect editorial or publication decisions. */
  observability?: IngestObservability;
  /** Optional lower limit for deterministic comparisons/tests; never raises the global cap. */
  sourceConcurrency?: number;
};

export type IngestRun = {
  summary: IngestRunSummary;
  apply: BatchApplyResult;
  rawEvents: RawEvent[];
  candidates: Candidate[];
  decisions: IngestEventDecision[];
  possiblyMissing: PossiblyMissingEvent[];
  adapterDiscards: AdapterDiscard[];
};

export type DiscoveryIngestOptions = Omit<IngestOptions, 'sourceIds' | 'get'> & {
  batch: DiscoveryBatch;
};

export const SOURCE_INGEST_CONCURRENCY = 4;

function prepareNormalizedEvent(raw: RawEvent) {
  const event = normalizeRawEvent(raw);
  return event ? enrichNormalizedEvent(event) : undefined;
}

type HarvestSourceResult = {
  source: SourceDefinition;
  extracted: RawEvent[];
  hydrated: RawEvent[];
  listingIncomplete: boolean;
  listingFailure?: SourceFailure;
  temporalCoverage?: SourceTemporalCoverage;
  coverage?: ReturnType<typeof requiredHydrationCoverage>;
  failure?: SourceFailure;
  adapterDiscards: AdapterDiscard[];
};

export async function runIngest(options: IngestOptions): Promise<IngestRun> {
  const window = options.window ?? defaultIngestWindow(options.now);
  const sources = resolveIngestSources({
    sourceIds: options.sourceIds,
    excludeSourceIds: options.excludeSourceIds,
  });
  const get = memoizeGet(options.get ?? getText);
  const failures: SourceFailure[] = [];
  const sourceResults: Record<string, SourceIngestResult> = {};
  const succeeded: string[] = [];
  const disappearanceSuppressedSources: string[] = [];
  const rawEvents: RawEvent[] = [];
  const listingByRaw = new Map<RawEvent, RawEvent>();
  const obs = options.observability;

  obs?.setStage('extraction');
  const sourceConcurrency = Math.min(
    SOURCE_INGEST_CONCURRENCY,
    Math.max(1, Math.floor(options.sourceConcurrency ?? SOURCE_INGEST_CONCURRENCY) || 1),
  );
  const harvestedSources = await mapConcurrent(sources, sourceConcurrency, async (source): Promise<HarvestSourceResult> => {
    const sourceGet = instrumentSourceGet(get, source.id, obs);
    const adapterDiscards: AdapterDiscard[] = [];
    const reportDiscard = (discard: AdapterDiscardReport) => {
      adapterDiscards.push({ sourceId: source.id, ...discard });
    };
    let temporalCoverage: SourceTemporalCoverage | undefined;
    const reportTemporalCoverage = (coverage: SourceTemporalCoverage) => {
      // The contract is source-wide. Combining independently bounded listings
      // needs an adapter-level completeness proof, not a union of dates here.
      if (temporalCoverage) throw new Error('Temporal coverage must be declared once per source');
      temporalCoverage = coverage;
    };
    try {
      let extracted: RawEvent[];
      let listingIncomplete = false;
      let listingFailure: SourceFailure | undefined;
      try {
        extracted = await measureSourcePhase(obs, source.id, 'extraction', () =>
          extractSource(source, options.now, window, sourceGet, reportDiscard, reportTemporalCoverage));
      } catch (error) {
        if (!(error instanceof IncompleteListingError)) throw error;
        extracted = error.events;
        listingIncomplete = true;
        listingFailure = { sourceId: source.id, message: error.message };
      } finally {
        flushBrowserFetchAttempts(source.id, obs);
      }
      const adapter = getAdapter(source.adapterId);
      const ctx: AdapterContext = { source, now: options.now, window, get: sourceGet };
      const hydrated = await measureSourcePhase(obs, source.id, 'hydration', () =>
        hydrateEvents(extracted, adapter, ctx));
      flushBrowserFetchAttempts(source.id, obs);
      const coverage = adapter.requiresDetailSchedule ? requiredHydrationCoverage(adapter.requiresScheduleHydration ? hydrated.filter(adapter.requiresScheduleHydration) : hydrated) : undefined;
      const failure = coverage?.severe
        ? {
            sourceId: source.id,
            stage: 'hydration' as const,
            message: `cobertura de hydration incompleta: ${coverage.succeeded}/${coverage.required} fichas necesarias; desapariciones no evaluables`,
          }
        : undefined;
      return { source, extracted, hydrated, listingIncomplete, listingFailure, temporalCoverage, coverage, failure: listingFailure ?? failure, adapterDiscards };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      flushBrowserFetchAttempts(source.id, obs);
      return { source, extracted: [], hydrated: [], listingIncomplete: false, failure: { sourceId: source.id, message }, adapterDiscards };
    }
  });

  // mapConcurrent preserves input positions. Consolidating only after every
  // source finishes keeps summaries, observations and downstream ID allocation
  // independent of source completion order.
  const adapterDiscards: AdapterDiscard[] = [];
  for (const result of harvestedSources) {
    const { source, extracted, hydrated, listingIncomplete, temporalCoverage, coverage, failure } = result;
    adapterDiscards.push(...result.adapterDiscards);
    for (const discard of result.adapterDiscards) obs?.recordAdapterDiscard(discard);
    const adapter = getAdapter(source.adapterId);
    const sourceHydration = countHydration(hydrated);
    const extractionFailure = result.listingFailure ?? (failure?.stage !== 'hydration' ? failure : undefined);
    const listingError = extractionFailure?.message;
    const listingFallback = extracted.some((raw) => raw.listingSurface === 'wp-rest')
      ? 'wp-rest' as const
      : undefined;
    const hydrationRecoveries = hydrated.filter((raw) =>
      raw.hydration?.status === 'succeeded' && (raw.hydration.httpStatuses?.length ?? 0) > 0
    ).length;
    const temporalComplete = !temporalCoverage || temporalCoverage.status === 'complete';
    const conflicted = hydrated.some(raw => raw.hydration?.reason === 'source-conflict');
    const hasCurrentObservation = hydrated.some(raw => raw.observed.occurrences.some(
      occurrence => occurrence.date && occurrence.date >= window.from && occurrence.date <= window.to,
    ));
    const usableCoverage = !temporalCoverage || temporalCoverage.status === 'complete'
      || (temporalCoverage.status === 'partial'
        && temporalCoverage.interval.from <= window.to && temporalCoverage.interval.to >= window.from)
      || (temporalCoverage.status === 'unknown' && hasCurrentObservation);
    const sourceResult: SourceIngestResult = {
      extraction: {
        status: listingIncomplete ? 'incomplete' : extractionFailure ? 'failed' : 'succeeded',
        ...(extractionFailure ? { message: extractionFailure.message } : {}),
      },
      ...(temporalCoverage ? { temporalCoverage } : {}),
      extractedEvents: extracted.length,
      hydratedEvents: hydrated.length,
      hydrationAttempted: sourceHydration.attempted,
      hydrationSucceeded: sourceHydration.succeeded,
      hydrationFailed: sourceHydration.failed,
      hydrationRequired: coverage?.required ?? 0,
      hydrationIncomplete: coverage?.incomplete ?? false,
      hydrationSevere: coverage?.severe ?? false,
      disappearanceEligible: !failure && !listingIncomplete && !coverage?.incomplete && !conflicted && temporalComplete,
      usable: !failure && usableCoverage,
    };
    sourceResults[source.id] = sourceResult;
    obs?.recordSourceStats({
      ...sourceResult,
      sourceId: source.id,
      hydrationSkippedOutsideWindow: hydrated.filter((raw) => raw.hydration?.reason === 'outside-window').length,
      hydrationSkippedCircuitOpen: hydrated.filter((raw) => raw.hydration?.reason === 'circuit-open').length,
      hydrationRecoveries,
      status: failure ? 'failed' : 'ok',
      usesHydration: Boolean(adapter.hydrate),
      hydrationReached: hydrated.length > 0 || !extractionFailure,
      listingError,
      listingFallback,
      adapterDiscards: result.adapterDiscards.length,
      adapterDiscardsByReason: tallyAdapterDiscards(result.adapterDiscards).byReason,
    });
    const listingByUrl = new Map<string, RawEvent>();
    for (const listing of extracted) {
      listingByUrl.set(normalizeUrl(listing.sourceUrl), listing);
    }
    for (const raw of hydrated) {
      const listing = listingByUrl.get(normalizeUrl(raw.sourceUrl));
      if (listing) listingByRaw.set(raw, listing);
      obs?.recordObservation({ raw, listing: listing ?? raw, normalized: prepareNormalizedEvent(raw) });
    }
    rawEvents.push(...hydrated);
    // Full failures are already excluded through sourcesFailed; preserve the
    // existing incomplete-source projection for report consumers.
    if (listingIncomplete || coverage?.incomplete || conflicted || !temporalComplete) disappearanceSuppressedSources.push(source.id);
    if (failure) {
      failures.push(failure);
      obs?.recordSourceFailure(source.id, failure.message);
    } else {
      succeeded.push(source.id);
    }
  }

  return ingestPreparedEvents({
    ...options,
    window,
    rawEvents,
    listingByRaw,
    sources,
    harvest: {
      attempted: sources,
      succeeded,
      failed: failures,
      sourceResults,
      disappearanceSuppressedSources,
      adapterDiscards,
    },
  });
}

/**
 * Import observed facts from a DiscoveryBatch into the shared ingest pipeline.
 * Skips harvest extraction, hydration and possiblyMissing: a point observation
 * is not complete coverage of a source.
 */
export async function runDiscoveryIngest(options: DiscoveryIngestOptions): Promise<IngestRun> {
  const window = options.window ?? defaultIngestWindow(options.now);
  const { rawEvents, sources } = discoveryToRawEvents(options.batch, options.catalog);
  const listingByRaw = new Map<RawEvent, RawEvent>();
  const obs = options.observability;
  for (const raw of rawEvents) {
    obs?.recordObservation({ raw, listing: raw, normalized: prepareNormalizedEvent(raw) });
  }
  return ingestPreparedEvents({
    ...options,
    window,
    rawEvents,
    listingByRaw,
    sources,
  });
}

async function ingestPreparedEvents(
  options: IngestOptions & {
    window: IngestWindow;
    rawEvents: RawEvent[];
    listingByRaw: Map<RawEvent, RawEvent>;
    sources: readonly PipelineSource[];
    harvest?: {
      attempted: SourceDefinition[];
      succeeded: string[];
      failed: SourceFailure[];
      sourceResults: Record<string, SourceIngestResult>;
      disappearanceSuppressedSources: string[];
      adapterDiscards: AdapterDiscard[];
    };
  },
): Promise<IngestRun> {
  const window = options.window;
  const rawEvents = options.rawEvents;
  const listingByRaw = options.listingByRaw;
  const sources = options.sources;
  const harvest = options.harvest;
  const obs = options.observability;
  const succeeded = harvest?.succeeded ?? sources.map((source) => source.id);
  const failures = harvest?.failed ?? [];
  const disappearanceSuppressedSources = harvest?.disappearanceSuppressedSources ?? [];
  const adapterDiscards = harvest?.adapterDiscards ?? [];

  rawEvents.sort((left, right) => {
    if (left.sourceId !== right.sourceId) return left.sourceId.localeCompare(right.sourceId);
    return left.sourceUrl.localeCompare(right.sourceUrl);
  });

  const decisions: IngestEventDecision[] = [];
  let skippedUnusable = 0;
  const eligibility = { include: 0, exclude: 0, uncertain: 0 };
  const aiUsage = emptyIngestAiSummary();

  const ai = wrapAi(options.ai, aiUsage);

  obs?.setStage('classification');
  const bySource = new Map(sources.map((source) => [source.id, source]));
  // Identity is resolved before the publication gate. Classification stays
  // concurrent; candidate construction and ID allocation stay in source order.
  const prepared = rawEvents.map((raw) => {
    const event = prepareNormalizedEvent(raw);
    const source = event ? bySource.get(event.sourceId) : undefined;
    const venueMatch = event ? matchVenue(venueHint(event), options.catalog) : undefined;
    const venueId = venueMatch?.venue.id;
    const identity =
      event && source
        ? matchEventIdentity(options.catalog, event, {
            catalogSourceId: source.catalogSourceId,
            venueId,
            aliases: options.identityAliases,
          })
        : undefined;
    const classify =
      event && source && identity
        ? shouldClassifyObservation(event, options.catalog, options.now, identity, window)
        : false;
    return { raw, event, source, identity, classify, venueMatch };
  });
  const classified = await mapConcurrent(prepared, options.ai?.concurrency ?? 1, async ({ event, classify, venueMatch }) => {
    if (!event || !classify) return undefined;
    try {
      let aiAttempted = false;
      let aiCall: AiCallDiagnostics | undefined;
      const attemptedPurposes = new Set<AiCallPurpose>();
      const failedPurposes = new Set<AiCallPurpose>();
      const eventAi: AiClassifier | undefined = ai ? {
        classifyBudgetMs: ai.classifyBudgetMs,
        async classify(observed, context) {
          aiAttempted = true;
          const purpose = context?.purpose ?? 'eligibility';
          attemptedPurposes.add(purpose);
          try { return await ai.classify(observed, context); }
          catch (error) {
            failedPurposes.add(purpose);
            throw error;
          }
          finally {
            // Legacy/fake providers are sequential by default. Concurrent providers
            // must emit diagnostics through the per-call context, never shared state.
            if (!aiCall && (options.ai?.concurrency ?? 1) === 1) aiCall = ai.lastDiagnostics?.();
          }
        },
      } : undefined;
      const classification = await classifyObserved(observedFactsFromNormalized(event), {
        ai: eventAi,
        onDiagnostics: (diagnostics) => { aiCall = diagnostics; },
        venue: venueMatch
          ? { id: venueMatch.venue.id, name: venueMatch.venue.name }
          : undefined,
      });
      const enrichedEvent = classification.composers?.value.length
        ? { ...event, composers: classification.composers.value }
        : event;
      return {
        classification,
        event: enrichedEvent,
        aiAttempted,
        aiCall,
        attemptedPurposes: [...attemptedPurposes],
        failedPurposes: [...failedPurposes],
      };
    } catch (error) {
      attachFailureContext(error, {
        stage: 'classification',
        sourceId: event.sourceId,
        sourceUrl: event.sourceUrl,
      });
    }
  });

  const observations: HarvestObservation[] = [];
  for (const [index, { raw, event, source }] of prepared.entries()) {
    const classifiedAt = classified[index];
    if (classifiedAt) {
      eligibility[classifiedAt.classification.eligibility.value] += 1;
      recordAiOutcome(aiUsage, classifiedAt.classification);
      recordTaxonomyOutcome(aiUsage, classifiedAt.classification, classifiedAt.aiCall);
      recordAiPurposeOutcomes(
        aiUsage,
        classifiedAt.classification,
        classifiedAt.attemptedPurposes,
        classifiedAt.failedPurposes,
      );
    }
    if (!event || !source) continue;
    observations.push({
      index,
      raw,
      event: classifiedAt?.event ?? event,
      source,
      classification: classifiedAt?.classification,
      aiAttempted: classifiedAt?.aiAttempted ?? false,
      aiCall: classifiedAt?.aiCall,
    });
  }

  obs?.setStage('reconciliation');
  const reconciled = reconcileHarvest({
    catalog: options.catalog,
    now: options.now,
    window,
    observations,
    aliases: options.identityAliases,
  });

  for (const [index, { raw, event, source }] of prepared.entries()) {
    const finalEvent = classified[index]?.event ?? event;
    if (!event) {
      skippedUnusable += 1;
      decisions.push(
        buildEventDecision({
          raw,
          title: collapseWhitespace(raw.observed.title) || raw.observed.title,
          structuralSkip: normalizeSkipReason(raw) ?? 'no normalizable',
          aiAttempted: false,
          publishable: false,
          candidateGenerated: false,
          listing: listingByRaw.get(raw),
        }),
      );
      continue;
    }
    if (!source) {
      skippedUnusable += 1;
      decisions.push(
        buildEventDecision({
          raw,
          title: finalEvent!.title,
          structuralSkip: 'fuente desconocida',
          aiAttempted: false,
          publishable: false,
          candidateGenerated: false,
          listing: listingByRaw.get(raw),
          normalizedEvent: finalEvent,
        }),
      );
      continue;
    }

    const result = reconciled.byIndex.get(index);
    if (result?.skippedReason) skippedUnusable += 1;
    const identity = result
      ? {
          ...(result.action ? { action: result.action } : {}),
          ...(result.method ? { method: result.method } : {}),
          ...(result.eventId ? { eventId: result.eventId } : {}),
          ...(result.eventIds && result.eventIds.length > 0 ? { eventIds: result.eventIds } : {}),
          ...(result.ambiguousReason ? { reason: result.ambiguousReason } : {}),
        }
      : undefined;
    decisions.push(
      buildEventDecision({
        raw,
        title: finalEvent!.title,
        structuralSkip: result?.skippedReason,
        classification: classified[index]?.classification,
        aiAttempted: classified[index]?.aiAttempted ?? false,
        ai: classified[index]?.aiCall,
        publishable: result?.publishable ?? false,
        candidateGenerated: result?.candidateGenerated ?? false,
        identity: identity && Object.keys(identity).length > 0 ? identity : undefined,
        fieldDiffs: result?.fieldDiffs,
        classificationDrift: result?.classificationDrift,
        scheduleChange: result?.scheduleChange,
        batchDuplicate: result?.batchDuplicate,
        mergeDiagnostics: result?.mergeDiagnostics,
        listing: listingByRaw.get(raw),
        normalizedEvent: finalEvent,
        candidate: result?.candidate,
      }),
    );
  }

  for (const decision of decisions) obs?.recordDecision(decision);

  mergeProviderStats(aiUsage, options.ai);

  obs?.setStage('apply');
  const apply = await applyCandidateBatch(options.catalog, reconciled.candidates, options.dataDir, {
    dryRun: options.dryRun,
    publicationPlan: reconciled.publicationPlan,
  }).catch((error: unknown) => attachFailureContext(error, { stage: 'apply' }));

  // Listings with detail-only schedules still prove presence when a ficha fails
  // or is not requested. This must not apply a partial calendar to the event.
  const seenEventIds = new Set(reconciled.seenEventIds);
  const harvestSources = harvest?.attempted ?? [];
  markDiscardedCatalogEventsSeen(options.catalog, harvestSources, adapterDiscards, seenEventIds);
  for (const source of harvestSources.filter((source) => getAdapter(source.adapterId).requiresDetailSchedule)) {
    const urls = new Set(rawEvents.filter((raw) => raw.sourceId === source.id).map((raw) => normalizeUrl(raw.sourceUrl)));
    for (const event of options.catalog.events) {
      if (event.citations.some((citation) => citation.sourceId === source.catalogSourceId && urls.has(normalizeUrl(citation.url)))) seenEventIds.add(event.id);
    }
  }
  const possiblyMissing = harvest
    ? findPossiblyMissing({
        catalog: options.catalog,
        now: options.now,
        window,
        sources: harvestSources,
        succeededSourceIds: succeeded,
        failedSourceIds: failures.map((item) => item.sourceId),
        incompleteSourceIds: disappearanceSuppressedSources,
        seenEventIds,
      })
    : [];

  const hydration = countHydration(rawEvents);
  const classificationDrift = decisions.filter((item) => item.classificationDrift).length;
  const unresolvedTaxonomy = decisions.filter((item) => {
    const snapshot = item.candidate;
    return Boolean(
      item.publishable &&
        item.candidateGenerated &&
        snapshot &&
        (snapshot.eras.length === 0 || snapshot.formats.length === 0),
    );
  }).length;
  const unresolvedComposers = decisions.filter((item) => decisionHasUnresolvedComposers(item)).length;
  const sourcesAttempted = harvest ? harvest.attempted.map((source) => source.id) : sources.map((source) => source.id);
  const health = evaluateIngestHealth({
    batchOk: apply.report.ok,
    fatalReasons: apply.report.issues.some(issue => issue.code === 'publication-integrity') ? ['publication-integrity'] : [],
    sourcesSucceeded: succeeded,
    sourcesFailed: failures,
    sourceResults: harvest?.sourceResults,
    ambiguous: reconciled.stats.ambiguous,
    classificationDrift,
    batchDuplicates: reconciled.stats.batchDuplicates,
    possiblyMissing: possiblyMissing.length,
    hydrationFailed: hydration.failed,
    sourceConflicts: rawEvents.filter(raw => raw.hydration?.reason === 'source-conflict').length,
    unresolvedTaxonomy,
    unresolvedComposers,
    ai: aiUsage,
    requireSourcesSucceeded: harvest ? true : sources.length > 0,
  });
  const summary: IngestRunSummary = {
    window,
    health: health.health,
    autoMergeEligible: health.autoMergeEligible,
    healthReasons: health.healthReasons,
    sourcesAttempted,
    sourcesSucceeded: succeeded,
    sourcesFailed: failures,
    sourceResults: harvest?.sourceResults,
    rawEvents: rawEvents.length,
    skippedUnusable,
    eligibility,
    ai: aiUsage,
    quality: summarizeQuality(decisions),
    candidates: reconciled.candidates.length,
    newEvents: apply.newEvents,
    updatedEvents: apply.updatedEvents,
    unchangedEvents: reconciled.stats.unchangedEvents,
    ambiguous: reconciled.stats.ambiguous,
    possiblyMissing: possiblyMissing.length,
    batchDuplicates: reconciled.stats.batchDuplicates,
    crossSourceCorroborations: reconciled.stats.crossSourceCorroborations,
    written: apply.written,
    dryRun: options.dryRun,
    detailHydrationAttempted: hydration.attempted,
    detailHydrationSucceeded: hydration.succeeded,
    detailHydrationFailed: hydration.failed,
    detailHydrationSkippedOutsideWindow: rawEvents.filter((raw) => raw.hydration?.reason === 'outside-window').length,
    detailHydrationSkippedCircuitOpen: rawEvents.filter((raw) => raw.hydration?.reason === 'circuit-open').length,
    disappearanceSuppressedSources,
    adapterDiscards: adapterDiscards.length > 0 ? tallyAdapterDiscards(adapterDiscards) : emptyAdapterDiscardCounts(),
  };

  return { summary, apply, rawEvents, candidates: reconciled.candidates, decisions, possiblyMissing, adapterDiscards };
}

/**
 * A recognized adapter discard is still positive listing evidence for an
 * already-published event. Exact, source-scoped identities prevent a discarded
 * placeholder from suppressing a genuinely absent neighbour.
 */
function markDiscardedCatalogEventsSeen(
  catalog: Catalog,
  sources: readonly SourceDefinition[],
  discards: readonly AdapterDiscard[],
  seenEventIds: Set<string>,
): void {
  const byId = new Map(sources.map((source) => [source.id, source]));
  for (const discard of discards) {
    const source = byId.get(discard.sourceId);
    if (!source) continue;
    for (const event of catalog.events) {
      const seen = event.citations.some((citation) => {
        if (citation.sourceId !== source.catalogSourceId) return false;
        if (discard.externalId && citation.externalId === discard.externalId) return true;
        return Boolean(
          discard.sourceUrl &&
            urlIdentifiesSingleEvent(discard.sourceUrl) &&
            urlIdentifiesSingleEvent(citation.url) &&
            normalizeUrl(citation.url) === normalizeUrl(discard.sourceUrl),
        );
      });
      if (seen) seenEventIds.add(event.id);
    }
  }
}

function venueHint(event: {
  venueText?: string;
  sourceId: string;
  venueFacilityId?: string;
  venueAddress?: string;
  proposedVenue?: ProposedVenueFacts;
}) {
  return {
    venueText: event.venueText,
    sourceId: event.sourceId,
    facilityId: event.venueFacilityId,
    address: event.venueAddress,
    proposed: event.proposedVenue,
  };
}

export async function extractSource(
  source: SourceDefinition,
  now: Date,
  window: IngestWindow,
  get: (url: string) => Promise<string>,
  reportDiscard?: (discard: AdapterDiscardReport) => void,
  reportTemporalCoverage?: (coverage: SourceTemporalCoverage) => void,
): Promise<RawEvent[]> {
  const adapter = getAdapter(source.adapterId);
  const urls = adapter.resolveFetchUrls(source, now, window);
  const ctx: AdapterContext = { source, now, window, get };
  if (reportDiscard) ctx.reportDiscard = reportDiscard;
  if (reportTemporalCoverage) ctx.reportTemporalCoverage = reportTemporalCoverage;
  const events: RawEvent[] = [];
  const failures: string[] = [];
  let recoveredListing = false;
  for (const url of urls) {
    try {
      const body = adapter.fetchListing
        ? await adapter.fetchListing(url, ctx)
        : await get(url);
      events.push(...(await adapter.extract(body, url, ctx)));
      recoveredListing = true;
    } catch (error) {
      // Only adapters that explicitly advertise independent listings may
      // continue past a broken section. Other listing contracts are atomic.
      if (!adapter.independentListingUrls) throw error;
      if (error instanceof IncompleteListingError) {
        events.push(...error.events);
        recoveredListing = true;
      }
      failures.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) {
    const message = failures.join('; ');
    if (recoveredListing) throw new IncompleteListingError(message, events);
    throw new Error(message);
  }
  return events;
}

function wrapAi(inner: AiClassifier | undefined, usage: IngestAiSummary): AiClassifier | undefined {
  if (!inner) return undefined;
  return {
    classifyBudgetMs: inner.classifyBudgetMs,
    lastDiagnostics: inner.lastDiagnostics?.bind(inner),
    snapshotStats: inner.snapshotStats?.bind(inner),
    async classify(observed, context) {
      usage.attempted += 1;
      const purpose = context?.purpose ?? 'eligibility';
      usage.byPurpose[purpose].attempted += 1;
      if (purpose === 'taxonomy') usage.taxonomyAttempted += 1;
      return inner.classify(observed, context);
    },
  };
}

function recordAiOutcome(usage: IngestAiSummary, classification: ClassificationResult): void {
  if (classification.eligibility.method !== 'ai') return;
  if (classification.eligibility.value === 'uncertain') usage.unresolved += 1;
  else usage.resolved += 1;

  switch (classification.eligibility.ruleId) {
    case 'ai-include':
      usage.include += 1;
      break;
    case 'ai-exclude':
      usage.exclude += 1;
      break;
    case 'ai-invalid-output':
      usage.invalidOutput += 1;
      break;
    case 'ai-malformed-output':
      usage.malformedOutput += 1;
      break;
    case 'ai-incomplete':
      usage.incomplete += 1;
      break;
    case 'ai-rate-limited':
      usage.rateLimited += 1;
      break;
    case 'ai-timeout':
      usage.timeout += 1;
      break;
    default:
      if (isEditorialAiUncertain(classification.eligibility.ruleId)) {
        usage.uncertain += 1;
        break;
      }
      usage.error += 1;
  }
}

function recordTaxonomyOutcome(
  usage: IngestAiSummary,
  classification: ClassificationResult,
  aiCall: AiCallDiagnostics | undefined,
): void {
  const calls = [aiCall, ...(aiCall?.extraCalls ?? [])].filter(
    (item): item is AiCallDiagnostics => Boolean(item),
  );
  if (!calls.some((item) => item.purpose === 'taxonomy')) return;
  if (classification.eligibility.value !== 'include') return;
  const filled =
    (classification.formats?.method === 'ai' && (classification.formats.value.length ?? 0) > 0) ||
    (classification.eras?.method === 'ai' && (classification.eras.value.length ?? 0) > 0) ||
    (classification.kind?.method === 'ai' && classification.eligibility.method !== 'ai');
  if (filled) usage.taxonomyFilled += 1;
}

function recordAiPurposeOutcomes(
  usage: IngestAiSummary,
  classification: ClassificationResult,
  attemptedPurposes: readonly AiCallPurpose[],
  failedPurposes: readonly AiCallPurpose[],
): void {
  const failed = new Set(failedPurposes);
  for (const purpose of attemptedPurposes) {
    const bucket = usage.byPurpose[purpose];
    const resolution = purpose === 'eligibility'
      ? classification.eligibility
      : purpose === 'composer-extraction'
        ? classification.composers
        : purpose === 'access-classification'
          ? classification.access
          : undefined;
    const resolved = purpose === 'eligibility'
      ? classification.eligibility.method === 'ai' && classification.eligibility.value !== 'uncertain'
      : purpose === 'composer-extraction'
        ? classification.composers?.method === 'ai'
          && /^ai-composers-(?:completed|validated)$/.test(classification.composers.ruleId)
        : purpose === 'access-classification'
          ? classification.access?.value !== 'unknown'
          : Boolean(
              (classification.formats?.method === 'ai' && classification.formats.value.length > 0) ||
              (classification.eras?.method === 'ai' && classification.eras.value.length > 0),
            );
    if (resolved) bucket.resolved += 1;
    else bucket.unresolved += 1;
    if (
      failed.has(purpose) ||
      (resolution && isTechnicalClassificationFailure(resolution.ruleId))
    ) {
      bucket.errors += 1;
    }
  }
}

function summarizeQuality(decisions: readonly IngestEventDecision[]) {
  const quality = emptyIngestQualitySummary();
  for (const decision of decisions) {
    const candidate = decision.publishable && decision.candidateGenerated ? decision.candidate : undefined;
    if (!candidate) continue;

    if (candidate.composers.length > 0) quality.composers.populated += 1;
    else {
      quality.composers.unresolved += 1;
      const hasProgrammeEvidence = Boolean(
        decision.normalized?.programText ||
        decision.normalized?.works.some((work) => Boolean(work.composerName)),
      );
      if (!hasProgrammeEvidence) quality.composers.unresolvedNoProgramEvidence += 1;
    }

    if (candidate.eras.length > 0) quality.eras.populated += 1;
    else quality.eras.unresolved += 1;
    if (candidate.formats.length > 0) quality.formats.populated += 1;
    else quality.formats.unresolved += 1;

    if (candidate.access === 'free') quality.access.free += 1;
    else if (candidate.access === 'paid') quality.access.paid += 1;
    else {
      quality.access.unresolved += 1;
      if (decision.normalized?.accessText) quality.access.unresolvedWithEvidence += 1;
      else quality.access.unresolvedNoEvidence += 1;
    }
  }
  return quality;
}

function mergeProviderStats(usage: IngestAiSummary, ai: AiClassifier | undefined): void {
  const stats = ai?.snapshotStats?.();
  if (!stats) return;
  usage.httpRequests = stats.httpRequests;
  usage.retries = stats.retries;
  usage.modelFallbacks = stats.httpFallbacks ?? stats.modelFallbacks;
  usage.logicalCalls = stats.logicalCalls ?? 0;
  usage.sameRouteRetries = stats.sameRouteRetries ?? 0;
  usage.httpFallbacks = stats.httpFallbacks ?? 0;
  usage.fallbackCalls = stats.fallbackCalls ?? 0;
  usage.circuitOpenRoutes = stats.circuitOpenRoutes ?? 0;
  usage.requestsByRoute = stats.requestsByRoute;
  usage.classificationsByRoute = stats.classificationsByRoute;
  usage.requestsByProvider = stats.requestsByProvider ?? {};
  usage.classificationsByProvider = stats.classificationsByProvider ?? {};
  usage.requestsByPurpose = stats.requestsByPurpose ?? {};
  usage.failuresByKind = stats.failuresByKind ?? {};
  usage.rateLimits = stats.rateLimits ?? 0;
  usage.quotaExhausted = stats.quotaExhausted ?? 0;
  usage.concurrencyPressure = stats.concurrencyPressure ?? 0;
  usage.pressureByKind = stats.pressureByKind ?? {};
  usage.concurrencyPressureByRoute = stats.concurrencyPressureByRoute ?? {};
  usage.concurrencyPressureByProvider = stats.concurrencyPressureByProvider ?? {};
  usage.rateLimitsByRoute = stats.rateLimitsByRoute ?? {};
  usage.rateLimitsByProvider = stats.rateLimitsByProvider ?? {};
  usage.routes = stats.routes ?? [];
  usage.requestsByModel = stats.requestsByModel ?? stats.requestsByRoute;
  usage.classificationsByModel = stats.classificationsByModel ?? stats.classificationsByRoute;
  usage.cacheHits = stats.cacheHits ?? 0;
  usage.deferred = stats.deferred ?? 0;
  usage.inputTokensByModel = stats.inputTokensByModel ?? {};
  usage.dailyRequestsByModel = stats.dailyRequestsByModel ?? {};
  usage.inputTokensByRoute = stats.inputTokensByRoute ?? stats.inputTokensByModel ?? {};
  usage.outputTokensByRoute = stats.outputTokensByRoute ?? {};
  usage.thoughtTokensByRoute = stats.thoughtTokensByRoute ?? {};
  usage.dailyRequestsByRoute = stats.dailyRequestsByRoute ?? stats.dailyRequestsByModel ?? {};
}

function measureSourcePhase<T>(
  observability: IngestObservability | undefined,
  sourceId: string,
  phase: 'extraction' | 'hydration',
  task: () => Promise<T>,
): Promise<T> {
  return observability ? observability.measureSourcePhase(sourceId, phase, task) : task();
}

function flushBrowserFetchAttempts(
  sourceId: string,
  observability: IngestObservability | undefined,
): void {
  const attempts = takeBrowserFetchAttempts(sourceId);
  if (!observability) return;
  for (const attempt of attempts) {
    observability.recordHttp({
      sourceId,
      transport: 'browser',
      durationMs: attempt.durationMs,
      retry: attempt.retry,
      ...(attempt.browserFallback ? { browserFallback: true } : {}),
      ...(attempt.status !== undefined ? { status: attempt.status } : {}),
      ...(attempt.timeout ? { timeout: true } : {}),
      ...(attempt.challenge ? { challenge: true } : {}),
    });
  }
}

function instrumentSourceGet(
  get: (url: string) => Promise<string>,
  sourceId: string,
  observability: IngestObservability | undefined,
): (url: string) => Promise<string> {
  if (!observability) return get;
  const failedUrls = new Set<string>();
  return async (url: string) => {
    const startedAtMs = performance.now();
    const retry = failedUrls.has(normalizeUrl(url));
    let transport: 'direct' | 'relay' = 'direct';
    try {
      if (resolveFetchRelay(url)) transport = 'relay';
    } catch {
      transport = 'relay';
    }
    try {
      const body = await get(url);
      recordInstrumentedHttp(observability, sourceId, url, transport, startedAtMs, retry);
      return body;
    } catch (error) {
      failedUrls.add(normalizeUrl(url));
      recordInstrumentedHttp(observability, sourceId, url, transport, startedAtMs, retry, error);
      throw error;
    }
  };
}

function recordInstrumentedHttp(
  observability: IngestObservability,
  sourceId: string,
  url: string,
  transport: 'direct' | 'relay',
  startedAtMs: number,
  retry: boolean,
  error?: unknown,
): void {
  const recorded = takeRecordedHttpAttempts(url);
  if (recorded.length > 0) {
    for (const attempt of recorded) observability.recordHttp({ sourceId, ...attempt, retry: retry || attempt.retry });
    return;
  }
  if (error) takeRelayRecoveries(url);
  observability.recordHttp({
    sourceId,
    transport,
    durationMs: performance.now() - startedAtMs,
    retry,
    ...(error ? classifyHttpFailure(error) : { status: 200, recoveries: takeRelayRecoveries(url) }),
  });
}

function classifyHttpFailure(error: unknown): {
  status?: number;
  timeout?: boolean;
  fetchFailed?: boolean;
  challenge?: boolean;
} {
  const message = error instanceof Error ? error.message : String(error);
  const status = error instanceof HttpError
    ? error.status
    : (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
      ? error.status
      : undefined);
  const timeout = (error instanceof Error && error.name === 'AbortError') || /tiempo agotado/i.test(message);
  const fetchFailed = /fetch failed/i.test(message);
  const challenge = status === 202 || /sgcaptcha|SiteGround \(captcha\)|HTML de desafío/i.test(message);
  return {
    ...(status !== undefined ? { status } : {}),
    ...(timeout ? { timeout: true } : {}),
    ...(fetchFailed ? { fetchFailed: true } : {}),
    ...(challenge ? { challenge: true } : {}),
  };
}

async function mapConcurrent<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Math.max(1, Math.min(16, Math.floor(concurrency) || 1, items.length));
  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  }));
  return results;
}
