import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { buildClock } from './build-clock.ts';
import { madridToday } from '../src/lib/domain/dates.ts';
import { listCanonicalEvents, listUpcomingOccurrences } from '../src/lib/domain/queries.ts';
import { isEventIndexable, isEventSitemapEligible } from '../src/lib/presentation/event-seo.ts';
import { defaultDataDir } from '../src/lib/repository/fs.ts';
import { loadCatalogFromDir } from '../src/lib/repository/load.ts';
import { eventPath, publicUrl } from '../src/lib/presentation/urls.ts';

async function sitemapXml(request: { get: (url: string) => Promise<{ ok: () => boolean; text: () => Promise<string> }> }) {
  const index = await request.get('/sitemap-index.xml');
  expect(index.ok()).toBe(true);
  const indexXml = await index.text();
  const locs = [...indexXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]!).pathname);
  expect(locs.length).toBeGreaterThan(0);
  const parts = await Promise.all(
    locs.map(async (path) => {
      const sitemap = await request.get(path);
      expect(sitemap.ok()).toBe(true);
      return sitemap.text();
    }),
  );
  return parts.join('\n');
}

test.describe('SEO de eventos', () => {
  test('el sitemap incluye solo eventos vigentes con datos musicales y omite redirects históricos', async ({ request }) => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const now = buildClock.now();
    const xml = await sitemapXml(request);
    const entries = new Map([...xml.matchAll(/<url>(.*?)<\/url>/gs)].map((match) => [
      match[1]!.match(/<loc>([^<]+)<\/loc>/)?.[1],
      match[1]!.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1],
    ]));
    const index = await request.get('/sitemap-index.xml');
    const indexXml = await index.text();
    for (const resolved of listCanonicalEvents(catalog)) {
      const { event } = resolved;
      const canonical = publicUrl(eventPath(event.slug));
      expect(entries.has(canonical), event.slug).toBe(isEventSitemapEligible(resolved, now));
      // Inspect every static canonical page, including archive and sparse records.
      const html = readFileSync(`dist${eventPath(event.slug)}index.html`, 'utf8');
      const indexable = isEventIndexable(resolved, now);
      expect(html.match(/<meta name="robots" content="([^"]+)"/)?.[1], event.slug)
        .toBe(indexable ? undefined : 'noindex, follow');
      expect(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], event.slug)
        .toBe(indexable ? canonical : undefined);
      expect(entries.get(canonical), event.slug).toBeUndefined();
      for (const alias of event.slugAliases ?? []) {
        const url = publicUrl(eventPath(alias));
        expect(entries.has(url), alias).toBe(false);
        expect(indexXml).not.toContain(url);
      }
    }
  });

  test('las fichas vigentes, recientes, archivadas y vacías siguen sirviendo HTTP 200', async ({ request }) => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const events = listCanonicalEvents(catalog);
    const now = buildClock.now();
    const today = madridToday(now);
    const current = events.find((event) => isEventSitemapEligible(event, now));
    const recent = events.find((event) => isEventIndexable(event, now) && !isEventSitemapEligible(event, now));
    const archived = events.find((resolved) => !isEventIndexable(resolved, now)
      && resolved.event.works.length > 0);
    const sparse = events.find(({ event }) =>
      event.works.length === 0 && event.performers.length === 0 && event.composers.length === 0
      && event.occurrences.some(({ date }) => date >= today));
    for (const [resolved, indexable] of [[current, true], [recent, true], [archived, false], [sparse, false]] as const) {
      if (!resolved) continue; // Each category depends on the catalogue date.
      const path = eventPath(resolved.event.slug);
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
      const html = await response.text();
      expect(html).toMatch(/<h1(?:\s[^>]*)?>/);
      expect(html.match(/<meta name="robots" content="([^"]+)"/)?.[1], path)
        .toBe(indexable ? undefined : 'noindex, follow');
      expect(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], path)
        .toBe(indexable ? publicUrl(path) : undefined);
    }
  });

  test('el build publica los aliases como reglas 301 hacia fichas canónicas públicas', async ({ page }) => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const now = buildClock.now();
    const aliasedEvents = listCanonicalEvents(catalog).filter(({ event }) => event.slugAliases?.length);
    expect(aliasedEvents.length).toBeGreaterThan(0);
    // Astro preview serves the assets but does not apply Cloudflare Pages rules.
    const rules = readFileSync('dist/_redirects', 'utf8').trim().split('\n');
    const expectedRules: string[] = [];
    for (const resolved of aliasedEvents) {
      const { event } = resolved;
      const canonical = eventPath(event.slug);
      for (const alias of event.slugAliases ?? []) {
        const path = eventPath(alias);
        expectedRules.push(`${path.slice(0, -1)} ${canonical} 301`, `${path} ${canonical} 301`);
        expect(existsSync(`dist${path}index.html`), path).toBe(false);
      }
      expect((await page.goto(canonical))?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(event.title);
      const indexable = isEventIndexable(resolved, now);
      const canonicalLink = page.locator('link[rel="canonical"]');
      const robots = page.locator('meta[name="robots"]');
      if (indexable) {
        await expect(canonicalLink).toHaveAttribute('href', publicUrl(canonical));
        await expect(robots).toHaveCount(0);
      } else {
        await expect(canonicalLink).toHaveCount(0);
        await expect(robots).toHaveAttribute('content', 'noindex, follow');
      }
    }
    expect(rules.sort()).toEqual(expectedRules.sort());
  });

  for (const access of ['free', 'paid', 'unknown'] as const) {
    test(`una ficha vigente ${access} conserva MusicEvent y acceso sin Offer`, async ({ page }) => {
      const catalog = await loadCatalogFromDir(defaultDataDir());
      const upcoming = listUpcomingOccurrences(catalog, buildClock).find(({ resolved }) => resolved.event.access === access);
      test.skip(!upcoming, 'El catálogo no tiene funciones próximas con este tipo de acceso');
      const path = eventPath(upcoming!.resolved.event.slug);
      await page.goto(path);
      const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
      const items = jsonLd.flatMap((text) => JSON.parse(text)) as Record<string, unknown>[];
      const musicEvents = items.filter((item) => item['@type'] === 'MusicEvent');
      expect(musicEvents.map((item) => item['@id'])).toContain(`${publicUrl(path)}#${upcoming!.occurrence.id}`);
      for (const item of musicEvents) {
        expect(item.url).toBe(publicUrl(path));
        expect(item).not.toHaveProperty('offers');
        if (access === 'unknown') {
          expect(item).not.toHaveProperty('isAccessibleForFree');
        } else {
          expect(item.isAccessibleForFree).toBe(access === 'free');
        }
      }
    });
  }
});

