import { expect, type Locator, type Page } from '@playwright/test';
import {
  centreOf,
  choosePart,
  choosePoint,
  chooseStitch,
  controls,
  details,
  done,
  draw,
  expectNoWayBackAtOnce,
  field,
  fillStorage,
  goOnAt,
  goTo,
  menuOf,
  nameField,
  objectShown,
  openDetails,
  openFull,
  openMenu,
  openRest,
  openSetting,
  openSettings,
  openShare,
  openStart,
  patternLines,
  placeBy,
  pointAt,
  seen,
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

type Places = readonly { x: number; y: number }[];

async function fingers(page: Page) {
  const session = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Places) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: [...touchPoints] });
}

test('a shape is dragged by touch and its pattern read on a phone', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  const touch = await fingers(page);
  const at = await pointAt(page, 2);
  await touch('touchStart', [at]);
  for (const x of [10, 20, 30, 40]) await touch('touchMove', [{ x: at.x + x, y: at.y }]);
  await touch('touchEnd', []);
  await settled(page);
  expect(Number(await field(page, 'Across').inputValue())).toBeGreaterThan(11);
  expect(await patternLines(page)).toContain('Begin with');
});

test('a drag that would change what is crocheted leaves a word, clear of the drawing', async ({
  page,
}) => {
  await startWithWalledHat(page);
  const fabric = 'More stitches than lie flat';
  await choosePart(page, 'Crown');
  await openRest(page, 'Extra fabric');
  await type(page, fabric, '50');
  await choosePart(page, 'Cylinder');
  await openFull(page);
  await type(page, fabric, '100');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  const crown = page.locator('.lines [role="group"]').filter({ hasText: 'Crown' });
  await crown.getByRole('option').nth(3).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await goTo(page, 'Design');
  await choosePoint(page, 5);
  const touch = await fingers(page);
  const at = await pointAt(page, 5);
  await touch('touchStart', [at]);
  for (const x of [10, 20, 30]) await touch('touchMove', [{ x: at.x + x, y: at.y }]);
  const refusal = page.getByText('Crown is crocheted, so that was not done');
  await expect(refusal).toBeVisible();
  await touch('touchEnd', []);
  await settled(page);
  await expect(refusal).toBeVisible();
  expect((await refusal.boundingBox())?.height).toBeLessThan(60);
  await page.getByRole('button', { name: 'Show all of it' }).click();
  await expect(refusal).toHaveCount(0);
});

test('a short side is dragged by touch once it is chosen, and its points are still within reach', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await draw(page);
  await page.getByTestId('side-4').focus();
  const touch = await fingers(page);
  const ends = () => Promise.all([4, 5].map((point) => pointAt(page, point)));
  const before = await ends();
  const [, at] = before;
  await touch('touchStart', [at]);
  for (const x of [8, 16, 24]) await touch('touchMove', [{ x: at.x + x, y: at.y }]);
  await touch('touchEnd', []);
  const after = await ends();
  for (const i of [0, 1]) expect(after[i].x - before[i].x).toBeCloseTo(24, 0);
  await expect(page.getByTestId('side-4')).toHaveAttribute('aria-pressed', 'true');

  await page.touchscreen.tap(after[1].x, after[1].y + 6);
  await expect(page.getByTestId('point-5')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('side-4')).toHaveAttribute('aria-pressed', 'false');
});

