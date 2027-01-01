import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import {
  choosePoint,
  chooseStitch,
  done,
  draw,
  goOnAt,
  goTo,
  openMenu,
  openRest,
  openSetting,
  openSettings,
  openShare,
  placeBy,
  settled,
  splitByRound,
  startCrocheting,
  startWith,
  startWithWalledHat,
  stopped,
  test,
  toWhole,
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
    await startWithWalledHat(page);
    await check('the whole object');
    await openSetting(page, 'Yarn and stitch');
    await check('the yarn');
    await draw(page);
    await page.getByRole('radio', { name: 'Above' }).check();
    await check('from above');
    await page.getByRole('radio', { name: 'Front' }).check();
    await choosePoint(page, 6);
    for (const title of ['Extra fabric', 'Outline', 'Sideways shift'] as const) {
      await openRest(page, title);
    }
    await type(page, 'Square', '20');
    await type(page, 'Along the fabric', '1');
    await expect(page.locator('.findings')).toContainText('Not enough fabric');
    await settled(page);
    await check('a shape that cannot be made');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.getByRole('button', { name: 'Done' }).click();
    await toWhole(page);
    await openSettings(page);
    await check('the settings');
    await page.keyboard.press('Escape');
    await placeBy(page, 'Even rounds');
    await check('increases in even rounds');
    await placeBy(page, 'Stitch by stitch');
    await goTo(page, 'Crochet');
    await settled(page);
    await chooseStitch(page, 500);
    await check('a place in the pattern');
    await splitByRound(page);
    await check('the pattern split by round');
    await openShare(page);
    await check('what can be shared');
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^Walled hat/ })).toBeVisible();
    await check('objects');
    await openMenu(page, 'Walled hat');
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
    await page.getByRole('button', { name: 'Back to my stitch' }).click();
    while (!(await stopped(page).isVisible())) await done(page).click();
    await stopped(page).click();
    await check('a place within a step');
    await goTo(page, 'Design');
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
