import { expect, type Locator, type Page } from '@playwright/test';
import {
  centreOf,
  choosePoint,
  controls,
  done,
  draw,
  expectNothingUnderEdit,
  field,
  fillStorage,
  goOnAt,
  goTo,
  menuOf,
  objectShown,
  openMenu,
  patternLines,
  placeBy,
  pointAt,
  seen,
  settled,
  startCrocheting,
  startWith,
  test,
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
  expect(await patternLines(page)).toContain('Magic ring');
});

test('a drag that would change what is crocheted leaves a word, clear of the drawing', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  const fabric = 'More stitches than lie flat';
  await page.getByRole('button', { name: /^Crown, / }).click();
  await page.locator('summary', { hasText: 'Extra fabric' }).click();
  await type(page, fabric, '50');
  await page.getByRole('button', { name: /^Cylinder, / }).click();
  await type(page, fabric, '100');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  const crown = page.locator('.lines [role="group"]').filter({ hasText: 'Crown' });
  await crown.getByRole('option').nth(3).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await goTo(page, 'Shape');
  await choosePoint(page, 5);
  const touch = await fingers(page);
  const at = await pointAt(page, 5);
  await touch('touchStart', [at]);
  for (const x of [10, 20, 30]) await touch('touchMove', [{ x: at.x + x, y: at.y }]);
  const refusal = page.getByText('That would change Crown, which is crocheted');
  await expect(refusal).toBeVisible();
  await touch('touchEnd', []);
  await settled(page);
  await expect(refusal).toBeVisible();
  expect((await refusal.boundingBox())?.height).toBeLessThan(60);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(refusal).toHaveCount(0);
});

test('a short side is dragged by touch once it is chosen, and its points are still within reach', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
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
  await goTo(page, 'Stitches');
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
    await expect(page.getByTestId('point-7')).toBeInViewport({ ratio: 0.99 });
    await choosePoint(page, 7);
    await field(page, 'Around').scrollIntoViewIfNeeded();
    // The drawing stays in view while the fields scroll.
    await expect(page.getByTestId('point-7')).toBeInViewport({ ratio: 0.99 });
  }
});

