import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

function html(path: string): string {
  return readFileSync(`dist${path}index.html`, 'utf8');
}

function links(markup: string): Set<string> {
  return new Set([...markup.matchAll(/<a\b[^>]*\shref="(\/[^"?#]*)"/g)].map((match) => match[1]!));
}

test('la portada y el pie enlazan las páginas de exploración y los lugares destacados sin JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto('/');
    const explore = page.getByRole('navigation', { name: 'Explorar' });
    const footer = page.getByRole('navigation', { name: 'Pie de página' });
    for (const [label, href] of [
      ['Conciertos gratis', '/agenda/gratis/'],
      ['Este fin de semana', '/agenda/fin-de-semana/'],
      ['Lugares', '/lugares/'],
      ['Blog', '/blog/'],
    ] as const) {
      await expect(explore.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href);
      await expect(footer.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href);
    }
    await expect(footer.getByRole('link', { name: 'Agenda', exact: true })).toHaveAttribute('href', '/');
    await expect(footer.getByRole('link', { name: 'Acerca de' })).toHaveAttribute('href', '/acerca-de/');
    await expect(page.getByRole('link', { name: 'Ver conciertos por lugar' })).toHaveAttribute('href', '/lugares/');
    const venues = footer.locator('a[href^="/lugares/"]:not([href="/lugares/"])');
    await expect(venues).toHaveCount(8);
    await expect(footer.getByRole('link', { name: 'CentroCentro' })).toHaveAttribute('href', '/lugares/centrocentro-6013703/');
  } finally {
    await page.close();
  }
});

test('la agenda estática da acceso a todos los conciertos tras el corte en hasta tres clics', () => {
  const home = html('/');
  const homeLinks = links(home);
  const cutoffDay = [...home.matchAll(/data-agenda-day="([^"]+)"/g)].at(-1)?.[1];
  expect(cutoffDay).toBeTruthy();

  // Read expected targets after the last date on the homepage. This avoids
  // counting a same-day occurrence that expired while Astro rendered pages.
  const full = html('/_agenda/completa/');
  const nextDay = [...full.matchAll(/data-agenda-day="([^"]+)"/g)].find((match) => match[1]! > cutoffDay!);
  expect(nextDay).toBeDefined();
  const deepConcerts = [...links(full.slice(nextDay!.index))]
    .filter((href) => href.startsWith('/eventos/') && !homeLinks.has(href));
  expect(deepConcerts.length).toBeGreaterThan(0);

  expect(homeLinks.has('/lugares/')).toBe(true);
  const reachable = new Set(homeLinks);
  for (const path of links(html('/lugares/'))) {
    if (!/^\/lugares\/[^/]+\/$/.test(path)) continue;
    for (const href of links(html(path))) reachable.add(href);
  }
  expect(deepConcerts.filter((href) => !reachable.has(href))).toEqual([]);
});

test('las guías enlazan sus lugares y reciben enlaces de lugar y concierto en el HTML', () => {
  const cases = [
    {
      guide: '/blog/temporada-teatro-real-2026-2027/',
      venue: '/lugares/teatro-real/',
      event: '/eventos/domingos-de-camara-i/',
    },
    {
      guide: '/blog/organos-historicos-madrid-donde-escucharlos/',
      venue: '/lugares/palacio-real-de-madrid-capilla-real/',
      event: '/eventos/jorge-garcia-martin-concierto-didactico-de-organo/',
    },
  ];
  for (const { guide, venue, event } of cases) {
    expect(links(html(guide)).has(venue)).toBe(true);
    for (const page of [venue, event]) {
      const hrefs = links(html(page));
      expect(hrefs.has(guide)).toBe(true);
      expect(hrefs.has('/blog/fixture-sistema-editorial/')).toBe(false);
    }
  }
});