test('fingers beside the points move and zoom the sheet and leave the shape alone', async ({
  page,
}) => {
  await startWith(page, 'Cone');
  await draw(page);
  const touch = await fingers(page);
  const [top, bottom] = [await pointAt(page, 1), await pointAt(page, 2)];
  // A side is only dragged once it is chosen.
  const middle = { x: (top.x + bottom.x) / 2, y: (top.y + bottom.y) / 2 };
  await touch('touchStart', [middle]);
  for (const x of [10, 20, 30]) await touch('touchMove', [{ x: middle.x + x, y: middle.y }]);
  await touch('touchEnd', []);
  expect((await pointAt(page, 1)).x - top.x).toBeCloseTo(30, 0);

  const spread = async () => (await pointAt(page, 2)).y - (await pointAt(page, 1)).y;
  const before = await spread();
  const { x, y } = (await page.locator('.drawing > svg').boundingBox()) ?? { x: 0, y: 0 };
  const down = (from: number) => ({ x: x + 30, y: y + from });
  await touch('touchStart', [down(60)]);
  await touch('touchStart', [down(60), down(160)]);
  await touch('touchMove', [down(40), down(190)]);
  await touch('touchEnd', []);
  expect((await spread()) / before).toBeCloseTo(1.5, 1);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('a new object is drawn by touch', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'New object' }).tap();
  const sheet = page.locator('.drawing > svg');
  const { width } = (await sheet.boundingBox()) ?? { width: 0 };
  await sheet.tap({ position: { x: width / 2, y: 60 } });
  await sheet.tap({ position: { x: width / 2 + 100, y: 160 } });
  await field(page, 'Length cm').fill('8');
  await page.getByRole('button', { name: 'Add this side' }).tap();
  await expect(page.getByTestId('pen-point')).toHaveCount(3);
  await page.getByRole('button', { name: 'Done' }).tap();
  await settled(page);
  await expect(page.getByTestId('point-3')).toBeVisible();
});

test('nothing sticks out sideways', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await goTo(page, 'Crochet');
  expect(await width()).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await page.goto('/');
  expect(await width()).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
});

test('the drawing is there at every size where the layout changes', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  for (const [width, height] of [
    [863, 360],
    [759, 480],
    [760, 480],
    [759, 479],
    [560, 479],
    [559, 479],
    [940, 479],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    const drawing = await page.locator('.drawing').boundingBox();
    const share = (drawing?.height ?? 0) / height;
    expect(share, `${width} × ${height}`).toBeGreaterThan(0.36);
    expect(drawing?.width, `${width} × ${height}`).toBeGreaterThan(180);
    await expect(page.getByTestId('point-5')).toBeInViewport({ ratio: 0.99 });
    await choosePoint(page, 5);
    await field(page, 'Around').scrollIntoViewIfNeeded();
    // The drawing stays in view while the fields scroll.
    await expect(page.getByTestId('point-5')).toBeInViewport({ ratio: 0.99 });
  }
});

test('all buttons can be pressed on the narrowest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 2);
  for (const name of ['Show all of it', 'Snap', 'Undo', 'Redo', 'Done']) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('button', { name: 'Done' }).click();
  await toWhole(page);
  await nameField(page).fill('Beak');
  await nameField(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'Beak' })).toBeAttached();
  const share = await openShare(page);
  await expect(share.getByRole('button', { name: 'Save a copy' })).toBeInViewport({ ratio: 1 });
});

test('what can be done with an object is in reach on the first page, and nothing lies over it', async ({
  page,
}) => {
  for (const name of ['Cone', 'Vase', 'Ball']) await startWith(page, name);
  await page.goto('/');
  for (const [width, height] of TOUCHED) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('link', { name: 'New object' })).toBeInViewport({ ratio: 1 });
    for (const name of ['Cone', 'Vase', 'Ball']) {
      const menu = menuOf(page, name);
      await menu.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      const isFree = await menu.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return [0.1, 0.9].every((share) =>
          element.contains(document.elementFromPoint(left + width / 2, top + share * height)),
        );
      });
      expect(isFree, `${name}, ${width} × ${height}`).toBe(true);
      await openMenu(page, name);
      for (const action of ['Rename', 'Duplicate', 'Export', 'Delete']) {
        const button = page.getByRole('dialog').getByRole('button', { name: action });
        await expect(button, `${width} × ${height}`).toBeInViewport({ ratio: 1 });
      }
      await page.keyboard.press('Escape');
    }
  }
});

