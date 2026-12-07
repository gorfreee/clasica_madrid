import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { occurrenceCountLabel } from '../src/lib/presentation/labels.ts';

function visibleOccurrences(page: Page) {
  return page.locator('[data-agenda-list] [data-occurrence-id]').filter({ visible: true });
}

function occurrenceIds(html: string): string[] {
  return [...html.matchAll(/data-occurrence-id="([^"]+)"/g)].map((match) => match[1] ?? '');
}

function extraFreeOccurrenceIds(): string[] {
  const initialIds = new Set(occurrenceIds(readFileSync('dist/index.html', 'utf8')));
  const fullHtml = readFileSync('dist/_agenda/completa/index.html', 'utf8');
  const fullJson = fullHtml.match(/id="agenda-filter-data"[^>]*>(.*?)<\/script>/)?.[1] ?? '[]';
  const items = JSON.parse(fullJson) as { occurrenceId?: string; access?: string }[];
  return items
    .filter((item) => item.access === 'free' && item.occurrenceId && !initialIds.has(item.occurrenceId))
    .map((item) => item.occurrenceId as string);
}

const VIEWPORTS = [
  { name: 'escritorio', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'móvil', width: 390, height: 844 },
] as const;

function toggle(page: Page) {
  return page.locator('[data-advanced-filters-toggle]');
}

function panel(page: Page) {
  return page.locator('[data-advanced-filters-panel]');
}

function applyInPanel(page: Page) {
  return panel(page).getByRole('button', { name: 'Aplicar filtros' });
}

test.describe('filtros avanzados de la agenda', () => {
  test('el panel empieza cerrado y el botón controla visibilidad y aria-expanded', async ({ page }) => {
    await page.goto('/');
    const button = toggle(page);
    const advanced = panel(page);

    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName('Filtros');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toHaveAttribute('aria-controls', 'agenda-advanced-filters');
    await expect(advanced).toBeHidden();
    await expect(page.locator('[data-advanced-filters-panel] input[name="from"]')).toBeHidden();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(advanced).toBeVisible();
    await expect(page.locator('[data-advanced-filters-panel] input[name="from"]')).toBeVisible();
    await expect(applyInPanel(page)).toBeVisible();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(advanced).toBeHidden();
    await expect(page.locator('[data-advanced-filters-panel] input[name="from"]')).toBeHidden();
  });

  test('el botón es operable por teclado y el panel oculto no recibe foco', async ({ page }) => {
    await page.goto('/');
    const button = toggle(page);
    await button.focus();
    await expect(button).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();

    await page.locator('[data-advanced-filters-panel] input[name="from"]').focus();
    await expect(page.locator('[data-advanced-filters-panel] input[name="from"]')).toBeFocused();

    await button.focus();
    await page.keyboard.press('Space');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('[data-advanced-filters-panel] input[name="from"]')).toBeHidden();
  });

  test('aplicar un filtro desde el panel actualiza la agenda', async ({ page }) => {
    await page.goto('/');
    await expect(visibleOccurrences(page).first()).toBeVisible();

    await toggle(page).click();
    await expect(panel(page)).toBeVisible();
    await page.locator('[data-advanced-filters-panel] select[name="access"]').selectOption('free');
    await applyInPanel(page).click();

    await expect(page).toHaveURL(/access=free/);
    await expect(page.locator('[data-agenda-filters] select[name="access"]')).toHaveValue('free');
    await expect(page.locator('[data-agenda-shortcut="free"]')).toHaveAccessibleDescription(/^Filtro activo\./);
    await expect(page.locator('[data-clear-filters]')).toBeVisible();
    await expect(page.locator('[data-active-filters] [data-remove-filter="access"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mostrar todos' })).toBeHidden();
    await expect(page.locator('[data-agenda-root][data-agenda-complete]')).toHaveCount(1);
    await expect(page.locator('[data-no-results]')).toBeHidden();

    const filtered = visibleOccurrences(page);
    await expect(filtered.first()).toBeVisible();
    const filteredCount = await filtered.count();
    expect(filteredCount).toBeGreaterThan(0);
    await expect(page.locator('[data-result-count]')).toHaveText(occurrenceCountLabel(filteredCount));
    await expect(page.locator('[data-result-count]')).toBeVisible();

    const sample = Math.min(filteredCount, 8);
    for (let index = 0; index < sample; index += 1) {
      await expect(filtered.nth(index).getByText('Gratis', { exact: true })).toBeVisible();
    }
  });

  test('un filtro puede mostrar más representaciones que el recorte inicial de la home', async ({
    page,
  }) => {
    const extraFreeIds = extraFreeOccurrenceIds();
    test.skip(
      extraFreeIds.length === 0,
      'el catálogo no tiene coincidencias gratuitas posteriores al recorte inicial',
    );

    await page.goto('/');
    await expect(page.locator(`[data-occurrence-id="${extraFreeIds[0]}"]`)).toHaveCount(0);

    await toggle(page).click();
    await page.locator('[data-advanced-filters-panel] select[name="access"]').selectOption('free');
    await applyInPanel(page).click();

    await expect(page).toHaveURL(/access=free/);
    await expect(page.locator('[data-agenda-root][data-agenda-complete]')).toHaveCount(1);
    for (const id of extraFreeIds.slice(0, 3)) {
      await expect(page.locator(`[data-occurrence-id="${id}"]`)).toBeVisible();
    }

    const filteredCount = await visibleOccurrences(page).count();
    expect(filteredCount).toBeGreaterThan(0);
    await expect(page.locator('[data-result-count]')).toHaveText(occurrenceCountLabel(filteredCount));
    // Extra matches after the cutoff are included on purpose. The filtered
    // visible set is not bounded by the truncated home list and can exceed it.
    expect(filteredCount).toBeGreaterThanOrEqual(extraFreeIds.length);
  });

  test('los filtros abiertos no provocan desbordamiento en móvil ni escritorio', async ({ page }) => {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/');
      await toggle(page).click();
      await expect(panel(page)).toBeVisible();
      await expect(applyInPanel(page)).toBeVisible();
      const widths = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(widths.scroll, viewport.name).toBe(widths.client);
    }
  });
});

test.describe('táctil', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('los filtros y atajos responden al toque', async ({ page }) => {
    await page.goto('/');
    const media = await page.evaluate(() => ({
      hover: matchMedia('(hover: hover)').matches,
      coarse: matchMedia('(pointer: coarse)').matches,
    }));
    expect(media.hover && !media.coarse).toBe(false);

    const filtersButton = toggle(page);
    const weekend = page.locator('[data-agenda-shortcut="weekend"]');
    await expect(filtersButton).toBeVisible();

    await filtersButton.tap();
    await expect(filtersButton).toHaveAttribute('aria-expanded', 'true');

    await filtersButton.tap();
    await expect(filtersButton).toHaveAttribute('aria-expanded', 'false');

    await weekend.tap();
    await expect(weekend).toHaveAccessibleDescription(/^Filtro activo\./);

    await weekend.tap();
    await expect(weekend).toHaveAccessibleDescription(/^Filtro inactivo\./);
  });
});
