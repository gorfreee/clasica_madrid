import { compareDateTime, madridToday, nextUpcomingOccurrence, shiftIsoDate } from '../domain/dates.ts';
import type { ResolvedEvent } from '../domain/resolve.ts';
import type { Occurrence } from '../schemas/event.ts';
import { eventStatusLabel, formatLabels, seriesKindLabels } from './labels.ts';
import { compactText, metadataSentence } from './search-metadata.ts';
import { isMadridMunicipality, normalizeText } from '../domain/normalize.ts';
import { eventComposerNames } from '../domain/repertoire.ts';

const EVENT_INDEX_GRACE_DAYS = 30;

function hasMusicalDetails({ event }: ResolvedEvent): boolean {
  return event.works.length > 0 || event.performers.length > 0 || event.composers.length > 0;
}

/** Keep a scheduled event in the sitemap through the local day of its final performance. */
export function isEventSitemapEligible(resolved: ResolvedEvent, now: Date): boolean {
  const { event } = resolved;
  if (event.status !== 'scheduled' || !hasMusicalDetails(resolved)) return false;
  const today = madridToday(now);
  return event.occurrences.some(({ date, status }) => status === 'scheduled' && date >= today);
}

/** Keep musical details and timely cancellation or postponement notices indexable. */
export function isEventIndexable(resolved: ResolvedEvent, now: Date): boolean {
  if (!hasMusicalDetails(resolved)) return false;
  const { event } = resolved;
  const cutoff = shiftIsoDate(madridToday(now), -EVENT_INDEX_GRACE_DAYS);
  // Cancelled performances cannot extend a scheduled run. For event-wide
  // cancellation or postponement, the original dates anchor the notice.
  return event.occurrences.some(({ date, status }) =>
    (status === 'scheduled' || event.status !== 'scheduled') && date >= cutoff);
}

/** Layout appends the brand. Unique titles retain the established scheme. */
export function eventDocumentTitle(title: string, venueName: string): string {
  const venue = normalizeText(venueName);
  const alreadyNamed = venue && ` ${normalizeText(title)} `.includes(` ${venue} `);
  return alreadyNamed ? title : `${title} · ${venueName}`;
}

/** Same next / last scheduled representation as the practical ficha facts. */
export function relevantOccurrence(resolved: ResolvedEvent, now: Date): Occurrence | undefined {
  const occurrences = resolved.event.occurrences;
  return nextUpcomingOccurrence(occurrences, now)
    ?? occurrences.filter((item) => item.status === 'scheduled')
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')).at(-1)
    ?? [...occurrences].sort((a, b) => compareDateTime(a.date, a.time, b.date, b.time)).at(-1);
}

const shortDateFormatter = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric',
});

function shortDate(date: string): string {
  return shortDateFormatter.format(new Date(`${date}T12:00:00Z`));
}