test('a stitch tapped on the object is found in the pattern and back', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  await objectShown(page);
  await page.getByRole('application').tap();
  const line = page.locator('.lines').getByRole('option', { selected: true });
  await expect(line).toBeInViewport();
  await expect((await openDetails(page)).getByText('Worked into')).toBeVisible();
  await expect(page.getByRole('application')).toBeInViewport();
  await page.locator('.place-card').tap();
  await expect(details(page)).toBeHidden();
  await expect(line).toBeInViewport();
});

const TOUCHED = [
  [390, 844],
  [320, 640],
  [844, 390],
  [600, 440],
  [768, 1024],
  [863, 1100],
  [932, 1100],
  [1024, 768],
  [1280, 800],
  [1366, 1024],
] as const;

/** What browsers leave of a phone while their bars show */
const WITH_BARS = [
  [375, 553],
  [360, 560],
  [844, 300],
  [780, 300],
  [740, 331],
  [667, 331],
] as const;

test('numbers can be read and typed at every size of a touch screen', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  await choosePart(page, 'Neck');
  await page.getByRole('radio', { name: 'Round' }).check();
  await openRest(page);
  const details = page.locator('.panel summary');
  await expect(details).toHaveCount(4);
  for (const summary of (await details.all()).slice(1)) await summary.tap();
  await type(page, 'Around', '123.4');
  await type(page, 'Width to depth', '1.25');
  for (const [width, height] of TOUCHED) {
    await page.setViewportSize({ width, height });
    for (const [name, count] of [
      ['Start', 7],
      ['Belly', 8],
      ['Neck', 8],
      ['Yarn and stitch', 3],
    ] as const) {
      if (name === 'Yarn and stitch') {
        await openSetting(page, name);
      } else if (name === 'Start') {
        await openStart(page, 'Bottom');
      } else {
        await choosePart(page, name);
        await expect(details).toHaveCount(4);
      }
      const fields = page.locator('.panel .number input');
      await expect(fields).toHaveCount(count);
      for (const input of await fields.all()) {
        const { room, needed, label } = await input.evaluate((one: HTMLInputElement) => ({
          room: one.clientWidth,
          needed: one.scrollWidth,
          label: one.labels?.[0]?.textContent ?? one.ariaLabel,
        }));
        const what = `${label} in ${name} at ${width} × ${height}`;
        expect(room, what).toBeGreaterThan(44);
        expect(needed, what).toBeLessThanOrEqual(room);
      }
    }
    const [done, bar] = await Promise.all([
      page.getByRole('button', { name: 'Done' }).boundingBox(),
      page.locator('.mode-bar').boundingBox(),
    ]);
    const right = (box: typeof bar) => (box === null ? Number.NaN : box.x + box.width);
    expect(right(done), `Done at ${width} × ${height}`).toBeLessThanOrEqual(right(bar));
  }
});

test('the sizes of a part can be read below the object, and why they cannot be changed', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await choosePart(page, 'Crown');
  await type(page, 'Around', '123.4');
  await settled(page);
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 640 });
    for (const label of ['Around', 'In height']) {
      const isCut = await field(page, label).evaluate((one) => one.scrollWidth > one.clientWidth);
      expect(isCut, `${label} at ${width}`).toBe(false);
    }
  }
  await startCrocheting(page);
  for (let i = 0; i < 3; i++) await done(page).tap();
  await goTo(page, 'Design');
  await choosePart(page, 'Antenna');
  await expect(field(page, 'Around')).toBeDisabled();
  await expect(page.getByText('Crocheted already')).toBeInViewport({ ratio: 1 });
  await openFull(page);
  await expect(page.getByText('Crocheted already')).toHaveCount(1);
});

