import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choosePoint, draw, goTo, settled, startWith, type } from './helpers.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no accessibility rule is broken in ${colorScheme} colours`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    const check = async (where: string) => {
      // Colours fade over for a moment.
      await page.evaluate(() =>
        Promise.allSettled(document.getAnimations().map((a) => a.finished)),
      );
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
        where,
      ).toEqual([]);
    };
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Start something new' })).toBeVisible();
    await check('no objects');
    await page.goto('/#/new');
    await expect(page.locator('.grid')).toBeAttached();
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    await check('a new object');
    await startWith(page, 'Mushroom hat');
    await check('the whole object');
    await page.locator('.yarn').click();
    await check('the yarn');
    await draw(page);
    await page.getByRole('radio', { name: 'Above' }).check();
    await check('from above');
    await page.getByRole('radio', { name: 'Front' }).check();
    await choosePoint(page, 6);
    for (const summary of await page.locator('.panel summary').all()) await summary.click();
    await type(page, 'Lobes', '20');
    await type(page, 'Along the fabric', '1');
    await expect(page.locator('.findings')).toContainText('Not enough fabric');
    await settled(page);
    await check('a shape that cannot be made');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await goTo(page, 'Stitches');
    await type(page, 'Stitch', '500');
    await page.getByRole('radio', { name: 'Difference' }).check();
    await page.getByRole('combobox', { name: 'Cut open' }).selectOption('Cut across');
    await check('stitches');
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^Mushroom hat/ })).toBeVisible();
    await check('objects');
  });
}
