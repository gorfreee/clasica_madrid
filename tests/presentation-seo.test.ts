import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAgendaPageModel } from '../src/lib/presentation/agenda.ts';
import {
  BRAND_BLUE,
  DEFAULT_DESCRIPTION,
  DEFAULT_SOCIAL_IMAGE_ALT,
  DEFAULT_SOCIAL_IMAGE_PATH,
  DEFAULT_TITLE,
  HOME_DESCRIPTION,
  HOME_TITLE,
  pageDocumentTitle,
  SITE_BACKGROUND,
  SITE_NAME,
} from '../src/lib/presentation/constants.ts';
import { buildEventPageModel } from '../src/lib/presentation/event.ts';
import { buildSocialImageMetadata } from '../src/lib/presentation/social.ts';
import { createSitemapSerializer, sitemapCatalogPaths, sitemapPageFilter } from '../src/lib/presentation/sitemap.ts';
import {
  eventPath,
  publicAssetUrl,
  publicPath,
  publicUrl,
  venuePath,
  agendaLandingPath,
} from '../src/lib/presentation/urls.ts';
import { buildVenuePageModel, buildVenuesIndexModel } from '../src/lib/presentation/venue.ts';
import { defaultDataDir } from '../src/lib/repository/fs.ts';
import { loadCatalogFromDir } from '../src/lib/repository/load.ts';
import { blogContentDir, blogLastmodsFromDirectory } from '../src/lib/blog/files.ts';
import { makeCatalog, makeVenue, richCatalog, testClock } from './helpers.ts';

function musicEvents(jsonLd: Record<string, unknown>[]) {
  return jsonLd.filter((item) => item['@type'] === 'MusicEvent');
}

const publicDir = path.join(import.meta.dirname, '..', 'public');

