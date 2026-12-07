import { compareDateTime, isUpcomingOccurrence, madridDateTimeIso } from '../domain/dates.ts';
import type { ResolvedEvent } from '../domain/resolve.ts';
import type { Event, Performer } from '../schemas/event.ts';
import type { Venue } from '../schemas/venue.ts';
import { DEFAULT_DESCRIPTION, PUBLIC_EMAIL, SITE_NAME, WHATSAPP_CHANNEL_URL } from './constants.ts';
import { musicEventSchemaStatus } from './event-status.ts';
import { formatLabels } from './labels.ts';
import { AGENDA_PATH, BLOG_PATH, CONTACT_PATH, eventUrl, publicAssetUrl, publicUrl, venueUrl, VENUES_INDEX_PATH } from './urls.ts';

const SITE_URL = publicUrl(AGENDA_PATH);
const WEBSITE_ID = `${SITE_URL}#website`;
export const ORGANIZATION_ID = `${SITE_URL}#organization`;

const organizationReference = {
  '@id': ORGANIZATION_ID,
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
};

type PageMetadata = {
  name: string;
  description: string;
  path: string;
};

function sitePage(type: 'CollectionPage' | 'AboutPage' | 'ContactPage' | 'WebPage', params: PageMetadata) {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name: params.name,
    description: params.description,
    url: publicUrl(params.path),
    inLanguage: 'es-ES',
    isPartOf: { '@id': WEBSITE_ID },
  };
}

export function buildCollectionPageJsonLd(params: PageMetadata & {
  entries?: readonly { name: string; href: string }[];
}): Record<string, unknown>[] {
  const page = sitePage('CollectionPage', params);
  const listId = `${page.url}#list`;
  const entries = params.entries;
  return [
    {
      ...page,
      ...(entries ? { mainEntity: { '@id': listId } } : {}),
    },
    breadcrumbList([
      { name: 'Agenda', url: SITE_URL },
      { name: params.name, url: page.url },
    ]),
    ...(entries ? [{
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      '@id': listId,
      numberOfItems: entries.length,
      itemListElement: entries.map(({ name, href }, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name,
        url: publicUrl(href),
      })),
    }] : []),
  ];
}

function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    ...organizationReference,
    logo: {
      '@type': 'ImageObject',
      url: publicAssetUrl('/brand/clasica-madrid-icon-512.png'),
      width: 512,
      height: 512,
    },
    email: PUBLIC_EMAIL,
    contactPoint: {
      '@type': 'ContactPoint',
      email: PUBLIC_EMAIL,
      url: publicUrl(CONTACT_PATH),
    },
    areaServed: 'Madrid',
    foundingDate: '2026',
    sameAs: [WHATSAPP_CHANNEL_URL],
  };
}

export function buildWebsiteJsonLd(): Record<string, unknown>[] {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': WEBSITE_ID,
      name: SITE_NAME,
      url: SITE_URL,
      description: DEFAULT_DESCRIPTION,
      inLanguage: 'es-ES',
      publisher: { '@id': ORGANIZATION_ID },
    },
    buildOrganizationJsonLd(),
  ];
}

export function buildInformationPageJsonLd(params: PageMetadata): Record<string, unknown> {
  return { ...sitePage('WebPage', params), publisher: organizationReference };
}

export function buildOrganizationPageJsonLd(
  type: 'AboutPage' | 'ContactPage',
  params: PageMetadata,
): Record<string, unknown>[] {
  return [
    { ...sitePage(type, params), mainEntity: organizationReference },
    ...(type === 'AboutPage' ? [buildOrganizationJsonLd()] : []),
  ];
}

export function buildBlogPostingJsonLd(input: {
  title: string;
  description: string;
  path: string;
  publishedAt: string;
  updatedAt?: string;
  image: string;
}): Record<string, unknown>[] {
  const url = publicUrl(input.path);
  const image = input.image.startsWith('http') ? input.image : publicAssetUrl(input.image);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: input.title,
      description: input.description,
      url,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': url,
      },
      datePublished: input.publishedAt,
      dateModified: input.updatedAt ?? input.publishedAt,
      inLanguage: 'es-ES',
      author: organizationReference,
      publisher: organizationReference,
      image: [image],
    },
    breadcrumbList([
      { name: 'Agenda', url: publicUrl(AGENDA_PATH) },
      { name: 'Blog', url: publicUrl(BLOG_PATH) },
      { name: input.title, url },
    ]),
  ];
}

export function buildVenueJsonLd(venue: Venue, principal: Venue = venue): Record<string, unknown>[] {
  const url = venueUrl(venue.slug);
  const isRoom = principal.id !== venue.id;
  const place = {
    '@context': 'https://schema.org',
    ...jsonLdVenuePlace(venue, principal),
  };
  const crumbName = isRoom ? (venue.spaceName ?? venue.name) : venue.name;
  const crumbs = [
    { name: 'Agenda', url: publicUrl(AGENDA_PATH) },
    { name: 'Lugares', url: publicUrl(VENUES_INDEX_PATH) },
    ...(isRoom ? [{ name: principal.name, url: venueUrl(principal.slug) }] : []),
    { name: crumbName, url },
  ];
  return [place, breadcrumbList(crumbs)];
}

