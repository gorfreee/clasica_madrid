import { describe, expect, it } from 'vitest';
import { resolveEvent } from '../src/lib/domain/resolve.ts';
import { isEventIndexable, isEventSitemapEligible } from '../src/lib/presentation/event-seo.ts';
import { buildEventPageModel, listEventStaticPaths } from '../src/lib/presentation/event.ts';
import type { Event } from '../src/lib/schemas/event.ts';
import { makeCatalog, makeEvent } from './helpers.ts';

const now = new Date('2026-03-30T12:00:00Z');
const emptyMusicalDetails = { works: [], performers: [], composers: [] };

function resolve(overrides: Partial<Event>) {
  const event = makeEvent(overrides);
  return resolveEvent(event, makeCatalog({ events: [event] }));
}

describe('ciclo de indexación de eventos', () => {
  it('mantiene la ficha en el sitemap hasta medianoche en Madrid, incluso pasada la hora de inicio', () => {
    const resolved = resolve({
      occurrences: [{ id: 'occ_today', date: '2026-03-30', time: '19:30', status: 'scheduled' }],
    });
    expect(isEventSitemapEligible(resolved, new Date('2026-03-30T21:59:59Z'))).toBe(true);
    const afterMidnight = new Date('2026-03-30T22:00:00Z');
    expect(isEventSitemapEligible(resolved, afterMidnight)).toBe(false);
    expect(isEventIndexable(resolved, afterMidnight)).toBe(true);
  });

  it('aplica 30 días naturales desde la última función programada y pasa a noindex el día 31', () => {
    const resolved = resolve({
      occurrences: [
        { id: 'occ_last', date: '2026-02-28', time: null, status: 'scheduled' },
        { id: 'occ_first', date: '2026-01-30', time: '20:00', status: 'scheduled' },
        { id: 'occ_cancelled', date: '2026-04-04', time: '20:00', status: 'cancelled' },
      ],
    });
    expect(isEventSitemapEligible(resolved, now)).toBe(false);
    expect(isEventIndexable(resolved, new Date('2026-03-30T21:59:59Z'))).toBe(true);
    expect(isEventIndexable(resolved, new Date('2026-03-30T22:00:00Z'))).toBe(false);
  });

  it('incluye una única función futura aunque el resto del ciclo haya pasado', () => {
    const resolved = resolve({
      occurrences: [
        { id: 'occ_future', date: '2026-04-04', time: null, status: 'scheduled' },
        { id: 'occ_past', date: '2026-01-30', time: '20:00', status: 'scheduled' },
      ],
    });
    expect(isEventSitemapEligible(resolved, now)).toBe(true);
    expect(isEventIndexable(resolved, now)).toBe(true);
  });

  it.each(['cancelled', 'postponed'] as const)('conserva temporalmente el aviso %s fuera del sitemap', (status) => {
    const resolved = resolve({
      status,
      occurrences: [{ id: 'occ_notice', date: '2026-04-01', time: null,
        status: status === 'cancelled' ? 'cancelled' : 'scheduled' }],
    });
    expect(isEventSitemapEligible(resolved, now)).toBe(false);
    expect(isEventIndexable(resolved, now)).toBe(true);
    expect(isEventIndexable(resolved, new Date('2026-05-02T12:00:00Z'))).toBe(false);
  });

  it('publica la ficha sin datos musicales y recupera su indexabilidad cuando se enriquece', () => {
    const event = makeEvent({
      ...emptyMusicalDetails,
      slugAliases: ['alias-historico'],
      occurrences: [{ id: 'occ_future', date: '2026-04-04', time: null, status: 'scheduled' }],
    });
    const catalog = makeCatalog({ events: [event] });
    expect(listEventStaticPaths(catalog)).toEqual([
      { slug: event.slug },
      { slug: 'alias-historico', redirectTo: event.slug },
    ]);
    expect(buildEventPageModel(catalog, event.slug, { now: () => now })?.indexable).toBe(false);
    expect(isEventSitemapEligible(resolveEvent(event, catalog), now)).toBe(false);

    for (const field of ['works', 'performers', 'composers'] as const) {
      const enriched = resolve({ ...event, [field]: makeEvent()[field] });
      expect(isEventIndexable(enriched, now), field).toBe(true);
      expect(isEventSitemapEligible(enriched, now), field).toBe(true);
    }
  });
});