test('nothing on the picture covers the object of a changed plan, or a size of it', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  for (let i = 0; i < 3; i++) await done(page).tap();
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  await type(page, 'Around', '67');
  await settled(page);
  await toWhole(page);
  const [count, wide] = [page.locator('.stitch-count'), page.locator('.size.wide button')];
  const [notice, high] = [page.locator('.plan-notice'), page.locator('.size.high')];
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [740, 360],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(count).toContainText('stitches stay');
    const places = async () => {
      const [below, label, above, object] = await Promise.all(
        [count, wide, notice, high].map(boxOf),
      );
      return {
        isBeside: below.x + below.width <= label.x || below.y >= label.y + label.height,
        isBelow: above.y + above.height <= object.y,
      };
    };
    await expect.poll(places, `${width} × ${height}`).toEqual({ isBeside: true, isBelow: true });
  }
});

test('the place on the object leads to what there is to know, at every size of a touch screen', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await goTo(page, 'Crochet');
  await settled(page);
  await chooseStitch(page, 3236);
  const place = page.locator('.place-card');
  const object = page.getByRole('application');
  const start = page.getByRole('button', { name: 'Start crocheting' });
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `at ${width} × ${height}`;
    if (await place.isVisible()) {
      await expect(place, at).toHaveText('Brim, round 85');
      expect(await place.evaluate(isWhole), at).toBe(true);
      const before = [await boxOf(place), await boxOf(object), await boxOf(start)];
      // Taps that follow each other as fast as here are a double tap.
      await place.press('Enter');
      await expect(details(page), at).toBeVisible();
      expect([await boxOf(place), await boxOf(object), await boxOf(start)], at).toEqual(before);
    }
    const last = details(page).locator('.facts dd').last();
    await last.scrollIntoViewIfNeeded();
    await expect.poll(() => last.evaluate(isWhole), at).toBe(true);
    if (await place.isVisible()) {
      await place.press('Enter');
      await expect(details(page), at).toBeHidden();
    }
    const length = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(length, `the page ${at}`).toBeLessThanOrEqual(height);
  }
});

/** Whether nothing cuts off or covers a control. */
const isWhole = (control: Element) => {
  const { left, right, top, bottom } = control.getBoundingClientRect();
  return [left + 3, right - 3].every((x) =>
    control.contains(document.elementFromPoint(x, (top + bottom) / 2)),
  );
};

test('nothing in the bar at the top lies over anything else', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  for (const stage of ['Design', 'Crochet'] as const) {
    await goTo(page, stage);
    for (const [width, height] of TOUCHED) {
      await page.setViewportSize({ width, height });
      const covered = await page
        .locator('.top')
        .locator('button, a')
        .evaluateAll((all) =>
          all
            .filter((control) => control.checkVisibility())
            .filter((control) => {
              const { left, right, top, bottom } = control.getBoundingClientRect();
              return [left + 3, right - 3].some(
                (x) => !control.contains(document.elementFromPoint(x, (top + bottom) / 2)),
              );
            })
            .map((control) => control.textContent || control.ariaLabel),
        );
      expect(covered, `${stage} at ${width} × ${height}`).toEqual([]);
    }
  }
});

test('the way to place increases is chosen by touch at every size', async ({ page }) => {
  await startWith(page, 'Ball');
  await openSetting(page, 'Increases');
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `at ${width} × ${height}`;
    for (const way of ['Even rounds', 'Stitch by stitch'] as const) {
      const choice = page.getByRole('radio', { name: way });
      const target = page.locator('label', { has: choice });
      await target.scrollIntoViewIfNeeded();
      const before = await controls(page);
      await expect(choice, at).toBeInViewport({ ratio: 1 });
      expect((await boxOf(target)).height, at).toBeGreaterThanOrEqual(42);
      await target.tap();
      await placeBy(page, way);
      expect(await controls(page), at).toEqual(before);
    }
  }
});

