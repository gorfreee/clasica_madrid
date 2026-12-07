import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { BRAND_BLUE, SITE_BACKGROUND } from '../src/lib/presentation/constants.ts';

it('mantiene los colores del manifest alineados con los metadatos de marca', () => {
  const manifest = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'public/site.webmanifest'), 'utf8'));
  expect(manifest.theme_color).toBe(BRAND_BLUE);
  expect(manifest.background_color).toBe(SITE_BACKGROUND);
});