export function buildMusicEventJsonLd(resolved: ResolvedEvent, now: Date): Record<string, unknown>[] {
  const { event, venue, rootVenue, organizers, series } = resolved;
  const pageUrl = eventUrl(event.slug);
  const breadcrumbs = breadcrumbList([
    { name: 'Agenda', url: SITE_URL },
    { name: 'Lugares', url: publicUrl(VENUES_INDEX_PATH) },
    { name: rootVenue.name, url: venueUrl(rootVenue.slug) },
    { name: event.title, url: pageUrl },
  ]);
  const upcoming = new Set(event.occurrences.filter(({ date, time }) => isUpcomingOccurrence(date, time, now)));
  if (upcoming.size === 0) return [breadcrumbs];

  const location = jsonLdVenuePlace(venue, rootVenue);
  const description = buildMusicEventDescription(event);
  const workPerformed = event.works.map(({ title, composerName }) => ({
    '@type': 'MusicComposition',
    name: title,
    ...(composerName ? { composer: { '@type': 'Person', name: composerName } } : {}),
  }));
  const events = event.occurrences
    .filter((occurrence) => upcoming.has(occurrence) || event.status !== 'scheduled' || occurrence.status === 'cancelled')
    .sort((a, b) => compareDateTime(a.date, a.time, b.date, b.time))
    .map((occurrence) => {
      const data: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'MusicEvent',
        '@id': `${pageUrl}#${occurrence.id}`,
        name: event.title,
        startDate: madridDateTimeIso(occurrence.date, occurrence.time),
        eventStatus: musicEventSchemaStatus(event.status, occurrence.status),
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location,
        url: pageUrl,
      };
      if (description) data.description = description;
      if (event.access === 'free') data.isAccessibleForFree = true;
      if (event.access === 'paid') data.isAccessibleForFree = false;
      // Citations establish provenance, not ticket availability. Only restore
      // offers when the model provides an explicit, verified ticket URL.
      if (organizers.length > 0) {
        data.organizer = organizers.map((organizer) => ({
          '@type': 'Organization',
          name: organizer.name,
          ...(organizer.url ? { url: organizer.url } : {}),
        }));
      }
      if (event.performers.length > 0) {
        data.performer = event.performers.map(jsonLdPerformer);
      }
      if (workPerformed.length > 0) data.workPerformed = workPerformed;
      if (series) {
        data.superEvent = {
          '@type': 'EventSeries',
          name: series.name,
          ...(series.url ? { url: series.url } : {}),
        };
      }
      return data;
    });
  return [...events, breadcrumbs];
}

function jsonLdVenuePlace(venue: Venue, principal: Venue): Record<string, unknown> {
  if (principal.id === venue.id) return jsonLdPrincipalPlace(venue);
  const roomName = venue.spaceName ?? venue.name;
  // Keep the room's identity distinct from the building, but expose a
  // standalone, unambiguous name. The principal Place carries its own URL;
  // the room page remains public but is intentionally not indexed.
  const normalize = (name: string) => name.normalize('NFC').toLocaleLowerCase('es').replace(/\s+/g, ' ').trim();
  const name = normalize(roomName).includes(normalize(principal.name))
    ? roomName
    : `${principal.name} — ${roomName}`;
  return {
    '@type': 'Place',
    '@id': venueUrl(venue.slug),
    name,
    address: postalAddress(principal.address ? principal : venue),
    containedInPlace: jsonLdPrincipalPlace(principal),
  };
}

function jsonLdPrincipalPlace(venue: Venue): Record<string, unknown> {
  const url = venueUrl(venue.slug);
  const location: Record<string, unknown> = {
    '@type': 'MusicVenue',
    '@id': url,
    name: venue.name,
    url,
    address: postalAddress(venue),
  };
  if (venue.url) location.sameAs = venue.url;
  return location;
}

function postalAddress(venue: Venue): Record<string, unknown> {
  return {
    '@type': 'PostalAddress',
    addressLocality: venue.municipality,
    addressCountry: 'ES',
    ...(venue.address ? { streetAddress: venue.address } : {}),
  };
}

function jsonLdPerformer(performer: Performer): Record<string, unknown> {
  const person = performer.role === 'soloist' || performer.role === 'conductor';
  return {
    '@type': person ? 'Person' : 'PerformingGroup',
    name: performer.name,
  };
}

function buildMusicEventDescription(event: Event): string | undefined {
  const parts: string[] = [];
  if (event.formats.length > 0) {
    parts.push(event.formats.map((id) => formatLabels[id]).join(', '));
  }
  if (event.performers.length > 0) {
    parts.push(event.performers.map((performer) => performer.name).join(', '));
  }
  if (event.works.length > 0) {
    parts.push(
      event.works
        .slice(0, 4)
        .map((work) => (work.composerName ? `${work.title}, ${work.composerName}` : work.title))
        .join('; '),
    );
  } else if (event.composers.length > 0) {
    parts.push(event.composers.map((composer) => composer.name).join(', '));
  }
  if (event.access === 'free') parts.push('Entrada gratuita');
  if (parts.length === 0) return undefined;
  return `${parts.join('. ')}.`;
}

function breadcrumbList(items: { name: string; url: string }[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