test('the chosen step is seen in the pattern while the bars of the browser show', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await goTo(page, 'Crochet');
  await settled(page);
  const step = page.locator('.lines [aria-current="step"]');
  for (const [width, height] of [...WITH_BARS, [740, 300], [1000, 300]] as const) {
    await page.setViewportSize({ width, height });
    for (const isSplit of [false, true]) {
      await splitByRound(page, isSplit);
      for (const stitch of [2887, 1095]) {
        await chooseStitch(page, stitch);
        // The arrow keys bring into view what the pointer has left where it was.
        await page.keyboard.press('ArrowRight');
        await expect
          .poll(() => seen(step), `${stitch} at ${width} × ${height}`)
          .toBeGreaterThan(0.98);
      }
    }
  }
});

test('what is chosen by touch is large enough for a finger', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  await settled(page);
  const heightOf = async (part: Locator) => (await part.boundingBox())?.height ?? 0;
  for (const one of await page.locator('.lines').getByRole('option').all()) {
    expect(await heightOf(one)).toBeGreaterThanOrEqual(42);
  }
  await chooseStitch(page, 1200);
  for (const name of [/, round \d+$/, 'Show all', 'Settings', 'Share', 'Start crocheting']) {
    const button = page.getByRole('button', { name, exact: true });
    expect(await heightOf(button), `${name}`).toBeGreaterThanOrEqual(42);
  }
  const facts = await openDetails(page);
  for (const one of [
    facts.locator('.link').first(),
    facts.getByRole('button', { name: 'Close' }),
  ]) {
    expect(await heightOf(one)).toBeGreaterThanOrEqual(42);
  }
  const settings = await openSettings(page);
  for (const one of await settings.locator('.check, .options label').all()) {
    expect(await heightOf(one)).toBeGreaterThanOrEqual(42);
  }
});

test('handles are held where they are seen, and so are the points beside them', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await draw(page);
  const touch = await fingers(page);
  const undo = page.getByRole('button', { name: 'Undo' });
  await choosePart(page, 'Rim');
  await page.getByRole('radio', { name: 'Free' }).check();
  await settled(page);
  const drag = async ({ x, y }: { x: number; y: number }) => {
    await touch('touchStart', [{ x, y }]);
    for (const by of [6, 12, 18]) await touch('touchMove', [{ x: x + by, y: y - by }]);
    await touch('touchEnd', []);
  };
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: 'Show all of it' }).tap();
    for (const [index, name] of ['Belly', 'Neck', 'Rim'].entries()) {
      await choosePart(page, name);
      const around = await field(page, 'Around').inputValue();
      const handles = page.locator('.handle');
      await expect(handles).toHaveCount(2);
      for (const id of [`handle-${index + 2}-out`, `handle-${index + 3}-in`]) {
        const before = await centreOf(page, id, 'rect');
        await drag(before);
        await expect
          .poll(async () => {
            const { x, y } = await centreOf(page, id, 'rect');
            return Math.hypot(x - before.x, y - before.y);
          }, `${id} at ${width}`)
          .toBeGreaterThan(5);
        await expect(field(page, 'Around'), id).toHaveValue(around);
        await expect(undo).toBeEnabled();
        await undo.tap();
      }
      await drag(await pointAt(page, index + 3));
      await expect(field(page, 'Around'), name).not.toHaveValue(around);
      await undo.tap();
    }
  }
});

test('what is typed is kept when the object is tapped', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  await choosePart(page, 'Belly');
  await field(page, 'Around').fill('50');
  await page.getByRole('application').tap({ position: { x: 20, y: 20 } });
  await expect(page.getByRole('heading', { name: 'Whole object' })).toBeVisible();
  await choosePart(page, 'Belly');
  await expect(field(page, 'Around')).toHaveValue('50');
});

test('the sign of a problem leads to what it says and what helps', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await type(page, 'Along the fabric', '1');
  const sign = page.locator('.chip');
  await sign.tap();
  await expect(page.locator('.findings .help')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.findings .remedy')).toBeInViewport({ ratio: 1 });
  await toWhole(page);
  await sign.tap();
  await expect(page.locator('.findings .remedy')).toBeInViewport({ ratio: 1 });
});