/** Only actual collisions between canonical pages receive factual qualifiers. */
export function buildEventDocumentTitles(events: readonly ResolvedEvent[], now: Date): Map<string, string> {
  const qualifiers = new Map<string, string[]>();
  const baseTitles = new Map(events.map(({ event, rootVenue }) => [
    event.id, eventDocumentTitle(event.title, rootVenue.name),
  ]));
  const titleOf = ({ event }: ResolvedEvent) =>
    [baseTitles.get(event.id)!, ...(qualifiers.get(event.id) ?? [])].join(' · ');
  const stages: ((item: ResolvedEvent) => string | undefined)[] = [
    (item) => { const occurrence = relevantOccurrence(item, now); return occurrence && shortDate(occurrence.date); },
    (item) => relevantOccurrence(item, now)?.time ?? undefined,
    (item) => item.spaceName ?? undefined,
    (item) => item.event.composers.map((composer) => composer.name).join(', '),
    (item) => item.event.works.map((work) => work.title).join('; '),
    (item) => item.event.performers.map((performer) => performer.name).join(', '),
    (item) => item.series?.name,
    (item) => [...item.event.occurrences]
      .sort((a, b) => compareDateTime(a.date, a.time, b.date, b.time))
      .map((occurrence) => `${shortDate(occurrence.date)}${occurrence.time ? ` ${occurrence.time}` : ''}`)
      .join('; '),
  ];
  for (const [stage, factOf] of stages.entries()) {
    const groups = new Map<string, ResolvedEvent[]>();
    for (const item of events) {
      const title = titleOf(item);
      groups.set(title, [...(groups.get(title) ?? []), item]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      if (stage > 0 && new Set(group.map(factOf)).size < 2) continue;
      for (const item of group) {
        const fact = factOf(item);
        if (fact) qualifiers.set(item.event.id, [...(qualifiers.get(item.event.id) ?? []), fact]);
      }
    }
  }
  // Identical public facts cannot be disambiguated honestly with technical IDs.
  return new Map(events.map((item) => [item.event.id, titleOf(item)]));
}

export const EVENT_DESCRIPTION_MAX_LENGTH = 160;

/** Whole-name matching avoids casing, accents and partial-word false positives. */
function mentions(text: string, name: string): boolean {
  const normalized = normalizeText(name);
  return Boolean(normalized) && ` ${normalizeText(text)} `.includes(` ${normalized} `);
}

/** Keep practical facts and the concert identity ahead of optional musical context. */
export function buildEventDescription(resolved: ResolvedEvent, occurrence?: Occurrence): string {
  const { event, rootVenue, series } = resolved;
  const status = event.status === 'scheduled'
    ? (occurrence?.status === 'cancelled' ? 'Función cancelada.' : '')
    : `${eventStatusLabel(event.status)}.`;
  const access = event.access === 'free' ? 'Entrada gratuita.' : '';
  const date = occurrence ? shortDate(occurrence.date) : '';
  const when = date && occurrence?.time ? `${date}, ${occurrence.time}` : date;
  const place = isMadridMunicipality(rootVenue.municipality)
    ? rootVenue.name : `${rootVenue.name}, ${rootVenue.municipality}`;
  const format = event.formats[0] ? metadataSentence(formatLabels[event.formats[0]]) : '';
  const compose = (title: string, location: string) => [
    status, access, metadataSentence(title),
    metadataSentence([when, location].filter(Boolean).join(' · ')), format,
  ].filter(Boolean);
  let title = event.title.trim();
  let location = place;
  if (compose(title, location).join(' ').length > EVENT_DESCRIPTION_MAX_LENGTH) {
    // Only compact the core if the full facts do not fit; never truncate optional names.
    location = compactText(place, 56);
    const available = EVENT_DESCRIPTION_MAX_LENGTH - compose('', location).join(' ').length - 2;
    if (available < Math.min(title.length, 40)) {
      location = compactText(place, Math.max(12, 56 - (Math.min(title.length, 40) - available)));
    }
    const titleBudget = EVENT_DESCRIPTION_MAX_LENGTH - compose('', location).join(' ').length - 2;
    title = compactText(title, titleBudget);
  }
  const parts = compose(title, location);
  const remaining = () => EVENT_DESCRIPTION_MAX_LENGTH - parts.join(' ').length - 1;
  const add = (value: string) => {
    const sentence = metadataSentence(value);
    if (!sentence || sentence.length > remaining()) return false;
    parts.push(sentence);
    return true;
  };

  const named = [event.title, place];
  const isNew = (name: string) => !named.some((text) => mentions(text, name));
  const composers = eventComposerNames(event);
  const composer = composers.find((name) => isNew(name) && metadataSentence(`Música de ${name}`).length <= remaining());
  if (composer) named.push(composer);

  // Reserve the first composer before choosing a performer, then extend the
  // composer list only when both kinds of information still fit.
  const composerSentence = composer ? metadataSentence(`Música de ${composer}`) : '';
  const performer = event.performers.find(({ name }) => isNew(name)
    && metadataSentence(`Con ${name}`).length + (composerSentence ? composerSentence.length + 1 : 0) <= remaining());
  if (performer && add(`Con ${performer.name}`)) named.push(performer.name);
  if (composer) {
    const second = composers.find((name) => isNew(name)
      && metadataSentence(`Música de ${composer} y ${name}`).length <= remaining());
    if (second) {
      add(`Música de ${composer} y ${second}`);
      named.push(second);
    } else {
      add(composerSentence);
    }
  }
  const work = event.works.find(({ title }) => isNew(title)
    && metadataSentence(`Programa: ${title}`).length <= remaining());
  if (work && add(`Programa: ${work.title}`)) named.push(work.title);
  if (series && isNew(series.name)) {
    const kind = seriesKindLabels[series.kind];
    add(mentions(series.name, kind) ? series.name : `${kind}: ${series.name}`);
  }
  return parts.join(' ');
}