test.describe('landings SEO de agenda', () => {
  test('gratis e fin-de-semana son páginas indexables con canonical propio', async ({ page }) => {
    await page.goto('/agenda/gratis/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Conciertos gratis de música clásica en Madrid',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://clasicamadrid.com/agenda/gratis/',
    );
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

    const freeItems = page.locator('[data-occurrence-id]');
    const freeEmpty = page.getByRole('status');
    expect((await freeItems.count()) + (await freeEmpty.count())).toBeGreaterThan(0);

    await page.goto('/agenda/fin-de-semana/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Conciertos de música clásica en Madrid este fin de semana',
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://clasicamadrid.com/agenda/fin-de-semana/',
    );
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const weekendList = page.locator('[data-agenda-list]');
    const weekendEmpty = page.getByRole('status');
    expect((await weekendList.count()) + (await weekendEmpty.count())).toBeGreaterThan(0);
  });

  test('la home filtrada conserva el canonical de /', async ({ page }) => {
    await page.goto('/?access=free');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://clasicamadrid.com/',
    );
  });

  test('no existen landings automáticas fuera de la whitelist', async ({ request }) => {
    expect((await request.get('/agenda/opera/')).status()).toBe(404);
    expect((await request.get('/agenda/hoy/')).status()).toBe(404);
    expect((await request.get('/agenda/zarzuela/')).status()).toBe(404);
    expect((await request.get('/agenda/gratis/fin-de-semana/')).status()).toBe(404);
    expect((await request.get('/agenda/gratis/')).ok()).toBe(true);
    expect((await request.get('/agenda/fin-de-semana/')).ok()).toBe(true);
  });

  test('el sitemap incluye las dos landings y no query params', async ({ request }) => {
    const xml = await sitemapXml(request);
    expect(xml).toContain('https://clasicamadrid.com/agenda/gratis/');
    expect(xml).toContain('https://clasicamadrid.com/agenda/fin-de-semana/');
    expect(xml).not.toContain('/agenda/opera/');
    expect(xml).not.toContain('access=free');
    expect(xml).not.toContain('/_agenda');
  });
});
