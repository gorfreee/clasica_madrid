import type { Catalog } from '../lib/domain/catalog.ts';
import { normalizeText } from '../lib/domain/normalize.ts';
import type { NormalizedEvent } from './normalize.ts';

/** References are only resolved from explicit observed credits and existing
 * entities. A series is singular in the published schema, but we retain all
 * matched IDs until reconciliation so conflicting evidence cannot be lost. */
export type ObservedEntityReferences = {
  organizerIds: string[];
  seriesIds: string[];
};

export function resolveObservedEntityReferences(
  event: Pick<NormalizedEvent, 'organizerText' | 'seriesText'>,
  catalog: Catalog,
): ObservedEntityReferences {
  const organizerId = uniqueOrganizerMatch(event.organizerText, catalog);
  // A semicolon-delimited credit is an explicit list; do not split conjunctions,
  // commas, or slashes (which may be part of a single organization's name).
  const organizerIds = organizerId ? [organizerId] : (event.organizerText?.split(';') ?? []).flatMap(text => {
    const id = uniqueOrganizerMatch(text, catalog);
    return id ? [id] : [];
  });
  const seriesId = uniqueNameMatch(event.seriesText, catalog.series);
  return {
    organizerIds: uniqueSorted(organizerIds),
    seriesIds: seriesId ? [seriesId] : [],
  };
}

// Explicit, unambiguous institutional abbreviations that occur in observed
// organizer credits. An arbitrary slug or generated acronym is not an alias.
const ORGANIZER_ALIASES = new Map([
  ['ocne', 'orquesta y coro nacionales de espana'],
  ['ucm', 'universidad complutense de madrid'],
  ['uam', 'universidad autonoma de madrid'],
]);

function uniqueOrganizerMatch(observed: string | undefined, catalog: Catalog): string | undefined {
  const key = normalizeText(observed ?? '');
  const alias = ORGANIZER_ALIASES.get(key);
  const matches = catalog.organizers.filter(entity => {
    const name = normalizeText(entity.name);
    return key !== '' && (name === key || name === alias);
  });
  return matches.length === 1 ? matches[0]!.id : undefined;
}

function uniqueNameMatch(
  observed: string | undefined,
  entities: readonly { id: string; name: string }[],
): string | undefined {
  const key = normalizeText(observed ?? '');
  if (!key) return undefined;
  const matches = entities.filter(entity => normalizeText(entity.name) === key);
  return matches.length === 1 ? matches[0]!.id : undefined;
}

export function combineObservedEntityReferences(
  ...references: Array<ObservedEntityReferences | undefined>
): ObservedEntityReferences {
  return {
    organizerIds: uniqueSorted(references.flatMap(value => value?.organizerIds ?? [])),
    seriesIds: uniqueSorted(references.flatMap(value => value?.seriesIds ?? [])),
  };
}

function uniqueSorted(ids: string[]): string[] {
  return [...new Set(ids)].sort();
}