test('a bar beside the piece of a long run says how far along it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '161\u00a0HDC');
  const step = page.locator('.step');
  const share = () =>
    step.locator('.run').evaluate((run) => {
      const [all, piece] = [run, run.children[0]].map((one) => one.getBoundingClientRect());
      return [piece.left - all.left, piece.right - all.left].map(
        (at) => Math.round((10 * at) / all.width) / 10,
      );
    });
  await expect(step).toContainText('1–50 of 161');
  expect(await share()).toEqual([0, 0.3]);
  await done(page).tap();
  await expect(step).toContainText('51–100 of 161');
  expect(await share()).toEqual([0.3, 0.6]);
  await stopped(page).tap();
  await type(page, 'Made of these 50', '3');
  await stopped(page).tap();
  await expect(step).toContainText('left of 50');
  for (const [width, height] of [[740, 360], ...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const isWhole = await step.locator('small').evaluate((note) => {
      const [row, bar] = [note.closest('.to-do'), note.querySelector('.run')].map((one) =>
        one?.getBoundingClientRect(),
      );
      const { top, bottom } = note.getBoundingClientRect();
      if (!row || !bar) return false;
      const isInside = note.scrollWidth <= note.clientWidth && bar.right <= row.right;
      return isInside && top >= row.top && bottom <= row.bottom;
    });
    expect.soft(isWhole, `${width}x${height}`).toBe(true);
  }
});

test('a problem can be read whole, and fixed', async ({ page }) => {
  await startWithWalledHat(page);
  await objectShown(page);
  await choosePart(page, 'Brim');
  await type(page, 'Along the fabric', '1');
  await openFull(page);
  const findings = page.locator('.findings');
  await expect(findings).toContainText('Not enough fabric');
  for (const [width, height] of [[740, 360], ...TOUCHED]) {
    await page.setViewportSize({ width, height });
    await findings.locator('.help').scrollIntoViewIfNeeded();
    await expect(findings.locator('.help')).toBeInViewport({ ratio: 0.99 });
  }
  await findings.locator('.remedy').tap();
  await expect(findings).not.toContainText('Not enough fabric');
});

test('a size is tapped with a finger, and nothing lies over it', async ({ page }) => {
  await startWith(page, 'Cone');
  await draw(page);
  const tag = page.locator('.drawing').getByRole('button', { name: /^Length of Side/ });
  const box = await tag.boundingBox();
  if (box === null) throw new Error('The size is not in view');
  for (const [x, y] of [
    [-20, 0],
    [0, -20],
    [0, 20],
  ]) {
    await page.touchscreen.tap(box.x + box.width - 20 + x, box.y + box.height / 2 + y);
    await expect(page.locator('.drawing').getByRole('textbox')).toBeFocused();
    await page.keyboard.press('Escape');
  }

  await startWithWalledHat(page);
  await draw(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole('button', { name: 'Show all of it' }).tap();
  const isFree = (element: Element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const middle = document.elementFromPoint(x + width / 2, y + height / 2);
    return element.contains(middle);
  };
  for (const size of await page.locator('.drawing .tag').all()) {
    expect(await size.evaluate(isFree), (await size.textContent()) ?? '').toBe(true);
  }
});

async function boxOf(shown: Locator) {
  const box = await shown.boundingBox();
  if (box === null) throw new Error(`${shown} is not in view`);
  return box;
}

test('two taps on the button for a new part add one', async ({ page }) => {
  await startWith(page, 'Vase');
  const add = page.getByRole('button', { name: 'Add a part at the end' });
  for (const share of [0.1, 0.5, 0.9]) {
    await toWhole(page);
    await page.locator('.to-parts button').tap();
    await add.tap({ trial: true });
    const { x, y, width, height } = await boxOf(add);
    const count = await page.locator('.parts li').count();
    const seen = Math.min(x + width, page.viewportSize()?.width ?? 0) - x;
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + share * seen, y + height / 2);
    await settled(page);
    await expect(page.locator('.parts li')).toHaveCount(count + 1);
  }
});

