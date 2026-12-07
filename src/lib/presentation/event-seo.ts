import { compareDateTime, madridToday, nextUpcomingOccurrence, shiftIsoDate } from '../domain/dates.ts';
import type { ResolvedEvent } from '../domain/resolve.ts';
import type { Occurrence } from '../schemas/event.ts';
import { eventStatusLabel, formatLabels, seriesKindLabels } from './labels.ts';
import { pageDocumentTitle } from './constants.ts';
import { compactText, DOCUMENT_TITLE_TARGET, selectCompactTitles } from './search-metadata.ts';
import { isMadridMunicipality } from '../domain/normalize.ts';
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
  return title.includes(venueName) ? title : `${title} · ${venueName}`;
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
  const titleOf = (item: ResolvedEvent) => {
    const facts = qualifiers.get(item.event.id) ?? [];
    if (facts.length === 0) return eventDocumentTitle(item.event.title, item.rootVenue.name);
    return item.event.title.includes(item.rootVenue.name)
      ? [item.event.title, ...facts].join(' · ')
      : [item.event.title, ...facts, item.rootVenue.name].join(' · ');
  };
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
  const titles = new Map(events.map((item) => {
    const full = titleOf(item);
    const facts = qualifiers.get(item.event.id) ?? [];
    return [item.event.id, { full, compact: compactEventTitle(item.event.title, facts, full) }];
  }));
  return selectCompactTitles(titles);
}

function compactEventTitle(title: string, facts: string[], full: string): string {
  if (pageDocumentTitle(full).length <= DOCUMENT_TITLE_TARGET) return full;
  const suffix = facts.length > 0 ? ` · ${facts.join(' · ')}` : '';
  const remaining = DOCUMENT_TITLE_TARGET - pageDocumentTitle(suffix).length;
  // When the distinguishing facts are long, preserve a readable title and those facts.
  return remaining >= 18 ? `${compactText(title, remaining)}${suffix}` : `${title}${suffix}`;
}

export const EVENT_DESCRIPTION_MAX_LENGTH = 160;

/** Lead with access, date, place and format. Keep names and programme facts whole. */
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
  const format = event.formats[0] ? `${formatLabels[event.formats[0]]}.` : '';
  const parts = [status, access, [when, compactText(place, 56)].filter(Boolean).join(' · ') + '.', format]
    .filter(Boolean);
  const remaining = () => EVENT_DESCRIPTION_MAX_LENGTH - parts.join(' ').length - 1;
  const add = (value: string) => {
    if (!value) return;
    const sentence = /[.!?…]$/u.test(value) ? value : `${value}.`;
    if (sentence.length <= remaining()) parts.push(sentence);
  };
  const titleReserve = Math.min(event.title.length, 24) + 2;
  const titleStart = event.title.slice(0, titleReserve - 2);
  const composers = eventComposerNames(event).filter((name) => !titleStart.includes(name));
  const performer = event.performers.find(({ name }) =>
    !titleStart.includes(name) && name.length + titleReserve + 1 <= remaining());
  for (const name of new Set([composers[0], performer?.name, composers[1]])) {
    if (name && name.length + titleReserve + 1 <= remaining()) add(name);
  }
  add(compactText(event.title, remaining() - 1));
  const work = event.works.find(({ title }) => !event.title.includes(title) && title.length + 11 <= remaining());
  if (work) add(`Programa: ${work.title}`);
  if (series && !event.title.includes(series.name)) {
    const kind = seriesKindLabels[series.kind];
    add(series.name.startsWith(`${kind} `) ? series.name : `${kind}: ${series.name}`);
  }
  return parts.join(' ');
}
