import type { SitemapItem } from '@astrojs/sitemap';
import type { Catalog } from '../domain/catalog.ts';
import { systemClock, type Clock } from '../domain/dates.ts';
import { listCanonicalEvents } from '../domain/queries.ts';
import { loadPublishedCatalog } from '../repository/load.ts';
import { isAgendaLandingSlug } from './agenda-landings.ts';
import { blogContentDir, blogLastmodsFromDirectory } from '../blog/files.ts';
import { isEventSitemapEligible } from './event-seo.ts';
import { buildVenuePageModel } from './venue.ts';
import { eventPath, publicPath, venuePath, VENUES_INDEX_PATH } from './urls.ts';

export function createSitemapSerializer(clock: Clock) {
  // Share the metadata promise across concurrent items within this build only.
  let metadata: ReturnType<typeof sitemapMetadata> | undefined;
  return async (item: SitemapItem): Promise<SitemapItem | undefined> => {
    metadata ??= sitemapMetadata(clock);
    const { catalogPaths, blogLastmods } = await metadata;
    const path = pathnameOf(item.url);
    // Event eligibility and principal-venue indexability are independent of modification dates.
    if (isCatalogDetailPath(path) && !catalogPaths.has(path)) return undefined;
    if (isCatalogPagePath(path)) {
      // Verification dates (and the build clock) are not material modifications.
      // There is currently no reliable lastmod for catalog-derived pages.
      const { lastmod: _lastmod, ...withoutLastmod } = item;
      return withoutLastmod;
    }
    const lastmod = blogLastmods.get(path);
    return lastmod ? { ...item, lastmod } : item;
  };
}

export function sitemapPageFilter(page: string): boolean {
  const raw = rawPathname(page);
  if (/\.ics\/?$/.test(raw)) return false;
  const path = pathnameOf(page);
  if (path.startsWith('/404') || path.startsWith('/_agenda')) return false;
  if (path.startsWith('/agenda/')) {
    const slug = path.slice('/agenda/'.length).replace(/\/$/, '');
    return isAgendaLandingSlug(slug);
  }
  return true;
}

/** Eligible canonical events and principal venues with programme or history. */
export function sitemapCatalogPaths(catalog: Catalog, clock: Clock = systemClock): Set<string> {
  const now = clock.now();
  const fixedClock: Clock = { now: () => now };
  const paths = new Set<string>();
  for (const resolved of listCanonicalEvents(catalog)) {
    if (isEventSitemapEligible(resolved, now)) {
      paths.add(eventPath(resolved.event.slug));
    }
  }
  for (const venue of catalog.venues) {
    if (buildVenuePageModel(catalog, venue.slug, fixedClock)?.indexable) {
      paths.add(venuePath(venue.slug));
    }
  }
  return paths;
}

async function sitemapMetadata(clock: Clock) {
  const catalog = await loadPublishedCatalog();
  return {
    catalogPaths: sitemapCatalogPaths(catalog, clock),
    blogLastmods: blogLastmodsFromDirectory(blogContentDir()),
  };
}

function isCatalogDetailPath(path: string): boolean {
  return path.startsWith('/eventos/') || (path.startsWith('/lugares/') && path !== VENUES_INDEX_PATH);
}

function isCatalogPagePath(path: string): boolean {
  return path === '/' || path === VENUES_INDEX_PATH || isCatalogDetailPath(path) || path.startsWith('/agenda/');
}

function rawPathname(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split('?')[0] ?? url;
  }
}

function pathnameOf(url: string): string {
  return publicPath(rawPathname(url));
}
