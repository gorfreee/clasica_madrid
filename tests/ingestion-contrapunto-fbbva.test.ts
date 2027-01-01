import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyCatalog } from '../src/lib/domain/catalog.ts';
import { resolveAccess } from '../src/ingestion/classification/access.ts';
import { runIngest } from '../src/ingestion/pipeline.ts';
import { getSourceDefinition } from '../src/ingestion/registry.ts';
import { contrapuntoFbbvaAdapter as adapter } from '../src/ingestion/sources/contrapunto-fbbva.ts';
import { IncompleteListingError, type AdapterContext } from '../src/ingestion/types.ts';
import { makeEvent, makeSeries, makeVenue } from './helpers.ts';

const now = new Date('2026-12-25T12:00:00+01:00');
const window = { from: '2026-12-25', to: '2027-07-31' };
const source = getSourceDefinition(adapter.id);
const home = source.urls[0]!;
const fixture = (name: string) => readFile(path.join(import.meta.dirname, 'fixtures/ingestion/contrapunto-fbbva', name + '.html'), 'utf8');
const ctx: AdapterContext = { source, now, window, get: async () => { throw new Error('sin red'); } };
const venue = makeVenue({
  id: 'ven_fundacion_bbva_palacio_del_marques_de_salamanca', slug: 'fundacion-bbva-palacio-del-marques-de-salamanca',
  name: 'Fundación BBVA — Palacio del Marqués de Salamanca', address: 'Paseo de Recoletos, 10, 28001 Madrid',
});

const series = makeSeries({
  id: 'ser_fundacion_bbva_temporada_2026_2027', slug: 'fundacion-bbva-temporada-musica-2026-2027',
  name: 'Fundación BBVA — Temporada de música 2026-2027', kind: 'season',
});

