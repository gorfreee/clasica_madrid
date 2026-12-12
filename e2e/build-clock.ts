import { readFileSync } from 'node:fs';
import type { Clock } from '../src/lib/domain/dates.ts';

// Static expectations must use the cutoff of the actual dist/ under test.
// Browser interactions continue to use their own clock.
function readCutoff(): number {
  const html = readFileSync('dist/_agenda/completa/index.html', 'utf8');
  const timestamp = Date.parse(html.match(/data-catalog-as-of="([^"]+)"/)?.[1] ?? '');
  if (!Number.isFinite(timestamp)) throw new Error('Falta la fecha de generación de la agenda');
  return timestamp;
}

let cutoff: number | undefined;
export const buildClock: Clock = {
  now: () => new Date(cutoff ??= readCutoff()),
};