test('a second tap in the panel of a part does not meet another control', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await startWith(page, 'Vase');
  const undo = page.getByRole('button', { name: 'Undo' });
  for (const part of ['Bottom', 'Belly', 'Neck', 'Rim']) {
    for (const name of ['Split in two', 'Remove']) {
      await choosePart(page, part);
      await openRest(page);
      const button = page.locator('.panel').getByRole('button', { name });
      await button.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      // Nothing in it is met right after the step before.
      await button.tap({ trial: true });
      const { x, y, width, height } = await boxOf(button);
      const places = [0.1, 0.5, 0.9].map((share) => [x + share * width, y + height / 2]);
      await page.touchscreen.tap(places[1][0], places[1][1]);
      await expect(undo).toBeEnabled();
      const met = await page.evaluate(
        (all) =>
          all.map(([left, top]) => {
            const met = document.elementFromPoint(left, top);
            const control = met?.closest('button, input, summary, label');
            return control ? control.textContent || control.outerHTML : null;
          }),
        places,
      );
      for (const one of met) expect([null, name], `${name} of ${part}`).toContain(one);
      await undo.tap();
      await expect(undo).toBeDisabled();
    }
  }
});

test('a second tap on the way into the drawing changes nothing', async ({ page }) => {
  await startWith(page, 'Basket');
  await objectShown(page);
  await expectNoWayBackAtOnce(page, [...TOUCHED, [360, 740], [560, 320], [667, 375], [820, 1180]]);
});

const CROCHETING = '.crochet :is(.list-button, .done, .now)';
const places = (page: Page) =>
  page
    .locator(CROCHETING)
    .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));

test('nothing moves from one step of the work to the next', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await places(page);
    for (let i = 0; i < 12; i++) {
      await done(page).tap();
      expect(await places(page)).toEqual(before);
    }
    while (!(await stopped(page).isVisible())) await done(page).tap();
    await stopped(page).tap();
    expect(await places(page)).toEqual(before);
    await stopped(page).tap();
    const object = page.getByRole('application');
    const seen = await boxOf(object);
    await button('Pattern').tap();
    expect(await boxOf(object)).toEqual(seen);
    const back = await boxOf(button('Back to my stitch'));
    await page.locator('.lines').getByRole('option').nth(4).tap();
    await expect(button('I am here')).toBeVisible();
    expect(await boxOf(object)).toEqual(seen);
    expect(await boxOf(button('Back to my stitch'))).toEqual(back);
    await button('Back to my stitch').tap();
    expect(await places(page)).toEqual(before);
  }
});

test('a second tap in the same place does nothing once the first has changed the page', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const tapTwice = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true });
    await button.tap({ trial: true });
    const box = await button.boundingBox();
    if (box === null) throw new Error(`${name} is not in view`);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.touchscreen.tap(at.x, at.y);
    const met = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('button, input, label')?.textContent,
      at,
    );
    expect(met, `after ${name}`).toBeUndefined();
  };
  await tapTwice('Start crocheting');
  await tapTwice('Pattern');
  await page.locator('.lines').getByRole('option').nth(6).tap();
  await tapTwice('Back to my stitch');
  await tapTwice('Pattern');
  await page.locator('.lines').getByRole('option').nth(6).tap();
  await tapTwice('I am here');
  await goTo(page, 'Design');
  await choosePart(page, 'Neck');
  await type(page, 'Around', '20');
  await settled(page);
  await tapTwice('Look at it');
  await tapTwice('Decide later');
  await tapTwice('Look at it');
  await tapTwice('Use the new plan');
});