describe('Contrapunto BBVA', () => {
  it('lee tarjetas de la agenda oficial, no el archivo audiovisual, ni las fechas de expiración', async () => {
    const events = await adapter.extract(await fixture('listing'), home, ctx);
    expect(events).toHaveLength(5);
    expect(events.map(e => e.externalId)).not.toContain('la-boheme-liceu');
    const perfume = events.find(e => e.externalId === 'perfume')!;
    expect(perfume).toMatchObject({
      sourceUrl: home + 'eventos/perfume/', sourceId: source.id,
      observed: { title: 'Perfume', categoryText: 'Concierto', venueText: 'Fundación BBVA, Palacio del Marqués de Salamanca',
        occurrences: [{ date: '2027-05-07', time: '19:00' }] },
    });
    expect(events.find(e => e.externalId === 'sextetos')!.observed.occurrences[0]!.time).toBe('20:00');
  });

  it('hidrata hechos musicales, diferenciando movimientos, premios, intérpretes y datos de la temporada', async () => {
    const events = await adapter.extract(await fixture('listing'), home, ctx);
    const e = events.find(e => e.externalId === 'la-generacion-leonardo-y-oriente')!;
    const p = adapter.hydrate!(e, await fixture(e.externalId!), ctx);
    expect(p.seriesText).toBe(series.name);
    expect(p.performers).toEqual([{ name: 'PluralEnsemble' }, { name: 'Fabián Panisello', roleText: 'director' }]);
    expect(p.composers).toHaveLength(6);
    expect(p.works).toHaveLength(7);
    expect(p.works).toContainEqual({ title: 'Ecstatic Lotus', composerName: 'Ping Jin' });
    expect(resolveAccess(p.accessText).value).toBe('free');
    const viaje = events.find(item => item.externalId === 'viaje-de-invierno')!;
    const schubert = adapter.hydrate!(viaje, await fixture(viaje.externalId!), ctx);
    expect(schubert.works).toEqual([{ title: 'Winterreise, D. 911', composerName: 'Franz Schubert' }]);
    expect(schubert.programText).toContain('Gute Nacht');
    const sextetos = events.find(item => item.externalId === 'sextetos')!;
    expect(adapter.hydrate!(sextetos, await fixture(sextetos.externalId!), ctx).works).toHaveLength(3);
    const jondo = events.find(item => item.externalId === 'jondo')!;
    expect(adapter.hydrate!(jondo, await fixture(jondo.externalId!), ctx).performers).toContainEqual({name:'Bernardo Miranda',roleText:'cantaor'});
    expect(() => adapter.hydrate!(e, '<html></html>', ctx)).toThrow(/identidad/);
    const wrongClock = (await fixture(e.externalId!)).replace('29/01/2027 a las 19 h', '29/01/2027 a las 20 h');
    expect(() => adapter.hydrate!(e, wrongClock, ctx)).toThrow(/calendario/);
  });

  it('limita la gratuidad acreditada a su temporada y procedimiento, sin ocultar un precio explícito', async () => {
    const event = (await adapter.extract(await fixture('listing'), home, ctx)).find(e => e.externalId === 'perfume')!;
    const detail = await fixture('perfume');
    const reservationText = 'Próximamente se abrirá el plazo de reserva de entradas';
    expect(resolveAccess(adapter.hydrate!(event, detail, ctx).accessText).value).toBe('free');
    const nextSeason = adapter.hydrate!(event, detail.replace('TEMPORADA DE MÚSICA 2026-2027', 'Temporada de música 2027–2028'), ctx);
    expect(nextSeason.seriesText).toBe('Fundación BBVA — Temporada de música 2027-2028');
    expect(resolveAccess(nextSeason.accessText).value).toBe('unknown');
    const unrelated = adapter.hydrate!(event, detail.replace('TEMPORADA DE MÚSICA 2026-2027', 'Otro ciclo'), ctx);
    expect(unrelated.seriesText).toBe('Otro ciclo');
    expect(resolveAccess(unrelated.accessText).value).toBe('unknown');
    const ambiguous = adapter.hydrate!(event, detail.replace('procedimiento-reserva-de-entradas-para-temporada-musica/', 'otra-reserva/'), ctx);
    expect(resolveAccess(ambiguous.accessText).value).toBe('unknown');
    const paid = adapter.hydrate!(event, detail.replace(reservationText, 'Reserva de entradas a partir de 15 €'), ctx);
    expect(resolveAccess(paid.accessText).value).toBe('paid');
    const ambiguousFee = adapter.hydrate!(event, detail.replace(reservationText, 'Reserva de entradas con donativo'), ctx);
    expect(resolveAccess(ambiguousFee.accessText).value).toBe('unknown');
  });

  it('conserva observaciones válidas sin declarar cobertura cuando hay tarjetas rotas, y falla ante un vacío ambiguo', async () => {
    const html = await fixture('listing');
    expect(() => adapter.extract(html.replace('href="https://www.contrapunto-fbbva.es/eventos/perfume/"','href="https://evil.example/eventos/perfume/"'), home, ctx)).toThrow(IncompleteListingError);
    expect(() => adapter.extract(html.replace('07/05/2027 a las 19 h','31/02/2027 a las 19 h'), home, ctx)).toThrow(IncompleteListingError);
    expect(() => adapter.extract(html.slice(0, -100), home, ctx)).toThrow();
    expect(() => adapter.extract(html.replace(/<div class="slide"[\s\S]*?<\/section>/, '</section>'), home, ctx)).toThrow(/vacía/);
    expect(() => adapter.extract(html, 'https://evil.example/', ctx)).toThrow();
    const card = /<div class="slide"[^>]*data-date="26-02-2027"[\s\S]*?(?=<div class="slide"|<\/section>)/.exec(html)![0];
    const repeated = html.replace(card, card + card);
    expect(await adapter.extract(repeated, home, ctx)).toHaveLength(5);
    const secondDate = card.replaceAll('26-02-2027', '27-02-2027').replace('26/02/2027', '27/02/2027');
    const multi = await adapter.extract(html.replace(card, card + secondDate), home, ctx);
    expect(multi.find(e => e.externalId === 'viaje-de-invierno')!.observed.occurrences.map(o => o.date))
      .toEqual(['2027-02-26', '2027-02-27']);
  });

  it('reconcilia URLs ya publicadas, suprime desapariciones e hidrata fallos de ficha localmente', async () => {
    const catalog = { ...emptyCatalog(), venues: [venue], series: [series], sources: [source.seedSource], events: [
      makeEvent({ id: 'evt_contrapunto_prev', slug: 'viaje-de-invierno', title: 'Viaje de invierno', venueId: venue.id,
        organizerIds: [], seriesId: null, occurrences: [{ id:'occ_contrapunto_prev',date:'2027-02-26',time:'19:00',status:'scheduled' }],
        citations: [{sourceId:source.catalogSourceId,url:home+'eventos/viaje-de-invierno/',checkedAt:'2026-11-13'}],
        primarySourceId: source.catalogSourceId, lastVerifiedAt:'2026-11-13', performers:[],composers:[],works:[],access:'unknown' }),
    ] };
    const get = async (url: string) => url === home ? fixture('listing') : fixture(new URL(url).pathname.split('/')[2]!);
    const dataDir = await mkdtemp(path.join(os.tmpdir(), 'contrapunto-'));
    const run = await runIngest({ now, window, dryRun:true, catalog, sourceIds:[source.id], dataDir, get });
    expect(run.summary.sourcesFailed).toEqual([]);
    expect(run.summary.detailHydrationSucceeded).toBe(5);
    expect(run.summary.disappearanceSuppressedSources).toContain(source.id);
    expect(run.summary.possiblyMissing).toBe(0);
    expect(run.summary.written).toEqual([]);
    expect(run.apply.report.issues).toEqual([]);
    expect(run.apply.proposed.events.filter(e => e.title === 'Viaje de invierno').map(e => e.id)).toEqual(['evt_contrapunto_prev']);
    expect(run.apply.proposed.events.find(e => e.id === 'evt_contrapunto_prev')).toMatchObject({ seriesId: series.id, access: 'free' });
    expect(run.apply.proposed.events.find(e => e.title === 'Perfume')).toMatchObject({ seriesId: series.id, access: 'free' });
    const repeat = await runIngest({ now, window, dryRun:true, catalog:run.apply.proposed, sourceIds:[source.id], dataDir, get });
    expect(repeat.summary.newEvents).toBe(0);
    expect(repeat.apply.filesToWrite).toEqual([]);
    const failed = await runIngest({ now, window, dryRun:true, catalog, sourceIds:[source.id], dataDir, get:async url => {
      if (url.endsWith('/perfume/')) throw new Error('HTTP 503');
      return get(url);
    } });
    expect(failed.summary.detailHydrationFailed).toBe(1);
    expect(failed.summary.possiblyMissing).toBe(0);
  });
});
