import { expect, test } from '@playwright/test';
import {
  choosePoint,
  objectShown,
  patternLines,
  pointAt,
  settled,
  startWith,
  type,
} from './helpers.ts';

test('a shape is dragged by touch and its pattern read on a phone', async ({ page }) => {
  await startWith(page, 'Cone');
  await expect(page.locator('.pattern')).toBeHidden();
  const at = await pointAt(page, 2);
  const touch = await page.context().newCDPSession(page);
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number }[],
  ) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [at]);
  for (const x of [10, 20, 30, 40]) await send('touchMove', [{ x: at.x + x, y: at.y }]);
  await send('touchEnd', []);
  await settled(page);
  const size = page.getByRole('textbox', { name: 'Size', exact: true });
  expect(Number(await size.inputValue())).toBeGreaterThan(11);

  const spread = async () => (await pointAt(page, 2)).y - (await pointAt(page, 1)).y;
  const before = await spread();
  await send('touchStart', [{ x: 60, y: 200 }]);
  await send('touchStart', [
    { x: 60, y: 200 },
    { x: 60, y: 300 },
  ]);
  await send('touchMove', [
    { x: 60, y: 180 },
    { x: 60, y: 330 },
  ]);
  await send('touchEnd', []);
  expect((await spread()) / before).toBeCloseTo(1.5, 1);

  await page.getByRole('button', { name: 'Pattern', exact: true }).tap();
  expect(await patternLines(page)).toContain('Magic ring');
});

test('nothing sticks out sideways', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await page.goto('/');
  expect(await width()).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
});

test('the drawing keeps most of the height on a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 863, height: 360 });
  await startWith(page, 'Mushroom hat');
  const drawing = await page.locator('.drawing').boundingBox();
  expect(drawing?.height).toBeGreaterThan(280);
  await expect(page.getByText('The fabric will wave')).toBeInViewport();
  await choosePoint(page, 7);
  const size = page.getByRole('textbox', { name: 'Size', exact: true });
  await size.scrollIntoViewIfNeeded();
  // The drawing stays beside the fields while they scroll.
  await expect(page.getByTestId('point-7')).toBeInViewport({ ratio: 1 });
});

test('the drawing is there at every size where the layout changes', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  for (const [width, height] of [
    [600, 511],
    [600, 512],
    [704, 512],
    [705, 512],
    [576, 511],
    [575, 511],
    [1120, 511],
  ]) {
    await page.setViewportSize({ width, height });
    const drawing = await page.locator('.drawing').boundingBox();
    expect(drawing?.height, `${width} × ${height}`).toBeGreaterThan(200);
    expect(drawing?.width, `${width} × ${height}`).toBeGreaterThan(250);
    await expect(page.getByTestId('point-7')).toBeInViewport({ ratio: 1 });
  }
});

test('the buttons of the drawing can all be pressed on the narrowest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await page.getByText('Outline').click();
  await type(page, 'Square', '50');
  await page.getByLabel('Side', { exact: true }).check();
  for (const name of ['Zoom in', 'Zoom out', 'Show all of it', 'Snap to other points']) {
    await page.getByRole('button', { name }).click({ trial: true });
  }
});

test('nothing sticks out of the cards on the start page', async ({ page }) => {
  await startWith(page, 'Cone');
  await page.goto('/');
  const card = await page.getByRole('link', { name: /^Cone/ }).boundingBox();
  const last = await page.getByRole('button', { name: 'Delete Cone' }).boundingBox();
  const right = (box: typeof card) => (box ? box.x + box.width : Number.NaN);
  expect(right(last)).toBeLessThanOrEqual(right(card) + 0.5);
});

test('the mark of a wide rim is not hidden by the buttons', async ({ page }) => {
  await startWith(page, 'Basket');
  await choosePoint(page, 3);
  await page.getByText('Extra fabric').click();
  await type(page, 'More stitches than lie flat', '300');
  await expect(page.getByText('The fabric will wave')).toBeVisible();
  const marks = await page
    .locator('.mark .weight')
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
  const [mark] = marks.sort((a, b) => a.y - b.y);
  const buttons = await page.locator('.drawing-tools').boundingBox();
  expect(mark.y).toBeGreaterThan((buttons?.y ?? 0) + (buttons?.height ?? 0));
});

test('a stitch tapped on the object is found in the pattern and back', async ({ page }) => {
  await startWith(page, 'Vase');
  await page.getByRole('button', { name: 'Object', exact: true }).tap();
  await objectShown(page);
  await page.getByRole('application').tap();
  await page.getByRole('button', { name: 'Find it in the pattern' }).tap();
  await expect(page.locator('.lines').getByRole('option', { selected: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Find it on the object' }).tap();
  await expect(page.getByRole('application')).toBeInViewport();
});
