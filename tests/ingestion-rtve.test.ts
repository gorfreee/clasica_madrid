import { readFile, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { orquestaCoroRtveAdapter as adapter } from '../src/ingestion/sources/orquesta-coro-rtve.ts';
import { enrichNormalizedEvent } from '../src/ingestion/enrich-normalized.ts';
import { normalizeRawEvent } from '../src/ingestion/normalize.ts';
import { mergeObserved } from '../src/ingestion/observed.ts';
import { composerAiHasUsableEvidence } from '../src/ingestion/classification/ai-metadata.ts';
import { canonicalizeComposerList } from '../src/ingestion/composer-name.ts';
import { canonicalizePerformerList } from '../src/ingestion/classification/performer-role.ts';
import { parseRtveDetail, rtveBlocks, rtveConcertUrl } from '../src/ingestion/detail/orquesta-coro-rtve.ts';
import { getSourceDefinition } from '../src/ingestion/registry.ts';
import { hydrateEvents } from '../src/ingestion/hydrate.ts';
import { runIngest } from '../src/ingestion/pipeline.ts';
import { mergeCandidateBatch } from '../src/ingestion/batch.ts';
import { emptyCatalog, type Catalog } from '../src/lib/domain/catalog.ts';
import type { AdapterContext } from '../src/ingestion/types.ts';
import { TEST_NOW, TEST_WINDOW } from './helpers.ts';

const source = getSourceDefinition(adapter.id);
const listingUrl = source.urls[0]!;
const fixture = (name: string) => readFile(path.join(import.meta.dirname, 'fixtures/ingestion/rtve', `${name}.html`), 'utf8');
const ctx: AdapterContext = { source, now: TEST_NOW, window: TEST_WINDOW, get: async () => { throw new Error('sin red'); } };
const symphonicSlug = 'concierto-sinfonico-a-1';

async function sample(slug = symphonicSlug) {
  return (await adapter.extract(await fixture('listing'), listingUrl, ctx)).find((e) => e.sourceUrl.endsWith(`/${slug}/`))!;
}

async function smallListing(slugs = [symphonicSlug]) {
  const cards = rtveBlocks(await fixture('listing'), 'div', 'grid-item').filter((c) => slugs.some((s) => c.includes(`/eventos/${s}/`)));
  return `<div class="filter-cards-container"><div class="grid">${cards.map((c) => `<div class="grid-item">${c}</div>`).join('')}</div></div>`;
}

describe('RTVE / Monumental discovery', () => {
  it('extracts all categories and groups the two performances of a concert under one official URL', async () => {
    const events = await adapter.extract(await fixture('listing'), listingUrl, ctx);
    expect(events).toHaveLength(43);
    expect(new Set(events.map((e) => e.externalId)).size).toBe(43);
    const first = await sample();
    expect(first.listingDateText).toBe('08.10.2026; 09.10.2026');
    expect(first.externalId).toBe('/eventos/concierto-sinfonico-a-1/');
    expect(first.observed).toMatchObject({ title: 'CONCIERTO SINFÓNICO A/1', categoryText: 'Monumental Sinfónico', occurrences: [], composers: [], works: [], performers: [] });
    expect(first.observed.venueText).toBeUndefined();
    expect(first.observed.accessText).toBeUndefined();
    expect(events.some((e) => e.observed.title === 'SIEMPRE ABBA')).toBe(true);
    expect(source.skipDefaultSync).toBeFalsy();
    expect(source.useFetchRelay).toBeFalsy();
  });

  it('rejects changed, truncated, partial, empty or paginated catalogues instead of claiming success', async () => {
    const html = await smallListing();
    for (const broken of [
      '<html>Access denied</html>', html.slice(0, -6),
      html.replace('grid-item', 'changed-card'), html.replace('<h4>', '<h5>'),
      html.replace('08.10.2026', '31.02.2026'), html.replace('09.10.2026', ''),
      html.replace('info_boton', 'changed-link'),
      html.replaceAll('www.teatromonumental.es/eventos/', 'example.org/eventos/'),
      html.replace('class="grid">', 'class="grid"><a rel="next" href="?page=2">Next</a>'),
      '<div class="filter-cards-container"><div class="grid"></div><div class="no-events">No hay eventos</div></div>',
    ]) expect(() => adapter.extract(broken, listingUrl, ctx)).toThrow(/orquesta-coro-rtve/);
  });

  it('ignores unrelated navigation and scripts but detects a skipped card with concert links', async () => {
    const html = await smallListing();
    expect(await adapter.extract(html + '<footer><a href="/eventos/archive/">Old</a></footer><script>"/eventos/fake/"</script>', listingUrl, ctx)).toHaveLength(1);
    expect(() => adapter.extract(html.replace('class="grid">', 'class="grid"><a href="/eventos/missed/">Missed</a>'), listingUrl, ctx)).toThrow(/cobertura/);
    const card = rtveBlocks(html, 'div', 'grid-item')[0]!;
    expect(() => adapter.extract(html.replace('class="grid">', `class="grid"><div class="grid-item">${card}</div>`), listingUrl, ctx)).toThrow(/duplicada/);
    expect(rtveConcertUrl('https://www.teatromonumental.es@evil.example/eventos/test/', listingUrl)).toBeUndefined();
    expect(rtveConcertUrl('/eventos/test/?utm_source=x#buy', listingUrl)).toBe(`${listingUrl}eventos/test/`);
  });
});

describe('RTVE / Monumental ficha', () => {
  it('conserva la prosa editorial fuera del programa y separa una lista explícita de violistas', async () => {
    const base = await fixture('detail-symphonic');
    const prose = 'Una propuesta entre bolero, tango, chanson, zarzuela, ópera y música de cine. «La música puede dar nombre a lo innombrable», Leonard Bernstein.';
    const html = base.replace(/<div>Johannes Brahms \(1833-1897\)<\/div>[\s\S]*?<div style="padding-left: 40px;"><strong>Carol García<\/strong>, mezzosoprano<\/div>/, `<p>${prose}</p><p>María Cámara, Álvaro Gallego, Alicia García-Arroba, Vicent Nogués, Paula Romero y Blanca Sellers (Grupo de violas de Orquesta y Coro de RTVE).</p>`);
    const patch = parseRtveDetail(await sample(), html);
    expect(patch.description).toContain('Leonard Bernstein');
    expect(patch.programText).toBeUndefined();
    expect(patch.performers?.map((item) => item.name)).toEqual(expect.arrayContaining([
      'María Cámara', 'Álvaro Gallego', 'Alicia García-Arroba', 'Vicent Nogués', 'Paula Romero', 'Blanca Sellers',
    ]));
  });
  it('reads complete local schedules and price facts, leaving musical interpretation to the pipeline', async () => {
    const patch = parseRtveDetail(await sample(), await fixture('detail-symphonic'));
    expect(patch.occurrences).toEqual([
      { raw: '08.10.2026 19:30', date: '2026-10-08', time: '19:30' },
      { raw: '09.10.2026 19:30', date: '2026-10-09', time: '19:30' },
    ]);
    expect(patch.venueText).toBe('Teatro Monumental');
    expect(patch.accessText).toBe('Precio desde: 20€');
    expect(patch.programText).toContain('Johannes Brahms (1833-1897) Im Herbst');
    expect(patch.programText).toContain('Carol García');
    expect(patch.performers).toEqual([
      { name: 'ORQUESTA Y CORO RTVE' },
      { name: 'Alexandre Bloch', roleText: 'director' },
      { name: 'Elena Sancho-Pèreg', roleText: 'soprano' },
      { name: 'Carol García', roleText: 'mezzosoprano' },
    ]);
    expect(patch.performers?.some((item) => /brahms|mahler/i.test(item.name))).toBe(false);
    expect(patch).not.toHaveProperty('composers');
    expect(patch).not.toHaveProperty('eligibility');
    expect(patch).not.toHaveProperty('eventStatus');
  });

  it('reads the Radio Clásica chamber heading and complete works without mistaking movements or biographies for composers', async () => {
    const event = await sample();
    event.observed.categoryText = 'Conciertos de Radio Clásica';
    const base = await fixture('detail-symphonic');
    const content = rtveBlocks(base, 'section', 'box-content')[0]!;
    const patch = parseRtveDetail(event, base.replace(content, `
      <p>Quinteto Price-Beach<br />EXILIOS INTERNOS FEMENINOS EN AMÉRICA</p>
      <p>Florence Beatrice Price (1887 -1953)<br />Quinteto con piano en La menor</p>
      <p>Allegro non troppo<br />Andante con moto<br />Juba. Allegro<br />Allegro – Coda</p>
      <p>Amy Beach (1867-1944)<br />Quinteto con piano Fa # menor Op.67</p>
      <p>Adagio Allegro moderato<br />Adagio espressivo</p>
      <p>Entre el Siglo XIX y XX las concepciones sobre los roles de género en Europa y en América no contemplaban la música como una profesión adecuada para las mujeres, sino, en palabras de Fanny Mendelssohn, como un ornamento.</p>
      <p>Fanny Mendelssohn (1805-1847)<br />Una obra citada sólo en la biografía</p>
      <p><strong>Marta Hernando</strong>, violín</p>`));
    expect(patch.programText?.split('\n')).toEqual([
      'EXILIOS INTERNOS FEMENINOS EN AMÉRICA',
      'Florence Beatrice Price (1887 -1953)', 'Quinteto con piano en La menor',
      'Amy Beach (1867-1944)', 'Quinteto con piano Fa # menor Op.67',
    ]);
    expect(patch.works).toEqual([
      { title: 'Quinteto con piano en La menor', composerName: 'Florence Beatrice Price' },
      { title: 'Quinteto con piano Fa # menor Op.67', composerName: 'Amy Beach' },
    ]);
    expect(patch.description).toContain('Allegro');
    expect(patch.description).toContain('Fanny Mendelssohn');
    const normalized = enrichNormalizedEvent(normalizeRawEvent({ ...event, observed: {
      ...mergeObserved(event.observed, patch), occurrences: patch.occurrences!,
    } })!);
    expect(normalized.composers).toEqual([{ name: 'Florence Beatrice Price' }, { name: 'Amy Beach' }]);
    expect(composerAiHasUsableEvidence(normalized)).toBe(false);
    expect(normalized.title).toBe(event.observed.title);
  });

  it('keeps distinct songs under an explicit chamber composer, omits standalone movements and never infers an anonymous or group author', async () => {
    const event = await sample();
    event.observed.categoryText = 'Conciertos de Radio Clásica';
    const base = await fixture('detail-symphonic');
    const content = rtveBlocks(base, 'section', 'box-content')[0]!;
    const patch = parseRtveDetail(event, base.replace(content, `
      <p><strong>Aequus ensemble</strong><br />SICUT DOLOR MEUS</p>
      <p><em>Monteverdi (1567-1643)</em></p>
      <p style="padding-left: 40px;">Adoramus Te Christe.<br />Lamento della Ninfa</p>
      <p><em>Dietrich Buxtehude (1637-1707)</em><br />Membra Jesu Nostri (selección)</p>
      <p>Ad pedes</p><p style="padding-left: 40px;">Sonata<br />Ecce super montes</p>
      <p>Canto anónimo<br />Ubi caritas<br /><em>Giovanni P. da Palestrina (1525-1594)</em><br />Stabat Mater / Encuentro con María</p>
      <p><em>Kim André Arnesen (1980)</em><br />Even when he is silent</p>
      <p><em>Coldplay (2008)</em><br />Viva la vida</p>`));
    expect(patch.works).toEqual([
      { title: 'Adoramus Te Christe.', composerName: 'Monteverdi' },
      { title: 'Lamento della Ninfa', composerName: 'Monteverdi' },
      { title: 'Membra Jesu Nostri (selección)', composerName: 'Dietrich Buxtehude' },
      { title: 'Ubi caritas' },
      { title: 'Stabat Mater / Encuentro con María', composerName: 'Giovanni P. da Palestrina' },
      { title: 'Even when he is silent', composerName: 'Kim André Arnesen' },
      { title: 'Viva la vida' },
    ]);
    const normalized = enrichNormalizedEvent(normalizeRawEvent({ ...event, observed: {
      ...mergeObserved(event.observed, patch), occurrences: patch.occurrences!,
    } })!);
    expect(canonicalizeComposerList(normalized.composers).map((composer) => composer.name)).toEqual([
      'Claudio Monteverdi', 'Dietrich Buxtehude', 'Giovanni Pierluigi da Palestrina', 'Kim André Arnesen',
    ]);
    expect(composerAiHasUsableEvidence(normalized)).toBe(false);
  });

  it('preserves differing times on the same day and does not expand a date range', async () => {
    const html = (await fixture('detail-symphonic')).replace('09.10.2026', '08.10.2026').replace('Hora:</strong> 19:30', 'Hora:</strong> 12:00');
    const patch = parseRtveDetail(await sample(), html);
    expect(patch.occurrences?.map((o) => [o.date, o.time])).toEqual([['2026-10-08', '12:00'], ['2026-10-08', '19:30']]);
  });

  it.each(['siempre-abba', 'traffic-strings', 'jovenes-musicos-i', 'gala-de-opera-zarzuela', 'concierto-sinfonico-b-2', 'fuego-y-duende'])('hydrates the representative %s template', async (slug) => {
    const patch = parseRtveDetail(await sample(slug), await fixture(`detail-${slug}`));
    expect(patch.occurrences).toHaveLength(1);
    expect(patch.occurrences![0]?.time).toMatch(/^\d{2}:\d{2}$/);
    if (slug === 'traffic-strings' || slug === 'siempre-abba') expect(patch.programText).toBeUndefined();
    else expect(patch.programText).toBeTruthy();
    expect(patch.programText ?? '').not.toContain('Comprar entradas');
    const canonical = canonicalizePerformerList(patch.performers ?? []);
    expect(canonical.map((item) => `${item.name}|${item.role ?? ''}`)).toEqual([
      ...new Set(canonical.map((item) => `${item.name}|${item.role ?? ''}`)),
    ]);
  });

  it('extracts explicit Monumental credits for Fuego y Duende without mining programme titles', async () => {
    const patch = parseRtveDetail(await sample('fuego-y-duende'), await fixture('detail-fuego-y-duende'));
    expect(patch.performers).toEqual([
      { name: 'Orquesta Sinfónica y Coro RTVE' },
      { name: 'Marc Korovitch', roleText: 'director' },
      { name: 'Juan Manuel Cañizares', roleText: 'guitarra' },
      { name: 'Antonio Najarro', roleText: 'bailarín' },
      { name: 'Bailarines de la compañía de Antonio Najarro' },
    ]);
    expect(patch.performers?.some((item) => /rimski|verdi|albéniz|falla|soutullo|vives|bizet/i.test(item.name))).toBe(
      false,
    );
    expect(patch.programText).toContain('PROGRAMA');
    expect(patch).not.toHaveProperty('composers');
  });

  it('keeps two observed voice credits for the same singer in Concierto Sinfónico B/2', async () => {
    const patch = parseRtveDetail(await sample('concierto-sinfonico-b-2'), await fixture('detail-concierto-sinfonico-b-2'));
    expect(patch.performers).toEqual([
      { name: 'ORQUESTA Y CORO RTVE' },
      { name: 'Thomas Herzog', roleText: 'director' },
      { name: 'Damián del Castillo', roleText: 'barítono' },
      { name: 'Esmeralda Espinosa', roleText: 'mezzosoprano' },
      { name: 'Ekaterina Antipova', roleText: 'alto' },
      { name: 'Damián del Castillo', roleText: 'bajo' },
    ]);
  });

  it('extracts the Gala de Ópera & Zarzuela orchestra, conductor and labelled singers', async () => {
    const patch = parseRtveDetail(await sample('gala-de-opera-zarzuela'), await fixture('detail-gala-de-opera-zarzuela'));
    expect(patch.performers).toEqual(
      expect.arrayContaining([
        { name: 'Orquesta y Coro RTVE' },
        { name: 'Miquel Ortega', roleText: 'director' },
        { name: 'Ana Lucrecia García', roleText: 'soprano' },
        { name: 'Aquiles Machado', roleText: 'tenor' },
        { name: 'José Bros', roleText: 'tenor' },
        { name: 'Borja Quiza', roleText: 'barítono' },
        { name: 'Mónica Redondo', roleText: 'mezzo' },
      ]),
    );
    expect(patch.performers?.some((item) => /todos los cantantes/i.test(item.name))).toBe(false);
    expect(patch.performers?.some((item) => /giordano|puccini|verdi|donizetti/i.test(item.name))).toBe(false);
    expect(new Set(patch.performers?.map((item) => `${item.name}|${item.roleText ?? ''}`)).size).toBe(
      patch.performers?.length,
    );
  });

  it('does not treat unlabelled programme names or song titles as performers', async () => {
    const abba = parseRtveDetail(await sample('siempre-abba'), await fixture('detail-siempre-abba'));
    expect(abba.performers).toEqual([
      { name: 'ORQUESTA Y CORO RTVE' },
      { name: 'Raúl Benavent', roleText: 'director' },
    ]);
    expect(abba.performers?.some((item) => /nogales|mallagarai|ambrosini|santos|chiquitita/i.test(item.name))).toBe(
      false,
    );
    const empty = parseRtveDetail(await sample('traffic-strings'), await fixture('detail-traffic-strings'));
    expect(empty.performers).toEqual([]);
  });

  it('prefers the full text over a read-more preview and excludes footer hours', async () => {
    const html = await fixture('detail-symphonic');
    const content = rtveBlocks(html, 'section', 'box-content')[0]!;
    const wrapped = html.replace(content, `<div class="content-short">Truncated preview...</div><div class="content-full">${content}<a class="read-less">Leer menos</a></div>`);
    const patch = parseRtveDetail(await sample(), wrapped + '<footer>Hora: 17:30 Precio: 999€ Johann Sebastian Bach</footer>');
    expect(patch.programText).not.toMatch(/preview|Leer menos|17:30|999|Johann Sebastian/);
    expect(patch.programText).toContain('Gustav Mahler');
  });

  it('keeps the explicit JOAV sessions and does not fill the blank pack hour', async () => {
    const listing = await fixture('listing-joav-pack');
    const events = await adapter.extract(listing, listingUrl, ctx);
    expect(events.map((event) => [event.externalId, event.listingDateText, event.observed.title])).toEqual([
      ['/eventos/i-camaraton-sinfonico-de-la-joav/', '22.11.2026; 22.11.2026', 'I CAMARATÓN SINFÓNICO DE LA JOAV'],
      ['/eventos/la-7-a-de-beethoven-necko-vidal/', '22.11.2026; 22.11.2026', 'LA 7.ª DE BEETHOVEN & NECKO VIDAL'],
    ]);
    const camaraton = parseRtveDetail(events[0]!, await fixture('detail-i-camaraton-sinfonico-de-la-joav'));
    expect(camaraton.occurrences).toEqual([{ raw: '22.11.2026 11:30', date: '2026-11-22', time: '11:30' }]);
    expect(camaraton.accessText).toBe('Precio desde: 12€; Precio desde: 27€');
    const beethoven = parseRtveDetail(events[1]!, await fixture('detail-la-7-a-de-beethoven-necko-vidal'));
    expect(beethoven.occurrences).toEqual([{ raw: '22.11.2026 19:00', date: '2026-11-22', time: '19:00' }]);
    expect(beethoven.accessText).toBe('Precio desde: 22€; Precio desde: 27€');
    expect(beethoven.description).toContain('11:30');
    expect(beethoven.occurrences?.some((item) => item.time === '11:30')).toBe(false);
  });

  it('accepts a blank hour only when the same ticketed performance is already explicit', async () => {
    const base = await fixture('detail-symphonic');
    const ticket = (id: string) => `href="https://teatromonumental.entradas.com/webshop/webticket/shop?event=${id}"`;
    const withIds = (ids: string[]) => {
      let index = 0;
      return base.replace(/href="#"/g, () => ticket(ids[index++] ?? ids.at(-1)!));
    };
    const secondBlock = (date: string, time: string, price: string) =>
      `<p><strong>Fecha:</strong> ${date}</p>\n                        <p><strong>Hora:</strong> ${time}</p>\n                        <p><strong>Precio desde:</strong> ${price}</p>`;
    const rewriteSecond = (html: string, date: string, time: string, price: string) => html.replace(
      secondBlock('09.10.2026', '19:30', '20€'),
      secondBlock(date, time, price),
    );
    const event = await sample();
    const duplicate = rewriteSecond(withIds(['444', '444']), '08.10.2026', '', '35€');
    const patch = parseRtveDetail(event, duplicate);
    expect(patch.occurrences).toEqual([{ raw: '08.10.2026 19:30', date: '2026-10-08', time: '19:30' }]);
    expect(patch.accessText).toBe('Precio desde: 20€; Precio desde: 35€');

    const packOnly = rewriteSecond(withIds(['444', '-9']), '08.10.2026', '', '35€');
    expect(parseRtveDetail(event, packOnly).occurrences).toEqual([
      { raw: '08.10.2026 19:30', date: '2026-10-08', time: '19:30' },
    ]);

    const sameDateWithoutTicket = rewriteSecond(base, '08.10.2026', '', '35€');
    const otherDay = rewriteSecond(withIds(['444', '444']), '10.10.2026', '', '35€');
    const otherDayPack = rewriteSecond(withIds(['444', '-9']), '10.10.2026', '', '35€');
    const noClock = withIds(['444', '444']).replaceAll('Hora:</strong> 19:30', 'Hora:</strong> ');
    const otherProduct = rewriteSecond(withIds(['444', '445']), '08.10.2026', '', '35€');
    const unnamedProduct = rewriteSecond(withIds(['444', 'pack']), '08.10.2026', '', '35€');
    const twoClocks = rewriteSecond(withIds(['444', '445']), '08.10.2026', '12:00', '20€').replace(
      '<section class="box-content">',
      `<section class="box-info mb30"><p><strong>Fecha:</strong> 08.10.2026</p><p><strong>Hora:</strong> </p><p><strong>Precio desde:</strong> 35€</p></section><div class="box-cta mb30"><a ${ticket('-9')} class="btn btn-monumental comprar_boton">Comprar entradas</a></div><section class="box-content">`,
    );
    for (const broken of [
      sameDateWithoutTicket, otherDay, otherDayPack, noClock, otherProduct, unnamedProduct, twoClocks,
      withIds(['444', '445']).replace('19:30', '29:30'),
    ]) expect(() => parseRtveDetail(event, broken)).toThrow(/orquesta-coro-rtve: hora de función no reconocible/);
  });

  it('fails locally on wrong identity or any malformed performance; retains no publishable listing schedule', async () => {
    const event = await sample();
    const html = await fixture('detail-symphonic');
    for (const broken of [
      html.replace('rel="canonical"', 'rel="alternate"'),
      html.replace('/eventos/concierto-sinfonico-a-1/', '/eventos/wrong/'),
      html.replace('CONCIERTO SINFÓNICO A/1</h1>', 'OTHER</h1>'),
      html.replaceAll('box-info', 'changed'), html.replace('09.10.2026', '31.02.2026'),
      html.replace('box-info', 'changed'),
      html.replace('19:30', '29:30'), html.replace('08.10.2026', '08–09.10.2026'),
      html.replace('Hora:</strong> 19:30', 'Hora:</strong>'),
    ]) expect(() => parseRtveDetail(event, broken)).toThrow(/orquesta-coro-rtve/);
    const [failed] = await hydrateEvents([event], adapter, { ...ctx, get: async () => '<html>Unavailable</html>' });
    expect(failed?.hydration?.status).toBe('failed');
    expect(failed?.observed.occurrences).toEqual([]);
  });
});

describe('RTVE pipeline safety', () => {
  async function run(catalog: Catalog = emptyCatalog(), fail = false, window = TEST_WINDOW, slug = symphonicSlug) {
    const listing = await smallListing([slug]);
    return runIngest({
      now: TEST_NOW, dryRun: true, catalog, window, sourceIds: [source.id],
      dataDir: await mkdtemp(path.join(os.tmpdir(), 'rtve-test-')),
      get: async (url) => {
        if (url === listingUrl) return listing;
        if (fail) throw new Error('HTTP 503');
        return fixture(slug === symphonicSlug ? 'detail-symphonic' : `detail-${slug}`);
      },
    });
  }

  it('publishes Concierto Sinfónico B/2 with one canonical credit for the doubled singer', async () => {
    const first = await run(emptyCatalog(), false, TEST_WINDOW, 'concierto-sinfonico-b-2');
    expect(first.summary.candidates).toBe(1);
    const catalog = mergeCandidateBatch(emptyCatalog(), first.candidates).catalog;
    const event = catalog.events[0]!;
    expect(event.title).toBe('Concierto Sinfónico B/2');
    expect(event.performers).toEqual([
      { name: 'Orquesta y Coro RTVE' },
      { name: 'Thomas Herzog', role: 'conductor' },
      { name: 'Damián del Castillo' },
      { name: 'Esmeralda Espinosa' },
      { name: 'Ekaterina Antipova' },
    ]);
    expect(event.performers.map((item) => item.name)).toEqual([
      ...new Set(event.performers.map((item) => item.name)),
    ]);
  });

  it('publishes the explicit sessions when a blank pack row shares one date, then remains idempotent', async () => {
    const listing = await smallListing();
    const detail = (await fixture('detail-symphonic'))
      .replace('href="#"', 'href="https://teatromonumental.entradas.com/webshop/webticket/shop?event=444"')
      .replace(
        '<section class="box-content">',
        '<section class="box-info mb30"><p><strong>Fecha:</strong> 08.10.2026</p><p><strong>Hora:</strong> </p><p><strong>Precio desde:</strong> 35€</p></section><div class="box-cta mb30"><a href="https://teatromonumental.entradas.com/webshop/webticket/shop?event=-9" class="btn btn-monumental comprar_boton">Comprar entradas</a></div><section class="box-content">',
      );
    const run = async (catalog: Catalog = emptyCatalog()) => runIngest({
      now: TEST_NOW, dryRun: true, catalog, window: TEST_WINDOW, sourceIds: [source.id],
      dataDir: await mkdtemp(path.join(os.tmpdir(), 'rtve-test-')),
      get: async (url) => url === listingUrl ? listing : detail,
    });
    const first = await run();
    expect(first.summary.sourcesFailed).toEqual([]);
    expect(first.summary.candidates).toBe(1);
    const catalog = mergeCandidateBatch(emptyCatalog(), first.candidates).catalog;
    expect(catalog.events[0]?.occurrences.map((item) => [item.date, item.time])).toEqual([
      ['2026-10-08', '19:30'],
      ['2026-10-09', '19:30'],
    ]);
    expect(catalog.events[0]?.access).toBe('paid');
    const second = await run(catalog);
    expect(second.summary).toMatchObject({ newEvents: 0, updatedEvents: 0, unchangedEvents: 1, possiblyMissing: 0, batchDuplicates: 0, written: [] });
  });

  it('publishes a classical concert with both dates, seeds provenance and venue, then remains idempotent', async () => {
    const first = await run();
    expect(first.summary.sourcesFailed).toEqual([]);
    expect(first.summary.candidates).toBe(1);
    expect(first.summary.eligibility.include).toBe(1);
    expect(first.apply.report.ok).toBe(true);
    const catalog = mergeCandidateBatch(emptyCatalog(), first.candidates).catalog;
    expect(catalog.events[0]).toMatchObject({
      venueId: 'ven_teatro_monumental',
      access: 'paid',
      title: 'Concierto Sinfónico A/1',
    });
    expect(catalog.events[0]?.occurrences).toHaveLength(2);
    expect(catalog.events[0]?.citations[0]?.sourceId).toBe(source.catalogSourceId);
    const second = await run(catalog);
    expect(second.summary).toMatchObject({ newEvents: 0, updatedEvents: 0, unchangedEvents: 1, possiblyMissing: 0, batchDuplicates: 0, written: [] });
  });

  it('leaves ABBA exclusion to common classification and never publishes outside the requested window', async () => {
    const abba = await run(emptyCatalog(), false, TEST_WINDOW, 'siempre-abba');
    expect(abba.summary.rawEvents).toBe(1);
    expect(abba.summary.detailHydrationSucceeded).toBe(1);
    expect(abba.summary.eligibility.exclude).toBe(1);
    expect(abba.summary.candidates).toBe(0);
    expect((await run(emptyCatalog(), false, { from: '2026-11-01', to: '2026-11-30' })).summary.candidates).toBe(0);
  });

  it('suppresses disappearances and calendar updates when required fichas fail', async () => {
    const first = await run();
    const catalog = mergeCandidateBatch(emptyCatalog(), first.candidates).catalog;
    const failed = await run(catalog, true);
    expect(failed.summary.sourcesFailed).toContainEqual(expect.objectContaining({ sourceId: source.id, stage: 'hydration' }));
    expect(failed.summary.disappearanceSuppressedSources).toEqual([source.id]);
    expect(failed.summary).toMatchObject({ candidates: 0, updatedEvents: 0, possiblyMissing: 0, autoMergeEligible: false, written: [] });
  });

  it('adds provenance to a concert already published by another source without duplicating its identity', async () => {
    const first = await run();
    const catalog = mergeCandidateBatch(emptyCatalog(), first.candidates).catalog;
    const other = getSourceDefinition('madrid-datos');
    const published = catalog.events[0]!;
    published.primarySourceId = other.catalogSourceId;
    published.citations = [{ sourceId: other.catalogSourceId, url: 'https://www.madrid.es/evento-monumental', checkedAt: '2026-09-01' }];
    catalog.sources = [other.seedSource];
    const next = await run(catalog);
    expect(next.apply.report.ok).toBe(true);
    expect(next.summary).toMatchObject({ newEvents: 0, updatedEvents: 1, ambiguous: 0, batchDuplicates: 0 });
    expect(next.candidates[0]?.event).toMatchObject({ id: published.id, slug: published.slug });
    expect(next.candidates[0]?.event.citations.map((c) => c.sourceId)).toEqual([other.catalogSourceId, source.catalogSourceId]);
  });
});