test('a second tap on the way to a problem meets nothing', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await type(page, 'Along the fabric', '1');
  await settled(page);
  // A slow machine can take longer to look than nothing may be met.
  const session = await page.context().newCDPSession(page);
  await session.send('Animation.enable');
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 });
  for (const [width, height] of [[740, 360], [375, 553], ...TOUCHED]) {
    await page.setViewportSize({ width, height });
    await goTo(page, 'Crochet');
    const box = await page.getByRole('button', { name: 'Go to Brim' }).boundingBox();
    if (box === null) throw new Error('there is no way to it');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y);
    const met = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button, input, label')?.textContent,
      [x, y],
    );
    expect.soft(met, `${width}x${height}`).toBeUndefined();
  }
});

test('that a change is not in the pattern yet is read whole at every size', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await done(page).tap();
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  await type(page, 'Around', '67');
  const notice = page.locator('.plan-notice');
  for (const [width, height] of [[740, 360], ...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `${width} × ${height}`;
    await expect(notice, at).toContainText('ot in the pattern');
    const [bar, text, look] = [
      await boxOf(page.locator('.over-mat')),
      await boxOf(notice.locator('p')),
      await boxOf(notice.getByRole('button')),
    ];
    expect(text.y, at).toBeGreaterThanOrEqual(bar.y);
    expect(text.y + text.height, at).toBeLessThanOrEqual(bar.y + bar.height);
    expect(text.x + text.width, at).toBeLessThanOrEqual(look.x);
    expect(look.x + look.width, at).toBeLessThanOrEqual(bar.x + bar.width);
  }
});

test('what to do and the button for it are in view at every size', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '18 HDC, INC'.replace(' ', '\u00a0'));
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const size = `${width} × ${height}`;
    await expect(done(page), size).toBeInViewport({ ratio: 1 });
    for (const text of await page.locator('.to-do strong').all()) {
      await expect(text, size).toBeInViewport({ ratio: 1 });
    }
    const object = await page.locator('.object-view').boundingBox();
    expect(object?.height, size).toBeGreaterThan(100);
    const isWide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(isWide, size).toBe(false);
  }
});

test('that a step was not saved is said without moving anything', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await settled(page);
  const object = page.getByRole('application');
  const [before, objectBefore] = [await places(page), await boxOf(object)];
  await fillStorage(page);
  await done(page).tap();
  await expect(page.getByText('Not saved in this browser. Save a copy')).toBeInViewport({
    ratio: 1,
  });
  expect(await places(page)).toEqual(before);
  expect(await boxOf(object)).toEqual(objectBefore);
});

test('all that there is to decide on is in view at every size', async ({ page }) => {
  test.slow();
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '18\u00a0HDC, INC');
  const sizes = [[740, 360], ...TOUCHED, ...WITH_BARS];
  /** Whether nothing cuts off or covers it, from its top to its bottom. */
  const isAllSeen = (one: Element) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return [top + 3, bottom - 3].every((y) =>
      one.contains(document.elementFromPoint((left + right) / 2, y)),
    );
  };
  const inView = async (parts: Locator, what: string) => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const one of await parts.all()) {
        const text = await one.textContent();
        expect(await one.evaluate(isAllSeen), `${what}, ${text}, ${width} × ${height}`).toBe(true);
      }
    }
  };
  await done(page).tap();
  await stopped(page).tap();
  await inView(
    page.locator('.within :is(button, input), .step :is(strong, svg), .done small'),
    'a place within a step',
  );
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  await type(page, 'Around', '67');
  await settled(page);
  await page.getByRole('button', { name: 'Look at it' }).tap();
  await expect(page.locator('.new-plan table')).toBeVisible();
  await page.getByRole('button', { name: 'Decide later' }).tap({ trial: true });
  await inView(page.locator('.new-plan :is(button:not(.list-button), p, td, th)'), 'a plan');
});
