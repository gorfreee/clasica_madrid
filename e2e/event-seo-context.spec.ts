import { expect, test } from '@playwright/test';
import { isUpcomingOccurrence } from '../src/lib/domain/dates.ts';
import { loadCatalogFromDir } from '../src/lib/repository/load.ts';
import { defaultDataDir } from '../src/lib/repository/fs.ts';
import { listUpcomingOccurrences } from '../src/lib/domain/index.ts';
import { eventComposerNames } from '../src/lib/domain/repertoire.ts';
import { buildEventPageModel } from '../src/lib/presentation/event.ts';
import { EVENT_DESCRIPTION_MAX_LENGTH } from '../src/lib/presentation/event-seo.ts';
import { DOCUMENT_TITLE_TARGET } from '../src/lib/presentation/search-metadata.ts';

const TITLE = 'Ibermúsica. London Philharmonic Orchestra';
const LONDON = [
  { slug: 'ibermusica-london-philharmonic-orchestra', date: '28 oct 2026', composer: 'Jean Sibelius', excluded: 'Piotr Ilich Chaikovski' },
  { slug: 'ibermusica-london-philharmonic-orchestra-2', date: '29 oct 2026', composer: 'Piotr Ilich Chaikovski', excluded: 'Jean Sibelius' },
];

test('London Philharmonic mantiene el H1 y diferencia title y description', async ({ page }) => {
  const descriptions: string[] = [];
  for (const event of LONDON) {
    await page.goto(`/eventos/${event.slug}/`);
    const title = await page.title();
    expect(title).toContain(`· ${event.date} — Clásica Madrid`);
    expect(title.length).toBeLessThanOrEqual(DOCUMENT_TITLE_TARGET);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE);
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description).toContain(event.composer);
    expect(description).not.toContain(event.excluded);
    expect(description).toContain('Sinfónico');
    expect(description!.length).toBeLessThanOrEqual(EVENT_DESCRIPTION_MAX_LENGTH);
    descriptions.push(description!);
    await expect(page).toHaveURL(`/eventos/${event.slug}/`);
    const entities = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
      scripts.flatMap((script) => {
        const data = JSON.parse(script.textContent!);
        return Array.isArray(data) ? data : [data];
      }).filter((item) => item['@type'] === 'MusicEvent'));
    const date = `2026-10-${event.date.slice(0, 2)}`;
    const upcoming = isUpcomingOccurrence(date, '19:30');
    expect(entities).toHaveLength(upcoming ? 1 : 0);
    if (upcoming) {
      expect(entities[0]).toMatchObject({ name: TITLE, startDate: `${date}T19:30:00+01:00` });
      expect(entities[0]).not.toHaveProperty('offers');
    }
  }
  expect(descriptions[0]).not.toBe(descriptions[1]);
});

test('la navegación contextual funciona en fichas futuras y de archivo, también en móvil', async ({ page }) => {
  const catalog = await loadCatalogFromDir(defaultDataDir());
  for (const route of ['/eventos/ibermusica-london-philharmonic-orchestra/', '/eventos/recital-de-piano/']) {
    const current = catalog.events.find((event) => route === `/eventos/${event.slug}/`)!;
    const upcoming = listUpcomingOccurrences(catalog);
    const currentVenue = catalog.venues.find((venue) => venue.id === current.venueId)!;
    const principalId = currentVenue.parentVenueId ?? currentVenue.id;
    const principal = catalog.venues.find((venue) => venue.id === principalId)!;
    const musicalMatches = buildEventPageModel(catalog, current.slug)!.relatedProgramme?.concerts ?? [];
    const seen = new Set([current.id, ...musicalMatches.map((item) => item.eventId)]);
    const expected = upcoming.filter(({ resolved }) => {
      if (resolved.rootVenue.id !== principalId || seen.has(resolved.event.id)) return false;
      seen.add(resolved.event.id);
      return true;
    }).slice(0, 3);
    expect(expected.length).toBeGreaterThan(0);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      const section = page.getByRole('region', { name: `Más conciertos en ${principal.name}` });
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
      const cards = section.locator('[data-occurrence-id]');
      await expect(cards).toHaveCount(expected.length);
      expect(await cards.locator('h3 a').evaluateAll((links) => links.map((link) => link.getAttribute('href'))))
        .toEqual(expected.map(({ resolved }) => `/eventos/${resolved.event.slug}/`));
      expect(await cards.locator('time').evaluateAll((times) => times.map((time) => time.getAttribute('datetime'))))
        .toEqual(expected.map(({ occurrence }) => occurrence.date));
      await expect(section.locator(`a[href="${route}"]`)).toHaveCount(0);
      const widthInfo = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(widthInfo.scroll).toBe(widthInfo.client);
    }
    const link = page.getByRole('region', { name: `Más conciertos en ${principal.name}` }).locator('h3 a').first();
    const target = await link.getAttribute('href');
    await link.click();
    await expect(page).toHaveURL(target!);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(expected[0]!.resolved.event.title);
  }
});

test('omite el bloque del lugar cuando no tiene otros conciertos próximos', async ({ page }) => {
  const catalog = await loadCatalogFromDir(defaultDataDir());
  const candidate = catalog.events.find((event) => {
    const model = buildEventPageModel(catalog, event.slug)!;
    return !model.relatedProgramme && !model.relatedConcerts.length;
  });
  expect(candidate).toBeTruthy();
  await page.goto(`/eventos/${candidate!.slug}/`);
  await expect(page.getByRole('heading', { name: /^Más conciertos en / })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(candidate!.title);
});


test('la ficha enlaza conciertos del mismo compositor en otros lugares sin JavaScript', async ({ baseURL, browser }) => {
  const catalog = await loadCatalogFromDir(defaultDataDir());
  const source = buildEventPageModel(catalog, 'ibermusica-london-philharmonic-orchestra')!;
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(source.canonicalPath);
    const related = page.getByRole('region', { name: /^Más conciertos con música de /u });
    const heading = await related.getByRole('heading', { level: 2 }).innerText();
    const composer = heading.replace('Más conciertos con música de ', '');
    const hrefs = await related.locator('h3 a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).not.toContain(source.canonicalPath);
    const upcoming = listUpcomingOccurrences(catalog);
    const matches = hrefs.map((href) => upcoming.find(({ resolved }) => `/eventos/${resolved.event.slug}/` === href));
    expect(matches.every((item) => item && eventComposerNames(item.resolved.event).includes(composer))).toBe(true);
    expect(matches.some((item) => item?.resolved.rootVenue.id !== source.venueId)).toBe(true);
  } finally {
    await context.close();
  }
});
