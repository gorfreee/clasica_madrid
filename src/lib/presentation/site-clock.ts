import { systemClock, type Clock } from '../domain/dates.ts';

// Astro's config and the prerender bundle run in different module graphs.
// Vite supplies the same instant to every static route. Dev and clients stay live.
declare const __CATALOG_BUILD_TIME__: number;

export const siteClock: Clock = import.meta.env?.PROD && import.meta.env.SSR
  ? { now: () => new Date(__CATALOG_BUILD_TIME__) }
  : systemClock;