test('all buttons can be pressed on the narrowest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 2);
  for (const name of ['Zoom in', 'Zoom out', 'Show all of it', 'Snap', 'Undo', 'Redo', 'Done']) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('button', { name: 'Name, colours and file' }).tap();
  await type(page, 'Name of the object', 'Beak');
  await expect(page.getByRole('heading', { name: 'Beak' })).toBeAttached();
  await expect(page.getByRole('button', { name: 'Export' })).toBeInViewport({ ratio: 1 });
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
  await goTo(page, 'Stitches');
  await objectShown(page);
  await page.getByRole('application').tap();
  await expect(page.getByText('Worked into')).toBeVisible();
  await page.getByRole('radio', { name: 'Pattern' }).check();
  await expect(page.locator('.lines').getByRole('option', { selected: true })).toBeInViewport();
  await expect(page.getByRole('application')).toBeInViewport();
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
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  await row('Neck').tap();
  await page.getByRole('radio', { name: 'Round' }).check();
  const details = page.locator('.panel summary');
  for (const summary of await details.all()) await summary.tap();
  await type(page, 'Around', '123.4');
  await type(page, 'Width to depth', '1.25');
  await type(page, 'Lobes', '12');
  await page.locator('.row.whole').tap();
  await type(page, 'Spread of increases', '1.25');
  for (const [width, height] of TOUCHED) {
    await page.setViewportSize({ width, height });
    for (const [name, count] of [
      ['Whole object', 1],
      ['Start', 10],
      ['Belly', 14],
      ['Neck', 14],
      ['hook', 4],
    ] as const) {
      // What is asked for here is room, and a row can be out of view.
      await row(name).evaluate((button: HTMLElement) => button.click());
      if (name !== 'Whole object' && name !== 'hook') await expect(details).toHaveCount(4);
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

test('the number of a stitch can be read and typed at every size of a touch screen', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await goTo(page, 'Stitches');
  await settled(page);
  await type(page, 'Stitch', '3236');
  await page.getByRole('button', { name: 'Up to here' }).tap();
  await page.getByRole('button', { name: 'Cut open' }).tap();
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `at ${width} × ${height}`;
    const { room, needed } = await field(page, 'Stitch').evaluate((one: HTMLInputElement) => ({
      room: one.clientWidth,
      needed: one.scrollWidth,
    }));
    expect(room, at).toBeGreaterThan(44);
    expect(needed, at).toBeLessThanOrEqual(room);
    for (const name of ['Previous stitch', 'Next stitch', 'Up to here', 'Spiral', 'Cut open']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button, `${name} ${at}`).toBeInViewport({ ratio: 1 });
      expect(await button.evaluate(isWhole), `${name} ${at}`).toBe(true);
    }
    for (const name of ['Lengthwise', 'Across']) {
      await expect(page.getByRole('radio', { name }), `${name} ${at}`).toBeInViewport();
    }
    for (const size of await page.locator('.cut-sizes dd').all()) {
      await expect(size, `sizes ${at}`).toBeInViewport({ ratio: 1 });
      expect(await size.evaluate(isWhole), `sizes ${at}`).toBe(true);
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
  for (const stage of ['Shape', 'Stitches'] as const) {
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

test('a cut leaves what is said about the stitch where it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await goTo(page, 'Stitches');
  await settled(page);
  await type(page, 'Stitch', '1200');
  const cut = page.getByRole('button', { name: 'Cut open' });
  const heading = page.getByRole('heading', { name: 'Stitch 1,200' });
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `at ${width} × ${height}`;
    const before = await heading.boundingBox();
    await cut.tap();
    expect(await heading.boundingBox(), at).toEqual(before);
    await expect(heading, at).toBeInViewport({ ratio: 1 });
    const { x, y, height: high } = before!;
    const isSeen = await heading.evaluate(
      (one, [left, top, bottom]) =>
        [top, bottom].every((edge) => one.contains(document.elementFromPoint(left, edge))),
      [x + 10, y + 2, y + high - 2],
    );
    expect(isSeen, at).toBe(true);
    await cut.tap();
  }
});

test('every colour of the stitches is explained on the smallest screens', async ({ page }) => {
  await startWith(page, 'Vase');
  await page.locator('.parts').getByRole('button', { name: 'Neck' }).tap();
  await page.locator('summary', { hasText: 'Sideways shift' }).tap();
  await type(page, 'To the right', '4');
  await goTo(page, 'Stitches');
  await placeBy(page, 'Even rounds');
  await page.getByRole('button', { name: 'Drawn shape' }).tap();
  const colours = page.getByRole('list', { name: 'Stitches that are off the drawn shape' });
  for (const [width, height] of [
    [375, 553],
    [390, 844],
    [740, 360],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    for (const text of ['over 3.3 mm outside', 'over 3.3 mm inside']) {
      const colour = colours.getByRole('listitem').filter({ hasText: text });
      await expect(colour, `${width} × ${height}`).toBeInViewport({ ratio: 1 });
    }
  }
});

test('the way to place increases is chosen by touch at every size', async ({ page }) => {
  await startWith(page, 'Ball');
  await goTo(page, 'Stitches');
  await settled(page);
  for (const [width, height] of [...TOUCHED, ...WITH_BARS]) {
    await page.setViewportSize({ width, height });
    const at = `at ${width} × ${height}`;
    for (const way of ['Even rounds', 'Stitch by stitch'] as const) {
      const before = await controls(page);
      const choice = page.getByRole('radio', { name: way });
      await expect(choice, at).toBeInViewport({ ratio: 1 });
      const target = page.locator('label', { has: choice });
      expect((await boxOf(target)).height, at).toBeGreaterThanOrEqual(42);
      await target.tap();
      await placeBy(page, way);
      const now = await controls(page);
      // The way to the stitch that is furthest off stands in a sentence.
      for (const places of [before, now]) {
        for (const name of Object.keys(places)) if (name.includes('link')) delete places[name];
      }
      expect(now, at).toEqual(before);
    }
  }
});

test('the chosen step is seen in the pattern while the bars of the browser show', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await goTo(page, 'Stitches');
  await settled(page);
  const step = page.locator('.lines [aria-current="step"]');
  for (const [width, height] of [...WITH_BARS, [740, 300], [1000, 300]] as const) {
    await page.setViewportSize({ width, height });
    await type(page, 'Stitch', '1');
    const tab = page.getByRole('radio', { name: 'Pattern' });
    if (await tab.isVisible()) await tab.check();
    for (const isSplit of [false, true]) {
      await page.getByRole('checkbox', { name: 'Split by round' }).setChecked(isSplit);
      for (const stitch of ['2996', '1500']) {
        await type(page, 'Stitch', stitch);
        await expect
          .poll(() => seen(step), `${stitch} at ${width} × ${height}`)
          .toBeGreaterThan(0.98);
      }
    }
  }
});

test('what is chosen by touch is large enough for a finger', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Stitches');
  await settled(page);
  await type(page, 'Stitch', '1200');
  await page.getByRole('button', { name: 'Cut open' }).tap();
  const heightOf = async (part: Locator) => (await part.boundingBox())?.height ?? 0;
  const cut = page.getByRole('region', { name: 'Cut' });
  expect(await heightOf(cut.getByRole('slider'))).toBeGreaterThanOrEqual(42);
  expect(await heightOf(page.locator('.facts .link').first())).toBeGreaterThanOrEqual(42);
  await page.getByRole('radio', { name: 'Pattern' }).check();
  for (const one of await page.locator('.lines').getByRole('option').all()) {
    expect(await heightOf(one)).toBeGreaterThanOrEqual(42);
  }
});

test('the line is dragged by touch, and the pattern split by round', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Stitches');
  await objectShown(page);
  const touch = await fingers(page);
  const line = page.getByRole('slider', { name: 'Follow the spiral' });
  const chosen = async () => Number(await line.getAttribute('aria-valuenow'));
  const before = await boxOf(line);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next stitch' }).tap();
  await page.getByRole('button', { name: 'Up to here' }).tap();
  expect(await chosen()).toBe(3);
  expect(await boxOf(line)).toEqual(before);

  const { x, y, width, height } = before;
  const at = (share: number) => ({ x: x + share * width, y: y + height / 2 });
  await touch('touchStart', [at(0.2)]);
  for (const share of [0.3, 0.45, 0.6]) await touch('touchMove', [at(share)]);
  await touch('touchEnd', []);
  const total = Number(await line.getAttribute('aria-valuemax'));
  await expect.poll(chosen).toBeCloseTo(0.6 * total, -1);

  const stitch = await chosen();
  await page.getByRole('radio', { name: 'Pattern' }).check();
  const selected = page.locator('.lines').getByRole('option', { selected: true });
  await expect(selected).toBeInViewport();
  await page.getByRole('checkbox', { name: 'Split by round' }).check();
  await expect(selected).toBeInViewport();
  expect(await chosen()).toBe(stitch);
});

test('handles are held where they are seen, and so are the points beside them', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await draw(page);
  const touch = await fingers(page);
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  const undo = page.getByRole('button', { name: 'Undo' });
  await row('Rim').tap();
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
    await page.locator('.drawing').getByRole('button', { name: 'Show all of it' }).tap();
    for (const [index, name] of ['Belly', 'Neck', 'Rim'].entries()) {
      await row(name).tap();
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
  const belly = page.locator('.parts').getByRole('button', { name: /^Belly/ });
  await belly.tap();
  await field(page, 'Around').fill('50');
  await page.getByRole('application').tap({ position: { x: 20, y: 20 } });
  await expect(page.getByRole('heading', { name: 'Whole object' })).toBeVisible();
  await belly.tap();
  await expect(field(page, 'Around')).toHaveValue('50');
});

test('the sign of a problem leads to what it says and what helps', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await page.locator('.parts').getByRole('button', { name: /^Brim/ }).tap();
  await type(page, 'Along the fabric', '1');
  const sign = page.locator('.chip button');
  await sign.tap();
  await expect(page.locator('.findings .what')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.findings .remedy')).toBeInViewport({ ratio: 1 });
  await page.locator('.row.whole').tap();
  await sign.tap();
  await expect(page.locator('.findings .remedy')).toBeInViewport({ ratio: 1 });
});

test('a bar beside the piece of a long run says how far along it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '102\u00a0HDC');
  const step = page.locator('.step');
  const share = () =>
    step.locator('.run').evaluate((run) => {
      const [all, piece] = [run, run.children[0]].map((one) => one.getBoundingClientRect());
      return [piece.left - all.left, piece.right - all.left].map(
        (at) => Math.round((10 * at) / all.width) / 10,
      );
    });
  await expect(step).toContainText('1–50 of 102');
  expect(await share()).toEqual([0, 0.5]);
  await done(page).tap();
  await expect(step).toContainText('51–100 of 102');
  expect(await share()).toEqual([0.5, 1]);
  await page.getByRole('button', { name: 'Count', exact: true }).tap();
  await type(page, 'Made of these 50', '3');
  await page.getByRole('button', { name: 'Count', exact: true }).tap();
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

test('a problem can be read whole, and its fix is shown before it is taken', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await objectShown(page);
  await page.locator('.parts').getByRole('button', { name: /^Brim/ }).tap();
  await type(page, 'Along the fabric', '1');
  const findings = page.locator('.findings');
  await expect(findings).toContainText('Not enough fabric');
  const [fix, show] = [findings.locator('.remedy'), findings.getByText('Show it first')];
  const proposal = page.locator('.outlines .fixed');
  for (const [width, height] of [[740, 360], ...TOUCHED]) {
    await page.setViewportSize({ width, height });
    for (const text of ['.what', '.help']) {
      await findings.locator(text).scrollIntoViewIfNeeded();
      await expect(findings.locator(text)).toBeInViewport({ ratio: 0.99 });
    }
    const isInside = findings
      .locator('.advice')
      .evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth);
    expect(await isInside, `${width}x${height}`).toBe(true);
    await show.tap();
    await expect(proposal).toHaveAttribute('d', /^M/);
    await expect(findings).toContainText('Not enough fabric');
    await show.tap();
    await expect(proposal).toHaveAttribute('d', '');
  }
  await show.tap();
  await fix.tap();
  await expect(findings).not.toContainText('Not enough fabric');
});

