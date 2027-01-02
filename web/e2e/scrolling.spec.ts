import { expect, type Page } from '@playwright/test';
import {
  choosePart,
  choosePoint,
  details,
  draw,
  goTo,
  openSettings,
  openShare,
  openYarn,
  setStep,
  settled,
  startCrocheting,
  startWith,
  test,
  toWhole,
  type,
} from './helpers.ts';

// They take room of what they scroll, and Playwright leaves them out otherwise.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const SIZES = [
  ...[
    [1440, 900],
    [1280, 560],
    [1024, 768],
    [768, 1024],
  ],
  ...[
    [600, 440],
    [844, 390],
    [390, 844],
    [320, 568],
  ],
] as const;

/** What can be scrolled sideways. */
const sideways = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((one) => one.checkVisibility() && one.scrollWidth > one.clientWidth)
      .filter(
        (one) =>
          one === document.documentElement || /auto|scroll/.test(getComputedStyle(one).overflowX),
      )
      .map((one) => `${one.tagName}.${one.className} ${one.scrollWidth} > ${one.clientWidth}`),
  );

async function expectNothingSideways(page: Page, sizes: readonly (readonly [number, number])[]) {
  for (const [width, height] of sizes) {
    const check = async (what: string) =>
      expect.soft(await sideways(page), `${what} at ${width} × ${height}`).toEqual([]);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await check('the first page');
    await openSettings(page);
    await check('the settings');
    await page.keyboard.press('Escape');

    await page.goto('/#/new');
    await check('the shapes');
    await startWith(page, 'Vase');
    await check('the whole object');
    await openShare(page);
    await check('what can be shared');
    await page.keyboard.press('Escape');
    await openYarn(page);
    await check('the yarn');
    await choosePart(page, 'Neck');
    for (const isDrawing of [false, true]) {
      if (isDrawing) await draw(page);
      await choosePart(page, 'Neck');
      await check(`a part, ${isDrawing ? 'drawn' : 'on the object'}`);
    }
    for (const point of [1, 4]) {
      await choosePoint(page, point);
      await check(`point ${point}`);
    }
    await page.getByRole('radio', { name: 'Above' }).check();
    await check('from above');
    await page.getByRole('button', { name: 'Done' }).click();

    await goTo(page, 'Crochet');
    await settled(page);
    await page.locator('.lines').getByRole('option').nth(12).click();
    await expect(details(page)).toBeVisible();
    await check('the pattern');
    await page.keyboard.press('Escape');
    await setStep(page, 'One round');
    await check('the pattern split by round');
    await startCrocheting(page);
    await check('a round');
    await setStep(page, '50 st');
    await check('a step');
    await goTo(page, 'Design');
    await choosePart(page, 'Neck');
    await type(page, 'Around its end', '20');
    await settled(page);
    await check('a change ahead');
  }
}

test('nothing scrolls sideways, whatever is opened', async ({ page }) => {
  test.slow();
  await expectNothingSideways(page, SIZES);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('nothing scrolls sideways either, where panels stand beside the object', async ({
    page,
  }) => {
    test.slow();
    await expectNothingSideways(page, [
      [768, 1024],
      [740, 360],
    ]);
  });
});

test('what is in a panel keeps its width when a scroll bar comes', async ({ page }) => {
  await startWith(page, 'Vase');
  const widthOf = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => element.getBoundingClientRect().width);
  const places: Record<string, () => Promise<unknown>> = {
    '.panel .field': () => choosePart(page, 'Neck'),
    '.parts li': () => toWhole(page),
    '.lines [role="option"]': () => goTo(page, 'Crochet'),
    '.accept button': () => goTo(page, 'Crochet'),
  };
  for (const [selector, open] of Object.entries(places)) {
    await open();
    await page.setViewportSize({ width: 1280, height: 1400 });
    const before = await widthOf(selector);
    await page.setViewportSize({ width: 1280, height: 490 });
    expect(await widthOf(selector), selector).toBe(before);
    await goTo(page, 'Design');
  }
});
