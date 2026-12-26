import { describe, expect, it } from 'vitest';
import type { PublishableClassification } from '../src/ingestion/classification/types.ts';
import { normalizeRawEvent } from '../src/ingestion/normalize.ts';
import { reconcileHarvest, type HarvestObservation } from '../src/ingestion/reconcile.ts';
import { getSourceDefinition } from '../src/ingestion/registry.ts';
import { toCandidate } from '../src/ingestion/to-candidate.ts';
import type { RawEvent } from '../src/ingestion/types.ts';
import { makeCatalog, makeOrganizer, makeSeries, makeVenue, TEST_NOW } from './helpers.ts';

const source = getSourceDefinition('teatro-real');
const classification: PublishableClassification = {
  eligibility: { value: 'include', method: 'rule', ruleId: 'test-include', evidence: [] },
  kind: { value: 'established', method: 'knowledge', ruleId: 'test-kind', evidence: [] },
};

const first = makeOrganizer();
const second = makeOrganizer({ id: 'org_fundacion', slug: 'fundacion-prueba', name: 'Fundación Prueba' });
const cycle = makeSeries();
const otherCycle = makeSeries({ id: 'ser_otro', slug: 'otro-ciclo', name: 'Otro ciclo' });

function catalog() {
  return makeCatalog({
    events: [],
    venues: [makeVenue({ id: 'ven_teatro_real', slug: 'teatro-real', name: 'Teatro Real' })],
    organizers: [first, second],
    series: [cycle, otherCycle],
    sources: [source.seedSource],
  });
}

function observation(index: number, credits: { organizerText?: string; seriesText?: string } = {}): HarvestObservation {
  const raw: RawEvent = {
    sourceId: source.id,
    sourceUrl: 'https://www.teatroreal.es/es/espectaculo/prueba',
    externalId: 'prueba',
    observed: {
      title: 'Recital de prueba',
      occurrences: [{ raw: '2026-09-10T19:30:00' }],
      venueText: 'Teatro Real',
      performers: [],
      composers: [],
      works: [],
      ...credits,
    },
  };
  return { index, raw, source, event: normalizeRawEvent(raw)!, classification, aiAttempted: false };
}

describe('observed organizer and series references at publication', () => {
  it('resolves explicit catalog names, official abbreviations and semicolon-delimited credits without creating entities', () => {
    const obs = observation(0, {
      organizerText: 'OCNE; FUNDACION PRUEBA; Fundación sin ficha',
      seriesText: 'CICLO DE CAMARA',
    });
    const candidate = toCandidate(obs.event, source, catalog(), TEST_NOW, new Set(), new Set(), classification).candidate!;
    expect(candidate.event.organizerIds).toEqual([second.id, first.id]);
    expect(candidate.event.seriesId).toBe(cycle.id);
    expect(candidate.organizers).toBeUndefined();
    expect(candidate.series).toBeUndefined();
  });

  it('does not infer unknown, partial or ambiguous organizer/series names from text, venue or source', () => {
    const cat = catalog();
    cat.organizers.push(
      makeOrganizer({ id: 'org_otra', slug: 'otra', name: second.name }),
      makeOrganizer({ id: 'org_teatro_real', slug: 'teatro-real', name: 'Teatro Real' }),
    );
    cat.series.push(makeSeries({ id: 'ser_duplicado', slug: 'duplicado', name: cycle.name }));
    const obs = observation(0, { organizerText: 'Fundación Prueba; Fundación; Organizador desconocido', seriesText: cycle.name });
    const candidate = toCandidate(obs.event, source, cat, TEST_NOW, new Set(), new Set(), classification).candidate!;
    expect(candidate.event.organizerIds).toEqual([]);
    expect(candidate.event.seriesId).toBeNull();
    expect(candidate.organizers).toBeUndefined();
    expect(candidate.series).toBeUndefined();
  });

  it.each([false, true])('preserves explicit credits from grouped observations irrespective of order (reverse=%s)', reverse => {
    const items = [
      observation(0, { organizerText: first.name }),
      observation(1, { organizerText: second.name, seriesText: cycle.name }),
    ];
    const result = reconcileHarvest({ catalog: catalog(), now: TEST_NOW, observations: reverse ? items.reverse() : items });
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]!.event).toMatchObject({
      organizerIds: [second.id, first.id],
      seriesId: cycle.id,
    });
  });

  it('never chooses an arbitrary series from incompatible grouped credits and preserves the concert', () => {
    const result = reconcileHarvest({
      catalog: catalog(), now: TEST_NOW,
      observations: [observation(0, { seriesText: cycle.name }), observation(1, { seriesText: otherCycle.name })],
    });
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]!.event.seriesId).toBeNull();
    expect(result.byIndex.get(0)?.mergeDiagnostics?.some(message => message.startsWith('seriesId:'))).toBe(true);
  });

  it('fills missing published references without overwriting established credits on subsequent observations', () => {
    const cat = catalog();
    const initial = reconcileHarvest({ catalog: cat, now: TEST_NOW, observations: [observation(0)] });
    const published = initial.candidates[0]!.event;
    cat.events = [published];

    const enrichment = reconcileHarvest({
      catalog: cat, now: TEST_NOW,
      observations: [observation(0, { organizerText: first.name, seriesText: cycle.name })],
    });
    expect(enrichment.stats.updatedEvents).toBe(1);
    const enriched = enrichment.candidates[0]!.event;
    expect(enriched).toMatchObject({ id: published.id, slug: published.slug, organizerIds: [first.id], seriesId: cycle.id });
    cat.events = [enriched];

    const conflict = reconcileHarvest({
      catalog: cat, now: TEST_NOW,
      observations: [observation(0, { organizerText: second.name, seriesText: otherCycle.name })],
    });
    expect(conflict.candidates).toHaveLength(0);
    expect(conflict.byIndex.get(0)?.candidate?.event).toMatchObject({ organizerIds: [first.id], seriesId: cycle.id });
    expect(conflict.byIndex.get(0)?.mergeDiagnostics).toEqual(expect.arrayContaining([
      expect.stringMatching(/^organizerIds:/), expect.stringMatching(/^seriesId:/),
    ]));
  });
});