test('the row of parts keeps its places and shows the one that is chosen', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  const tabs = page.locator('.parts .row');
  const widths = () =>
    tabs.evaluateAll((all) => all.map((tab) => tab.getBoundingClientRect().width));
  const before = await widths();
  await choosePoint(page, 7);
  await expect(tabs.filter({ hasText: 'Edge' })).toBeInViewport({ ratio: 1 });
  await choosePoint(page, 2);
  await expect(tabs.filter({ hasText: 'Antenna' })).toBeInViewport({ ratio: 1 });
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(tabs.locator('.weight.stop')).toHaveCount(1);
  expect(await widths()).toEqual(before);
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

  await startWith(page, 'Mushroom hat');
  await draw(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('.drawing').getByRole('button', { name: 'Show all of it' }).tap();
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
    await add.scrollIntoViewIfNeeded();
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
      await page.locator('.parts').getByRole('button', { name: part }).tap();
      const direction = page.locator('details', { hasText: 'Direction of the curve' });
      if (!(await direction.evaluate((details: HTMLDetailsElement) => details.open))) {
        await direction.locator('summary').tap();
      }
      const button = page.locator('.panel').getByRole('button', { name });
      await button.evaluate((element) => element.scrollIntoView({ block: 'end' }));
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
  await expectNothingUnderEdit(page, [...TOUCHED, [360, 740], [560, 320], [667, 375], [820, 1180]]);
});

