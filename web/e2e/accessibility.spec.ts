import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import {
  choosePoint,
  compared,
  done,
  draw,
  goOnAt,
  goTo,
  openMenu,
  placeBy,
  settled,
  startCrocheting,
  startWith,
  test,
  type,
} from './helpers.ts';

const checking = (page: Page) => async (where: string) => {
  // Colours fade over for a moment.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
    where,
  ).toEqual([]);
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no accessibility rule is broken in ${colorScheme} colours`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    const check = checking(page);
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
    await page.getByRole('button', { name: 'Drawn shape' }).click();
    await page.getByRole('button', { name: 'Cut open' }).click();
    await page.getByRole('button', { name: 'Up to here' }).click();
    await page.getByRole('checkbox', { name: 'Split by round' }).check();
    await check('a cut, and the pattern split by round');
    await page.getByRole('button', { name: 'How to read it' }).click();
    await check('how to read the pattern');
    await page.getByRole('button', { name: 'Compare' }).click();
    await check('the two patterns compared');
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^Mushroom hat/ })).toBeVisible();
    await check('objects');
    await openMenu(page, 'Mushroom hat');
    await check('the menu of an object');
  });

  test(`nor is one while crocheting in ${colorScheme} colours`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    const check = checking(page);
    await startWith(page, 'Vase');
    await goTo(page, 'Crochet');
    await check('before the start');
    await startCrocheting(page);
    await goOnAt(page, 'INC');
    await check('a step');
    await page.locator('.lines').getByRole('option').nth(9).click();
    await check('another stitch');
    await page.getByRole('button', { name: 'Count', exact: true }).click();
    await check('a count');
    await goTo(page, 'Shape');
    await page
      .locator('.parts')
      .getByRole('button', { name: /^Bottom/ })
      .click();
    await check('a part that is begun');
    await page.locator('.parts').getByRole('button', { name: /^Neck/ }).click();
    await type(page, 'Around', '20');
    await settled(page);
    await check('a change ahead');
    await goTo(page, 'Crochet');
    await expect(page.getByText('stitches stay')).toBeVisible();
    await check('another plan');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Use the new plan' }).click();
    await done(page).click();
    await check('on a phone');
  });
}
