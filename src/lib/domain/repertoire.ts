import type { Event } from '../schemas/event.ts';

/** Published composer names are canonical in both fields. */
export function eventComposerNames(event: Event): string[] {
  const names = new Set(event.composers.map(({ name }) => name));
  for (const { composerName } of event.works) {
    if (composerName) names.add(composerName);
  }
  return [...names];
}
