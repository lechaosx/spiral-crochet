import { expect, test } from '@playwright/test';
import {
  choosePoint,
  dragPoint,
  patternLines,
  pointAt,
  settled,
  startWith,
  type,
} from './helpers.ts';

const size = (page: import('@playwright/test').Page) =>
  page.getByRole('textbox', { name: 'Size', exact: true });

test('dragging a point changes its size, the stitches and the pattern', async ({ page }) => {
  await startWith(page, 'Cone');
  const before = await patternLines(page);
  await dragPoint(page, 2, { x: 80, y: 0 });
  await settled(page);
  await expect(page.getByRole('heading', { name: 'Point 2' })).toBeVisible();
  expect(Number(await size(page).inputValue())).toBeGreaterThan(11);
  await expect(page.getByText(/^Comes to \d+ stitches around/)).not.toHaveText(/ 60 stitches/);
  expect(await patternLines(page)).not.toBe(before);
});

test('typed sizes are exact, take units, and stitches follow from them', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await type(page, 'Size', '20 cm');
  await expect(page.getByText(/^Comes to 121 stitches/)).toBeVisible();
  await type(page, 'Size', '4 in');
  await expect(size(page)).toHaveValue('10.2');
  await page.getByLabel('Size is given').selectOption('around');
  await type(page, 'Size', '52');
  await expect(page.getByText(/^Comes to 100 stitches/)).toBeVisible();

  await size(page).fill('wide');
  await size(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('Type a number');
  await size(page).press('Escape');
  await expect(size(page)).toHaveValue('52');
});

test('a new gauge changes the stitches and keeps the sizes', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  const across = await size(page).inputValue();
  await expect(page.getByText(/^Comes to 60 stitches/)).toBeVisible();
  await page.getByText('Yarn and tension').click();
  await type(page, 'Width of 10 stitches', '26 mm');
  await expect(page.getByText(/^Comes to 121 stitches/)).toBeVisible();
  await expect(size(page)).toHaveValue(across);
});

test('undo and redo take back whole drags', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const across = await size(page).inputValue();
  await dragPoint(page, 3, { x: 50, y: 10 });
  const dragged = await size(page).inputValue();
  expect(dragged).not.toBe(across);
  await page.keyboard.press('Control+z');
  await expect(size(page)).toHaveValue(across);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(size(page)).toHaveValue(dragged);
});

test('undoing during a drag takes back the drag alone', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const across = await size(page).inputValue();
  await type(page, 'Size', '14.3');
  const at = await pointAt(page, 3);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y, { steps: 5 });
  await expect(size(page)).not.toHaveValue('14.3');
  await page.keyboard.press('Control+z');
  await expect(size(page)).toHaveValue('14.3');
  await page.mouse.move(at.x + 80, at.y, { steps: 5 });
  await page.mouse.up();
  await expect(size(page)).toHaveValue('14.3');
  await page.keyboard.press('Control+z');
  await expect(size(page)).toHaveValue(across);
  await page.keyboard.press('Control+Shift+z');
  await expect(size(page)).toHaveValue('14.3');
});

test('a point dragged out of view is brought back with the object', async ({ page }) => {
  await startWith(page, 'Cone');
  const { y } = await pointAt(page, 2);
  await dragPoint(page, 2, { x: 0, y: 700 - y + 200 });
  await expect(page.getByTestId('point-2')).toBeInViewport();
  const drawing = await page.locator('.drawing').boundingBox();
  expect((await pointAt(page, 2)).y).toBeLessThan((drawing?.y ?? 0) + (drawing?.height ?? 0));
});

test('keys on the buttons of the drawing leave the shape alone', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await page.getByText('Outline').click();
  await type(page, 'Square', '50');
  await page.getByLabel('Front', { exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Side', { exact: true })).toBeChecked();
  await expect(size(page)).toHaveValue('10');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('point-2')).toBeVisible();
  await expect(size(page)).toHaveValue('10');
});

