import { getCollection } from 'astro:content';
import { assertBlogSlug, assertKnownRelatedVenues, blogGuidesByVenue, toBlogPostMeta } from '../presentation/blog.ts';
import { getPublishedCatalog } from '../presentation/site.ts';

/** Every entry, including drafts. Drafts stay in the repo and out of the routes. */
export async function loadBlogEntries() {
  const entries = await getCollection('blog');
  for (const entry of entries) assertBlogSlug(entry.id);
  const catalog = await getPublishedCatalog();
  assertKnownRelatedVenues(
    entries.map((entry) => ({ id: entry.id, venues: entry.data.relatedVenues })),
    new Set(catalog.venues.map((venue) => venue.slug)),
  );
  return entries;
}

async function loadBlogGuideIndex() {
  const entries = await loadBlogEntries();
  return blogGuidesByVenue(entries.map(toBlogPostMeta));
}

let buildBlogGuideIndex: ReturnType<typeof loadBlogGuideIndex> | undefined;

export async function loadVenueGuideLinks(slugs: readonly string[]) {
  const links = await (import.meta.env.PROD
    ? (buildBlogGuideIndex ??= loadBlogGuideIndex())
    : loadBlogGuideIndex());
  return [...new Set(slugs.flatMap((slug) => links.get(slug) ?? []))];
}
