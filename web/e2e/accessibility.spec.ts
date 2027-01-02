import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import {
  choosePart,
  choosePoint,
  done,
  draw,
  goOnAt,
  goTo,
  openMenu,
  openSettings,
  openShare,
  openYarn,
  picturesDrawn,
  placeBy,
  setStep,
  settled,
  startCrocheting,
  startWith,
  startWithWalledHat,
  test,
  toStart,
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
    await picturesDrawn(page);
    await check('no objects');
    await page.goto('/#/new/drawing');
    await expect(page.locator('.grid')).toBeAttached();
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    await check('a new object');
    await startWithWalledHat(page);
    await check('the whole object');
    await openYarn(page);
    await check('the yarn');
    await draw(page);
    await page.getByRole('radio', { name: 'Above' }).check();
    await check('from above');
    await page.getByRole('radio', { name: 'Front' }).check();
    await choosePoint(page, 6);
    await check('a point');
    await choosePart(page, 'Brim');
    await type(page, 'Square', '20');
    await type(page, 'Length', '1');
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
    await placeBy(page, 'Where needed');
    await goTo(page, 'Crochet');
    await settled(page);
    await page.locator('.lines').getByRole('option').nth(12).click();
    await check('a place in the pattern');
    await setStep(page, 'One round');
    await check('the pattern split by round');
    await openShare(page);
    await check('what can be shared');
    await startWith(page, 'Cone');
    await toStart(page);
    await picturesDrawn(page);
    await check('objects');
    await openMenu(page, 'Walled hat');
    await check('the menu of an object');
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await check('a deleted object');
  });

  test(`nor is one while crocheting in ${colorScheme} colours`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    const check = checking(page);
    await startWithWalledHat(page);
    await goTo(page, 'Crochet');
    await check('before the start');
    await startCrocheting(page);
    await goOnAt(page, 'INC');
    await check('a step');
    await page.locator('.lines').getByRole('option').nth(9).click();
    await check('another step');
    await page.getByRole('button', { name: 'Back to my step' }).click();
    await setStep(page, 'One round');
    await check('a round');
    await goTo(page, 'Design');
    await page
      .locator('.parts')
      .getByRole('button', { name: /^Antenna/ })
      .click();
    await check('a part that is begun');
    await page.locator('.parts').getByRole('button', { name: /^Brim/ }).click();
    await type(page, 'Around its end', '68');
    await settled(page);
    await check('a change ahead');
    await type(page, 'Length', '1');
    await expect(page.locator('.findings')).toContainText('Not enough fabric');
    await goTo(page, 'Crochet');
    await expect(page.getByText('cannot be crocheted')).toBeVisible();
    await check('a shape that cannot be crocheted');
    await page.setViewportSize({ width: 390, height: 844 });
    await done(page).click();
    await check('on a phone');
  });
}