test('the row of parts shows that more follows the one that is chosen', async ({ page }) => {
  await startWith(page, 'Vase');
  const parts = page.locator('.parts li');
  const items = page.locator('.parts :is(li, .add)');
  for (const name of ['Bottom', 'Belly', 'Neck', 'Rim']) {
    await parts.getByRole('button', { name }).tap();
    const next = items.nth(['Bottom', 'Belly', 'Neck', 'Rim'].indexOf(name) + 2);
    await expect
      .poll(async () => (page.viewportSize()?.width ?? 0) - (await boxOf(next)).x, name)
      .toBeGreaterThan(40);
  }

  // What only shows at the edge can be tapped as well, and twice.
  const count = await parts.count();
  for (const name of ['Rim', 'Neck', 'Start']) {
    const tab = parts.getByRole('button', { name });
    for (const edge of ['left', 'right'] as const) {
      await parts.getByRole('button', { name: 'Belly' }).tap();
      const at = await tab.evaluate((element, isLeft) => {
        const list = element.closest('.parts') as HTMLElement;
        const { left, right } = element.getBoundingClientRect();
        list.scrollLeft += isLeft ? right - 30 : left - list.clientWidth + 30;
        const seen = element.getBoundingClientRect();
        return isLeft ? Math.max(seen.right - 15, 5) : Math.min(seen.left + 15, innerWidth - 5);
      }, edge === 'left');
      const { y, height } = await boxOf(tab);
      for (let i = 0; i < 2; i++) await page.touchscreen.tap(at, y + height / 2);
      await expect(tab, `${name} at the ${edge}`).toHaveAttribute('aria-pressed', 'true');
      await expect(parts).toHaveCount(count);
    }
  }
});

