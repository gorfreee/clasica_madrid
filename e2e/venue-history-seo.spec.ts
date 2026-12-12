import { expect, test } from '@playwright/test';
import { buildClock } from './build-clock.ts';
import { defaultDataDir } from '../src/lib/repository/fs.ts';
import { loadCatalogFromDir } from '../src/lib/repository/load.ts';
import { blogContentDir, blogLastmodsFromDirectory } from '../src/lib/blog/files.ts';
import { buildVenuePageModel, VENUE_DESCRIPTION_MAX_LENGTH, VENUE_HISTORY_LIMIT } from '../src/lib/presentation/venue.ts';
import { publicUrl } from '../src/lib/presentation/urls.ts';

async function venuePages() {
  const catalog = await loadCatalogFromDir(defaultDataDir());
  const pages = catalog.venues.map((venue) => buildVenuePageModel(catalog, venue.slug, buildClock)!);
  return { catalog, pages };
}

test('las fichas de lugar y el sitemap comparten indexabilidad; solo el blog tiene lastmod', async ({ request }) => {
  const { catalog, pages } = await venuePages();
  const index = await request.get('/sitemap-index.xml');
  expect(index.ok()).toBe(true);
  const sitemapPaths = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]!).pathname);
  const parts = await Promise.all(sitemapPaths.map(async (path) => {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    return response.text();
  }));
  const entries = new Map([...parts.join('\n').matchAll(/<url>(.*?)<\/url>/gs)].map((match) => [
    match[1]!.match(/<loc>([^<]+)<\/loc>/)?.[1],
    match[1]!.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1],
  ]));
  const venuesIndex = await request.get('/lugares/');
  const indexHtml = await venuesIndex.text();
  for (const model of pages) {
    const venue = catalog.venues.find((venue) => venue.slug === model.slug)!;
    const isChild = Boolean(venue.parentVenueId);
    const indexable = !isChild && (model.upcoming.length > 0 || model.hasHistory);
    const response = await request.get(model.canonicalPath, { maxRedirects: 0 });
    expect(response.status(), model.slug).toBe(200);
    const html = await response.text();
    const url = publicUrl(model.canonicalPath);
    const robots = html.match(/<meta name="robots" content="([^"]+)"/)?.[1];
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    expect(robots, model.slug).toBe(indexable ? undefined : 'noindex, follow');
    expect(canonical, model.slug).toBe(indexable ? url : undefined);
    expect(entries.has(url), model.slug).toBe(indexable);
    expect(entries.get(url), model.slug).toBeUndefined();
    if (isChild) {
      const parent = catalog.venues.find((candidate) => candidate.id === venue.parentVenueId)!;
      expect(html, model.slug).toContain(`href="/lugares/${parent.slug}/"`);
    } else {
      expect(indexHtml, model.slug).toContain(`href="${model.canonicalPath}"`);
    }
    if (model.upcoming.length > 0) {
      expect(html).toContain('Próximos conciertos</h2>');
      expect(html).not.toContain('Conciertos anteriores</h2>');
    } else if (model.hasHistory) {
      expect(html).toContain('Conciertos anteriores</h2>');
      expect(html).not.toContain('No hay conciertos próximos publicados en este espacio');
      expect([...html.matchAll(/data-occurrence-id=/g)]).toHaveLength(model.previous.length);
      expect(model.previous.length).toBeLessThanOrEqual(VENUE_HISTORY_LIMIT);
    } else {
      expect(html).toContain('No hay conciertos próximos publicados en este espacio');
      expect(html).not.toContain('data-occurrence-id=');
    }
  }
  for (const path of ['/', '/lugares/', '/agenda/gratis/', '/agenda/fin-de-semana/']) {
    expect(entries.has(publicUrl(path)), path).toBe(true);
    expect(entries.get(publicUrl(path)), path).toBeUndefined();
  }
  const blogDates = blogLastmodsFromDirectory(blogContentDir());
  expect(blogDates.size).toBeGreaterThan(0);
  for (const [path, date] of blogDates) expect(entries.get(publicUrl(path))?.slice(0, 10), path).toBe(date);
  for (const [url, lastmod] of entries) {
    if (lastmod) expect(new URL(url!).pathname).toMatch(/^\/blog\//);
  }
});

test('el archivo cabe en móvil/escritorio y mantiene navegación evento → lugar', async ({ page }) => {
  const { pages } = await venuePages();
  const archive = pages.find((model) => !model.parentVenue && !model.upcoming.length && model.hasHistory);
  test.skip(!archive, 'El catálogo actual no contiene un lugar con archivo y sin próximos.');
  const model = archive!;
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(model.canonicalPath);
    await expect(page.getByRole('heading', { name: 'Conciertos anteriores', exact: true })).toBeVisible();
    await expect(page.locator('[data-occurrence-id]')).toHaveCount(model.previous.length);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', publicUrl(model.canonicalPath));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
      await page.evaluate(() => document.documentElement.clientWidth),
    );
    expect(await page.locator('[data-occurrence-id] time').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime'))))
      .toEqual(model.previous.map((item) => item.date));
  }
  const item = model.previous[0]!;
  await page.locator('.agenda-item__title a').first().click();
  await expect(page).toHaveURL(item.href);
  await expect(page.getByRole('heading', { name: 'Fechas', exact: true })).toBeVisible();
  await page.locator(`article a[href="${item.venueHref}"]`).first().click();
  await expect(page).toHaveURL(item.venueHref);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
});

test('una ficha de sala enlaza a su lugar principal desde el encabezado', async ({ page }) => {
  const { pages } = await venuePages();
  const room = pages.find((model) => model.parentVenue && (model.upcoming.length > 0 || model.hasHistory));
  test.skip(!room, 'El catálogo actual no contiene una sala con conciertos.');
  const parent = room!.parentVenue!;
  const link = page.locator('article header').getByRole('link', { name: parent.name });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(room!.canonicalPath);
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', parent.href);
  }
  await link.click();
  await expect(page).toHaveURL(parent.href);
  await expect(page.getByRole('heading', { level: 1, name: parent.name, exact: true })).toBeVisible();
});


test('las notas de visita y el recuento de funciones se muestran en móvil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/lugares/auditorio-nacional-de-musica/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditorio Nacional de Música');
  await expect(page.getByText('Metro: Cruz del Rayo (L9) y Prosperidad (L4).', { exact: true })).toBeVisible();
  await expect(page.getByText(/Las salas Sinfónica y de Cámara/u)).toBeVisible();
  const cards = page.locator('.venue-programme [data-occurrence-id]');
  expect(await cards.count()).toBeGreaterThan(0);
  const stats = page.locator('.venue-programme dl');
  await expect(stats).toBeVisible();
  await expect(stats.locator('dd').nth(0)).toHaveText(String(await cards.count()));
  await expect(stats.locator('dd').nth(1)).toHaveText(String(await cards.locator('.agenda-item__free').count()));
  const description = await page.locator('meta[name="description"]').getAttribute('content');
  expect(description!.length).toBeLessThanOrEqual(VENUE_DESCRIPTION_MAX_LENGTH);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