function pngDimensions(relativePath: string): { width: number; height: number } {
  const png = readFileSync(path.join(publicDir, relativePath));
  expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('URLs públicas', () => {
  it('normaliza rutas con barra final', () => {
    expect(publicPath('/')).toBe('/');
    expect(publicPath('/lugares')).toBe('/lugares/');
    expect(publicPath('/lugares/')).toBe('/lugares/');
    expect(eventPath('carmen')).toBe('/eventos/carmen/');
    expect(venuePath('auditorio-nacional')).toBe('/lugares/auditorio-nacional/');
    expect(agendaLandingPath('gratis')).toBe('/agenda/gratis/');
    expect(agendaLandingPath('fin-de-semana')).toBe('/agenda/fin-de-semana/');
    expect(publicUrl('/eventos/carmen')).toBe('https://clasicamadrid.com/eventos/carmen/');
    expect(publicAssetUrl('/brand/card.png')).toBe('https://clasicamadrid.com/brand/card.png');
  });
});

describe('social sharing e identidad', () => {
  it('usa por defecto la social card global con URL pública absoluta', () => {
    expect(buildSocialImageMetadata()).toEqual({
      url: `https://clasicamadrid.com${DEFAULT_SOCIAL_IMAGE_PATH}`,
      alt: DEFAULT_SOCIAL_IMAGE_ALT,
    });
  });

  it('respeta una socialImage alternativa y la convierte en URL pública absoluta', () => {
    expect(buildSocialImageMetadata('/brand/evento-especial.png', 'Evento especial')).toEqual({
      url: 'https://clasicamadrid.com/brand/evento-especial.png',
      alt: 'Evento especial',
    });
  });

  it('publica el manifest mínimo con colores e iconos reales', () => {
    const manifest = JSON.parse(readFileSync(path.join(publicDir, 'site.webmanifest'), 'utf8'));
    expect(manifest).toMatchObject({
      name: 'Clásica Madrid',
      short_name: 'Clásica Madrid',
      start_url: '/',
      scope: '/',
      display: 'browser',
      theme_color: BRAND_BLUE,
      background_color: SITE_BACKGROUND,
    });
    expect(manifest.icons).toEqual([
      { src: '/brand/clasica-madrid-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/clasica-madrid-icon-512.png', sizes: '512x512', type: 'image/png' },
    ]);
  });

  it('mantiene las dimensiones requeridas de todos los PNG declarados', () => {
    expect(pngDimensions('brand/clasica-madrid-social-card.png')).toEqual({
      width: 1200,
      height: 630,
    });
    expect(pngDimensions('apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
    expect(pngDimensions('brand/clasica-madrid-icon-192.png')).toEqual({
      width: 192,
      height: 192,
    });
    expect(pngDimensions('brand/clasica-madrid-icon-512.png')).toEqual({
      width: 512,
      height: 512,
    });
  });
});

describe('metadata de la home', () => {
  it('expone title y description de la agenda sin duplicar la marca', () => {
    const page = buildAgendaPageModel(richCatalog(), new URL('https://clasicamadrid.com/'), testClock);
    expect(page.title).toBe(HOME_TITLE);
    expect(page.title).toBe('Conciertos de música clásica en Madrid');
    expect(page.title).not.toContain(SITE_NAME);
    expect(page.description).toBe(HOME_DESCRIPTION);
    expect(page.description).toBe(
      'Agenda de conciertos de música clásica en Madrid, de las grandes salas a los pequeños espacios. Fechas, lugares, intérpretes, compositores y conciertos gratuitos.',
    );
    expect(page.canonicalPath).toBe('/');
  });

  it('las URLs filtradas de la home conservan el canonical de /', () => {
    const page = buildAgendaPageModel(
      richCatalog(),
      new URL('https://clasicamadrid.com/?access=free&from=2026-09-04&to=2026-09-06'),
      testClock,
    );
    expect(page.canonicalPath).toBe('/');
    expect(page.title).toBe(HOME_TITLE);
  });

  it('el title final de la home añade la marca una sola vez', () => {
    const page = buildAgendaPageModel(richCatalog(), new URL('https://clasicamadrid.com/'), testClock);
    expect(pageDocumentTitle(page.title)).toBe(
      'Conciertos de música clásica en Madrid — Clásica Madrid',
    );
    expect(pageDocumentTitle(page.title)).not.toMatch(/Clásica Madrid.*Clásica Madrid/);
    expect(pageDocumentTitle(`${HOME_TITLE} — ${SITE_NAME}`)).toBe(
      'Conciertos de música clásica en Madrid — Clásica Madrid',
    );
  });
});

describe('title de documento', () => {
  it('añade la marca cuando el title de página todavía no la incluye', () => {
    expect(pageDocumentTitle('Lugares de conciertos en Madrid')).toBe(
      'Lugares de conciertos en Madrid — Clásica Madrid',
    );
    expect(pageDocumentTitle('Carmen · Auditorio Nacional de Música')).toBe(
      'Carmen · Auditorio Nacional de Música — Clásica Madrid',
    );
  });

  it('no duplica la marca si el title ya la contiene o es el fallback', () => {
    expect(pageDocumentTitle(DEFAULT_TITLE)).toBe(DEFAULT_TITLE);
    expect(pageDocumentTitle(`Acerca de — ${SITE_NAME}`)).toBe('Acerca de — Clásica Madrid');
  });
});

describe('títulos y canonicals de ficha', () => {
  it('incluye el lugar en el title de documento sin cambiar el h1', () => {
    const page = buildEventPageModel(richCatalog(), 'carmen', testClock);
    expect(page?.title).toBe('Carmen');
    expect(page?.documentTitle).toBe('Carmen · Auditorio Nacional de Música');
    expect(pageDocumentTitle(page?.documentTitle ?? '')).toBe(
      'Carmen · Auditorio Nacional de Música — Clásica Madrid',
    );
    expect(page?.canonicalPath).toBe('/eventos/carmen/');
    expect(page?.venueHref).toBe('/lugares/auditorio-nacional/');
    expect(page?.description).toContain('Ópera');
  });

  it('añade entrada gratuita a la description cuando aplica', () => {
    const page = buildEventPageModel(richCatalog(), 'recital-de-organo', testClock);
    expect(page?.description).toContain('Entrada gratuita');
    expect(page?.description).toContain('Órgano');
  });

  it('el índice de lugares canoniciza con barra final', () => {
    const index = buildVenuesIndexModel(richCatalog(), testClock);
    expect(index.canonicalPath).toBe('/lugares/');
    expect(index.title).toBe('Lugares de conciertos en Madrid');
    expect(index.title).not.toMatch(/^Conciertos en /);
  });

  it('la ficha de lugar usa un title SEO genérico y deja el nombre canónico para el h1', () => {
    const page = buildVenuePageModel(richCatalog(), 'auditorio-nacional', testClock);
    expect(page?.name).toBe('Auditorio Nacional de Música');
    expect(page?.title).toBe('Conciertos en Auditorio Nacional de Música');
    expect(pageDocumentTitle(page?.title ?? '')).toBe(
      'Conciertos en Auditorio Nacional de Música — Clásica Madrid',
    );
    expect(pageDocumentTitle(page?.title ?? '')).not.toMatch(/Clásica Madrid.*Clásica Madrid/);
    expect(page?.description).toBe(
      'Próximos conciertos de música clásica en Auditorio Nacional de Música.',
    );
    expect(page?.canonicalPath).toBe('/lugares/auditorio-nacional/');
    expect(page?.jsonLd[0]).toMatchObject({
      '@type': 'MusicVenue',
      name: 'Auditorio Nacional de Música',
    });
  });

  it('aplica el mismo prefijo SEO a cualquier ficha de lugar, también sin próximos conciertos', () => {
    const teatro = buildVenuePageModel(
      makeCatalog({
        venues: [makeVenue({ id: 'ven_teatro_real', slug: 'teatro-real', name: 'Teatro Real' })],
        events: [],
      }),
      'teatro-real',
      testClock,
    );
    expect(teatro?.name).toBe('Teatro Real');
    expect(teatro?.title).toBe('Conciertos en Teatro Real');
    expect(pageDocumentTitle(teatro?.title ?? '')).toBe(
      'Conciertos en Teatro Real — Clásica Madrid',
    );
    expect(teatro?.description).toBe('Conciertos de música clásica en Teatro Real.');
    expect(teatro?.canonicalPath).toBe('/lugares/teatro-real/');
  });

  it('conserva el prefijo, el nombre largo completo de una sede y la marca', () => {
    const name = 'Catedral de Santa María la Real de la Almudena';
    const venue = makeVenue({ name });
    const catalog = makeCatalog({ venues: [venue], events: [] });
    const page = buildVenuePageModel(catalog, venue.slug, testClock)!;
    const rendered = pageDocumentTitle(page.title);
    expect(rendered).toBe(`Conciertos en ${name} — Clásica Madrid`);
    expect(rendered.length).toBeGreaterThan(65);
    expect(page.name).toBe(name);
  });

  it('el catálogo publicado genera el title SEO de Teatro Real y del Auditorio', async () => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const teatro = buildVenuePageModel(catalog, 'teatro-real', testClock);
    expect(teatro?.name).toBe('Teatro Real');
    expect(teatro?.title).toBe('Conciertos en Teatro Real');
    expect(pageDocumentTitle(teatro?.title ?? '')).toBe(
      'Conciertos en Teatro Real — Clásica Madrid',
    );

    const auditorio = buildVenuePageModel(catalog, 'auditorio-nacional-de-musica', testClock);
    expect(auditorio?.name).toBe('Auditorio Nacional de Música');
    expect(auditorio?.title).toBe('Conciertos en Auditorio Nacional de Música');
    expect(pageDocumentTitle(auditorio?.title ?? '')).toBe(
      'Conciertos en Auditorio Nacional de Música — Clásica Madrid',
    );
  });

  it('no infiere artículo: el mismo prefijo vale para nombres femeninos', async () => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const basilica = buildVenuePageModel(catalog, 'basilica-pontificia-de-san-miguel', testClock);
    expect(basilica?.name).toBe('Basílica Pontificia de San Miguel');
    expect(basilica?.title).toBe('Conciertos en Basílica Pontificia de San Miguel');
    expect(basilica?.title).not.toMatch(/\ben el\b|\ben la\b/);
    expect(pageDocumentTitle(basilica?.title ?? '')).toBe(
      'Conciertos en Basílica Pontificia de San Miguel — Clásica Madrid',
    );

    const sala = buildVenuePageModel(catalog, 'sala-manuel-de-falla-sgae', testClock);
    expect(sala?.name).toBe('Sala Manuel de Falla — SGAE');
    expect(sala?.title).toBe('Conciertos en Sala Manuel de Falla — SGAE');
    expect(sala?.title).not.toMatch(/\ben el\b|\ben la\b/);
    expect(pageDocumentTitle(sala?.title ?? '')).toBe(
      'Conciertos en Sala Manuel de Falla — SGAE — Clásica Madrid',
    );
  });
});

describe('JSON-LD de presentación', () => {
  it('añade @id, description, gratuidad y Person para solistas sin inventar ofertas', () => {
    const page = buildEventPageModel(richCatalog(), 'recital-de-organo', testClock);
    const [event] = musicEvents(page?.jsonLd ?? []);
    expect(event?.['@id']).toBe('https://clasicamadrid.com/eventos/recital-de-organo/#occ_organo_1');
    expect(event?.url).toBe('https://clasicamadrid.com/eventos/recital-de-organo/');
    expect(event?.description).toMatch(/Órgano/);
    expect(event?.description).toMatch(/Ana Ruiz/);
    expect(event?.isAccessibleForFree).toBe(true);
    expect(event).not.toHaveProperty('offers');
    expect(event?.performer).toEqual([{ '@type': 'Person', name: 'Ana Ruiz' }]);
    expect(page?.jsonLd.some((item) => item['@type'] === 'BreadcrumbList')).toBe(true);
  });

  it('tipa orquesta y coro como PerformingGroup sin convertir la fuente oficial en oferta', () => {
    const page = buildEventPageModel(richCatalog(), 'carmen', testClock);
    const [event] = musicEvents(page?.jsonLd ?? []);
    expect(event?.performer).toEqual([
      { '@type': 'PerformingGroup', name: 'Coro del Teatro' },
      { '@type': 'PerformingGroup', name: 'Orquesta titular' },
    ]);
    expect(event?.isAccessibleForFree).toBe(false);
    expect(event).not.toHaveProperty('offers');
  });

  it('describe el lugar con MusicVenue y migas', () => {
    const page = buildVenuePageModel(richCatalog(), 'auditorio-nacional', testClock);
    expect(page?.jsonLd[0]).toMatchObject({
      '@type': 'MusicVenue',
      name: 'Auditorio Nacional de Música',
      url: 'https://clasicamadrid.com/lugares/auditorio-nacional/',
      sameAs: 'https://www.auditorionacional.mcu.es/',
    });
    expect(page?.jsonLd[1]?.['@type']).toBe('BreadcrumbList');
  });

  it('describe el sitio en la agenda', () => {
    const page = buildAgendaPageModel(richCatalog(), new URL('https://clasicamadrid.com/'), testClock);
    expect(page.jsonLd[0]).toMatchObject({
      '@type': 'WebSite',
      name: 'Clásica Madrid',
      url: 'https://clasicamadrid.com/',
      description: DEFAULT_DESCRIPTION,
    });
    expect(page.jsonLd[0]?.description).not.toBe(HOME_DESCRIPTION);
  });
});

describe('sitemap', () => {
  const serializeSitemapItem = createSitemapSerializer(testClock);

  it('excluye la URL de 404 y la agenda completa interna', () => {
    expect(sitemapPageFilter('https://clasicamadrid.com/404')).toBe(false);
    expect(sitemapPageFilter('https://clasicamadrid.com/_agenda/completa/')).toBe(false);
    expect(sitemapPageFilter('https://clasicamadrid.com/eventos/carmen/')).toBe(true);
    expect(sitemapPageFilter('https://clasicamadrid.com/contacto/')).toBe(true);
    expect(sitemapPageFilter('https://clasicamadrid.com/agenda/gratis/')).toBe(true);
    expect(sitemapPageFilter('https://clasicamadrid.com/agenda/fin-de-semana/')).toBe(true);
    expect(sitemapPageFilter('https://clasicamadrid.com/agenda/opera/')).toBe(false);
  });

  it('incluye eventos canónicos vigentes con datos musicales y excluye aliases, fichas vacías y archivo', () => {
    const catalog = richCatalog();
    catalog.events[0] = { ...catalog.events[0]!, slugAliases: ['carmen-antigua'] };
    const [current] = catalog.events;
    catalog.events.push({ ...current!, id: 'evt_empty', slug: 'carmen-sin-programa',
      slugAliases: undefined, performers: [], composers: [], works: [] });
    const paths = sitemapCatalogPaths(catalog, testClock);
    expect(paths.has('/eventos/carmen/')).toBe(true);
    expect(paths.has('/eventos/concierto-de-verano/')).toBe(false);
    expect(paths.has('/eventos/carmen-antigua/')).toBe(false);
    expect(paths.has('/eventos/carmen-sin-programa/')).toBe(false);
  });

  it('serializa los eventos publicados sin lastmod y omite todos sus redirects históricos', async () => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    const paths = sitemapCatalogPaths(catalog, testClock);
    const aliasedEvents = catalog.events.filter((event) => event.slugAliases?.length);
    expect(aliasedEvents.length).toBeGreaterThan(0);
    for (const event of aliasedEvents) {
      const path = eventPath(event.slug);
      const canonical = { url: publicUrl(path) };
      expect(await serializeSitemapItem({ ...canonical, lastmod: event.lastVerifiedAt }))
        .toEqual(paths.has(path) ? canonical : undefined);
      for (const alias of event.slugAliases ?? []) {
        expect(await serializeSitemapItem({ url: publicUrl(eventPath(alias)) })).toBeUndefined();
      }
    }
    expect(await serializeSitemapItem({ url: publicUrl('/contacto/') })).toEqual({
      url: publicUrl('/contacto/'),
    });
  });

  it('omite lastmod en home, lugares y landings aunque reciba una fecha de verificación', async () => {
    for (const path of ['/', '/lugares/', '/agenda/gratis/', '/agenda/fin-de-semana/']) {
      const url = publicUrl(path);
      expect(await serializeSitemapItem({ url, lastmod: '2026-09-30' })).toEqual({ url });
    }
  });

  it('excluye las salas publicadas y serializa los lugares principales elegibles sin lastmod', async () => {
    const catalog = await loadCatalogFromDir(defaultDataDir());
    for (const venue of catalog.venues) {
      const model = buildVenuePageModel(catalog, venue.slug, testClock)!;
      const item = { url: publicUrl(model.canonicalPath), lastmod: '2026-09-30' };
      const eligible = !venue.parentVenueId && (model.upcoming.length > 0 || model.hasHistory);
      expect(await serializeSitemapItem(item), venue.slug).toEqual(eligible ? { url: item.url } : undefined);
    }
  });

  it('conserva las fechas publicadas/actualizadas del blog al serializar', async () => {
    const lastmods = blogLastmodsFromDirectory(blogContentDir());
    expect(lastmods.size).toBeGreaterThan(0);
    for (const [path, lastmod] of lastmods) {
      const url = publicUrl(path);
      expect(await serializeSitemapItem({ url })).toEqual({ url, lastmod });
    }
  });
});
