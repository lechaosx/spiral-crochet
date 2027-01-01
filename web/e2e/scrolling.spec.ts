import { expect, type Page } from '@playwright/test';
import {
  choosePart,
  chooseStitch,
  details,
  draw,
  goTo,
  openRest,
  openSetting,
  openSettings,
  openShare,
  openStart,
  settled,
  splitByRound,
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

test('nothing scrolls sideways, whatever is opened', async ({ page }) => {
  test.slow();
  for (const [width, height] of SIZES) {
    const check = async (what: string) =>
      expect.soft(await sideways(page), `${what} at ${width} × ${height}`).toEqual([]);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await check('the first page');
    await openSettings(page);
    await check('the settings');
    await page.keyboard.press('Escape');

    await startWith(page, 'Vase');
    await check('the whole object');
    await openShare(page);
    await check('what can be shared');
    await page.keyboard.press('Escape');
    for (const setting of ['Yarn and stitch', 'Increases'] as const) {
      await openSetting(page, setting);
      await check(setting);
    }
    await choosePart(page, 'Neck');
    for (const isDrawing of [false, true]) {
      if (isDrawing) await draw(page);
      for (const name of ['Start', 'Neck']) {
        await (name === 'Start' ? openStart(page, 'Bottom') : choosePart(page, name));
        for (const title of ['Extra fabric', 'Outline', 'Sideways shift'] as const) {
          await openRest(page, title);
        }
        await check(`${name}, ${isDrawing ? 'drawn' : 'on the object'}`);
      }
    }
    await page.getByRole('button', { name: 'Done' }).click();

    await goTo(page, 'Crochet');
    await settled(page);
    await chooseStitch(page, 700);
    await check('the pattern');
    const place = page.locator('.place-card');
    if (await place.isVisible()) await place.click();
    await expect(details(page)).toBeVisible();
    await check('a stitch');
    await page.keyboard.press('Escape');
    await splitByRound(page);
    await check('the pattern split by round');
    await splitByRound(page, false);
    await startCrocheting(page);
    await check('a step');
    await goTo(page, 'Design');
    await choosePart(page, 'Neck');
    await type(page, 'Around', '20');
    await settled(page);
    await check('a change ahead');
    await goTo(page, 'Crochet');
    await expect(page.getByRole('button', { name: 'Use the new plan' })).toBeEnabled();
    await check('a new plan');
  }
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