test('the shape can be edited from the keyboard alone', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(size(page)).toHaveValue('12.2');
  // Repeated presses are one step back.
  await page.keyboard.press('Control+z');
  await expect(size(page)).toHaveValue('10');
  for (const key of ['Enter', ' ']) {
    await page.keyboard.press('Escape');
    await expect(size(page)).toHaveCount(0);
    await page.keyboard.press(key);
    await expect(size(page)).toHaveValue('10');
  }

  await page.getByRole('button', { name: 'Close, show all points' }).press('Enter');
  await page.getByRole('button', { name: /^Straight/ }).press('Enter');
  await page.getByRole('button', { name: 'Add a point in the middle' }).press('Enter');
  await expect(page.getByTestId('point-3')).toBeVisible();
  await choosePoint(page, 2);
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('point-3')).toHaveCount(0);
});

test('a line can be bent, and a point added by double-clicking it', async ({ page }) => {
  await startWith(page, 'Cone');
  const [from, to] = [await pointAt(page, 1), await pointAt(page, 2)];
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  await page.mouse.click(middle.x, middle.y);
  await page.getByLabel('Arc', { exact: true }).check();
  await expect(page.getByLabel('Outward')).toBeChecked();
  await page.getByLabel('Inward').check();
  await page.getByLabel('Straight').check();
  await expect(page.getByLabel('Inward')).toHaveCount(0);

  await page.mouse.click(middle.x, middle.y);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('point-2')).toHaveAccessibleName(/10\.2 cm across/);

  await page.mouse.dblclick(middle.x, middle.y);
  await expect(page.getByRole('heading', { name: 'Point 2' })).toBeVisible();
  await expect(page.getByTestId('point-3')).toBeVisible();
});

test('a shape that cannot be made is drawn, explained and can be put right', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const pattern = await patternLines(page);
  await choosePoint(page, 6);
  await type(page, 'Distance from point 5', '1.5');
  await expect(
    page.getByRole('button', { name: /Cannot be crocheted Not enough fabric/ }),
  ).toBeVisible();
  await expect(page.getByTestId('mark')).toHaveCount(1);
  await expect(page.getByText('This is the pattern of the last shape that worked')).toBeVisible();
  expect(await patternLines(page)).toBe(pattern);
  await expect(page.getByRole('button', { name: 'Copy' })).toBeDisabled();

  await dragPoint(page, 6, { x: 0, y: 60 });
  await settled(page);
  await expect(page.getByText('Not enough fabric')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy' })).toBeEnabled();
});

test('an outline that takes too much fabric is drawn, and is there after a reload', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 4);
  await page.getByText('Outline').click();
  await type(page, 'Lobes', '40');
  await expect(page.getByText('Not enough fabric')).toBeVisible();
  await settled(page);
  await page.reload();
  await expect(page.getByText('Not enough fabric')).toBeVisible();
  await expect(page.getByTestId('point-7')).toBeVisible();
});

test('outline, shift, extra fabric, end and spread all change the pattern', async ({ page }) => {
  await startWith(page, 'Round hat');
  await choosePoint(page, 3);
  const steps: readonly (readonly [string, () => Promise<unknown>])[] = [
    [
      'square',
      async () => {
        await page.getByText('Outline', { exact: false }).first().click();
        await type(page, 'Square', '100');
      },
    ],
    [
      'shift',
      async () => {
        await page.getByText('Sideways shift').click();
        await type(page, 'To the right', '3');
      },
    ],
    [
      'fabric',
      async () => {
        await page.getByText('Extra fabric').click();
        await type(page, 'More stitches than lie flat', '20');
      },
    ],
    [
      'end',
      async () => {
        await page.getByText('Start and end').click();
        await page.getByLabel('Pulled closed').check();
      },
    ],
    [
      'spread',
      async () => {
        await page.locator('summary', { hasText: 'Spread of increases' }).click();
        await type(page, 'Keep them apart', '0');
      },
    ],
  ];
  for (const [name, change] of steps) {
    const before = await patternLines(page);
    await change();
    await settled(page);
    expect(await patternLines(page), name).not.toBe(before);
  }
});