const CROCHETING = '.crochet :is(.tools button, .done, .now)';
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
    await button('Count').tap();
    expect(await places(page)).toEqual(before);
    await button('Count').tap();
    await button('Pattern').tap();
    await page.locator('.lines').getByRole('option').nth(4).tap();
    expect(await places(page)).toEqual(before);
    await button('Back to my stitch').tap();
    await button('Pattern').tap();
    expect(await places(page)).toEqual(before);
  }
});

test('a second tap in the same place does nothing once the first has changed the page', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const tapTwice = async (name: string) => {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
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
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await page.locator('.lines').getByRole('option').nth(6).tap();
  await tapTwice('I am here');
  await goTo(page, 'Shape');
  await page.locator('.parts').getByRole('button', { name: /^Neck/ }).tap();
  await type(page, 'Around', '20');
  await settled(page);
  await tapTwice('Look at it');
  await tapTwice('Decide later');
  await tapTwice('Look at it');
  await tapTwice('Use the new plan');
});

test('a second tap on the way to a problem meets nothing', async ({ page }) => {
  // A slow machine can take longer to look than nothing may be met.
  const session = await page.context().newCDPSession(page);
  await session.send('Animation.enable');
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await startWith(page, 'Mushroom hat');
  await page.locator('.parts').getByRole('button', { name: /^Brim/ }).tap();
  await type(page, 'Along the fabric', '1');
  await settled(page);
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

test('what to do and the button for it are in view at every size', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '18 HDC, INC'.replace(' ', '\u00a0'));
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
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
  const line = () => page.locator('.line').boundingBox();
  const [before, lineBefore] = [await places(page), await line()];
  await fillStorage(page);
  await done(page).tap();
  await expect(page.getByText('Not saved in this browser. Export')).toBeInViewport({ ratio: 1 });
  expect(await places(page)).toEqual(before);
  expect(await line()).toEqual(lineBefore);
  await expect(page.locator('.totals strong')).not.toBeInViewport({ ratio: 1 });
});

test('all that there is to decide on is in view at every size', async ({ page }) => {
  test.slow();
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  await goOnAt(page, '18\u00a0HDC, INC');
  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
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
  await page.getByRole('button', { name: 'Count', exact: true }).tap();
  await inView(page.locator('.counting :is(button, input[type="text"])'), 'a count');
  await type(page, 'Stitches around now', '90');
  await page.getByRole('button', { name: 'Plan with 90' }).tap();
  await expect(page.locator('.proposal-text table')).toBeVisible();
  await inView(page.locator('.proposal-text :is(button, p:first-child, td, th)'), 'a plan');
});
