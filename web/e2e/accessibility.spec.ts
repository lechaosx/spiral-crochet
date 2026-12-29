import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choosePoint, startWith, type } from './helpers.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no accessibility rule is broken in ${colorScheme} colours`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
    };
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Start something new' })).toBeVisible();
    await check();
    await startWith(page, 'Mushroom hat');
    await check();
    await type(page, 'Stitch', '500');
    await page.getByRole('radio', { name: 'Difference' }).check();
    await page.getByRole('combobox', { name: 'Cut open' }).selectOption('Cut across');
    await check();
    await choosePoint(page, 6);
    for (const summary of await page.locator('.fields summary').all()) await summary.click();
    await type(page, 'Lobes', '20');
    await type(page, 'Distance from point 5', '1');
    await expect(page.getByText('Not enough fabric').first()).toBeVisible();
    // Colours fade over for a moment.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    await check();
  });
}
