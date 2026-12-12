import { loadPublishedCatalog } from '../repository/load.ts';
import type { Catalog } from '../domain/catalog.ts';
import type { Clock } from '../domain/dates.ts';
import { siteClock } from './site-clock.ts';
import {
  buildAgendaPageModel,
  buildFullAgendaFragmentModel,
  type AgendaPageModel,
  type FullAgendaFragmentModel,
} from './agenda.ts';
import {
  buildAgendaLandingPageModel,
  listAgendaLandingSlugs,
  type AgendaLandingPageModel,
  type AgendaLandingSlug,
} from './agenda-landings.ts';
import {
  buildEventPageModel,
  listEventPageSlugs,
  listEventStaticPaths,
  type EventPageModel,
  type EventStaticPath,
} from './event.ts';
import { buildVenuePageModel, buildVenuesIndexModel, listVenuePageSlugs, type VenuePageModel, type VenuesIndexModel } from './venue.ts';

export async function getPublishedCatalog(): Promise<Catalog> {
  return loadPublishedCatalog();
}

export async function loadAgendaPage(url: URL, clock: Clock = siteClock): Promise<AgendaPageModel> {
  return buildAgendaPageModel(await getPublishedCatalog(), url, clock);
}

export async function loadFullAgendaFragment(
  clock: Clock = siteClock,
): Promise<FullAgendaFragmentModel> {
  return buildFullAgendaFragmentModel(await getPublishedCatalog(), clock);
}

export { listAgendaLandingSlugs };

export async function loadAgendaLandingPage(
  slug: string,
  clock: Clock = siteClock,
): Promise<AgendaLandingPageModel | null> {
  return buildAgendaLandingPageModel(await getPublishedCatalog(), slug, clock);
}

export async function loadEventPage(
  slug: string,
  clock: Clock = siteClock,
): Promise<EventPageModel | null> {
  return buildEventPageModel(await getPublishedCatalog(), slug, clock);
}

export async function loadEventSlugs(): Promise<string[]> {
  return listEventPageSlugs(await getPublishedCatalog());
}

export async function loadEventStaticPaths(): Promise<EventStaticPath[]> {
  return listEventStaticPaths(await getPublishedCatalog());
}

export async function loadVenuesIndex(clock: Clock = siteClock): Promise<VenuesIndexModel> {
  return buildVenuesIndexModel(await getPublishedCatalog(), clock);
}

export async function loadVenuePage(
  slug: string,
  clock: Clock = siteClock,
): Promise<VenuePageModel | null> {
  return buildVenuePageModel(await getPublishedCatalog(), slug, clock);
}

export async function loadVenueSlugs(): Promise<string[]> {
  return listVenuePageSlugs(await getPublishedCatalog());
}

export type {
  AgendaLandingPageModel,
  AgendaLandingSlug,
  AgendaPageModel,
  EventPageModel,
  FullAgendaFragmentModel,
  VenuePageModel,
  VenuesIndexModel,
};
