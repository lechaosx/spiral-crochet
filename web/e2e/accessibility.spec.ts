import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import {
  choosePoint,
  compared,
  draw,
  goTo,
  placeBy,
  settled,
  startWith,
  test,
  type,
} from './helpers.ts';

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
    await compared(page);
    await check('a stitch');
    await placeBy(page, 'Even rounds');
    await page.keyboard.press('Escape');
    await check('all stitches, in even rounds');
    await type(page, 'Stitch', '500');
    await page.getByRole('radio', { name: 'Off the shape' }).check();
    await page.getByRole('button', { name: 'Cut open' }).click();
    await page.getByRole('button', { name: 'Up to here' }).click();
    await page.getByRole('checkbox', { name: 'Split by round' }).check();
    await page.getByText('How to read it').click();
    await check('a cut, and the pattern split by round');
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^Mushroom hat/ })).toBeVisible();
    await check('objects');
  });
}
