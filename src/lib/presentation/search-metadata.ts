import { pageDocumentTitle } from './constants.ts';

export const DOCUMENT_TITLE_TARGET = 65;

/** Shorten plain text at a word boundary when possible. */
export function compactText(value: string, limit: number): string {
  const text = value.trim().replace(/\s+/g, ' ');
  if (text.length <= limit) return text;
  if (limit <= 1) return '…';
  const prefix = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/u, '');
  const boundary = prefix.lastIndexOf(' ');
  return `${(boundary > limit / 2 ? prefix.slice(0, boundary) : prefix).trimEnd()}…`;
}

/** Keep full factual titles where shortening makes two rendered titles ambiguous. */
export function selectCompactTitles(titles: Map<string, { full: string; compact: string }>): Map<string, string> {
  const fullTitles = new Set([...titles.values()].map(({ full }) => pageDocumentTitle(full)));
  const compactCounts = new Map<string, number>();
  for (const { compact } of titles.values()) {
    const title = pageDocumentTitle(compact);
    compactCounts.set(title, (compactCounts.get(title) ?? 0) + 1);
  }
  return new Map([...titles].map(([id, { full, compact }]) => {
    const title = pageDocumentTitle(compact);
    const canShorten = compactCounts.get(title) === 1 && !fullTitles.has(title);
    return [id, canShorten ? compact : full];
  }));
}
