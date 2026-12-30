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

test('the pattern is not called done before its lines are there', async ({ page }) => {
  await startWith(page, 'Cone');
  const listedWhenDone = await page.locator('.pattern').evaluateHandle((panel) => {
    const listed: (string | null | undefined)[] = [];
    new MutationObserver(() => {
      if (panel.ariaBusy === 'false') listed.push(panel.querySelector('.lines')?.textContent);
    }).observe(panel, { attributeFilter: ['aria-busy'] });
    return listed;
  });
  const before = await patternLines(page);
  await choosePoint(page, 2);
  await type(page, 'Size', '20');
  await expect.poll(() => patternLines(page)).not.toBe(before);
  await settled(page);
  expect(await listedWhenDone.jsonValue()).toEqual([await patternLines(page)]);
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

test('the pattern calls the stitch what the user calls it', async ({ page }) => {
  await startWith(page, 'Cone');
  const before = await patternLines(page);
  await page.getByText('Yarn and tension').click();
  await type(page, 'Short name in the pattern', 'inc');
  await expect(page.getByRole('alert')).toContainText('already means something else');
  await type(page, 'Short name in the pattern', 'T');
  await settled(page);
  expect(await patternLines(page)).toBe(before?.replaceAll('HDC', 'T'));
  await expect(page.getByRole('list', { name: 'How the stitches are drawn' })).toContainText('T');
});

test('another stitch starts over from an estimated gauge, and says so', async ({ page }) => {
  await startWith(page, 'Cone');
  const before = await patternLines(page);
  await page.getByText('Yarn and tension').click();
  await expect(page.getByText(/^Measured on an earlier hat/).first()).toBeVisible();
  const kind = page.getByLabel('Kind of stitch');
  await kind.fill('treble crochet (US)');
  await kind.press('Enter');
  await expect(page.getByText(/^Estimated and not measured.* 50\s%/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Height of 10 rows' })).toHaveValue('8');
  await type(page, 'Height of 10 rows', '15');
  await expect(page.getByText('Belongs to this project')).toHaveCount(1);
  await settled(page);
  expect(await patternLines(page)).toMatch(/\d TR/);
  await kind.fill('half double crochet (US)');
  await kind.press('Enter');
  await settled(page);
  expect(await patternLines(page)).toBe(before);
});

test('a side keeps its line, and only joins that it can make are offered', async ({ page }) => {
  await startWith(page, 'Round hat');
  const chooseSide = async (number: number) => {
    await page.getByRole('button', { name: 'Close, show all points' }).click();
    await page
      .locator('.overview .between')
      .nth(number - 1)
      .click();
  };
  await choosePoint(page, 2);
  await expect(page.getByLabel('Smoothly', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Extra smoothly')).toBeDisabled();
  await expect(page.getByText(/“Extra smoothly” is not possible: only a free curve/)).toBeVisible();
  await expect(page.locator('.handle')).toHaveCount(0);

  await chooseSide(1);
  await page.getByLabel('Free', { exact: true }).check();
  await expect(page.locator('.handle')).toHaveCount(2);
  await choosePoint(page, 2);
  await page.getByLabel('Extra smoothly').check();
  await dragPoint(page, 2, { x: 30, y: 20 });
  await expect(page.getByLabel('Extra smoothly')).toBeChecked();

  await chooseSide(1);
  await expect(page.getByLabel('Free', { exact: true })).toBeChecked();
  await page.getByLabel('Straight').check();
  await choosePoint(page, 2);
  await expect(page.getByText(/^Drawn with a corner for now/)).toBeVisible();
  await expect(page.getByLabel('Extra smoothly')).toBeChecked();
});

test('a tube starts with a chain', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 1);
  await type(page, 'Size', '10');
  await expect(page.locator('.lines')).toContainText(/Chain 60 and join them into a ring/);
  await expect(page.locator('.lines')).toContainText('60 HDC, one in each chain');
  await type(page, 'Stitch', '1');
  await expect(page.locator('.facts')).toContainText('HDC into the chain');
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
  await page.locator('.drawing').getByRole('button', { name: 'Zoom in' }).click();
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

const boxes = (page: import('@playwright/test').Page, selector: string) =>
  page.locator(`.drawing ${selector}`).evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );

test('marks of a low point stay within the drawing', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 1);
  await page.getByText('Outline').click();
  await page.getByText('Sideways shift').click();
  for (const point of [1, 2, 3, 4, 5]) {
    await choosePoint(page, point);
    await type(page, 'Lobes', '60');
    if (point > 1) await type(page, 'To the right', '-12');
  }
  await settled(page);
  const [drawing] = await boxes(page, '> svg');
  const marks = await boxes(page, '.mark .weight');
  expect(marks.length).toBeGreaterThan(3);
  for (const { bottom } of marks) expect(bottom).toBeLessThanOrEqual(drawing.bottom);
});

test('the size of a point covers neither the numbers nor the handles', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  for (const size of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    for (const point of [1, 2, 3, 4, 5, 6, 7]) {
      await choosePoint(page, point);
      const [label] = await boxes(page, '.dimension text');
      const others = [...(await boxes(page, '.grid text')), ...(await boxes(page, '.handle rect'))];
      for (const other of others) {
        const isApart =
          other.right <= label.left ||
          other.left >= label.right ||
          other.bottom <= label.top ||
          other.top >= label.bottom;
        expect(isApart, `${size.width} px, point ${point}`).toBe(true);
      }
    }
  }
});

test('the missing fabric is added with one press', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 7);
  await type(page, 'Size', '40');
  await expect(page.getByText('Not enough fabric')).toBeVisible();
  await page.getByRole('button', { name: /^Set [\d.]+ cm$/ }).click();
  await settled(page);
  await expect(page.getByText('Not enough fabric')).toHaveCount(0);
  await expect(size(page)).toHaveValue('40');
  await page.keyboard.press('Control+z');
  await expect(page.getByText('Not enough fabric')).toBeVisible();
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

for (const width of [2560, 1280, 1200, 390]) {
  test(`nothing over the drawing of a shifted shape is in the way at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await startWith(page, 'Vase');
    await choosePoint(page, 5);
    await page.locator('summary').filter({ hasText: 'Sideways shift' }).click();
    await type(page, 'To the right', '3');
    await settled(page);
    const boxOf = async (selector: string) => {
      const box = await page.locator(selector).boundingBox();
      if (box === null) throw new Error(`${selector} is not in view`);
      return { ...box, right: box.x + box.width, bottom: box.y + box.height };
    };
    const [drawing, tools] = [await boxOf('.drawing'), await boxOf('.drawing-tools')];
    expect(tools.y - drawing.y).toBeLessThan(20);
    expect(drawing.right - tools.right).toBeLessThan(20);

    const [label, seenFrom] = [await boxOf('.dimension text'), await boxOf('.seen-from')];
    const isApart =
      label.x >= seenFrom.right || label.right <= seenFrom.x || label.y >= seenFrom.bottom;
    expect(isApart).toBe(true);

    const before = await size(page).inputValue();
    await dragPoint(page, 5, { x: -30, y: 0 });
    await expect(size(page)).not.toHaveValue(before);
  });
}
