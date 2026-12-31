import { expect, type Page } from '@playwright/test';
import {
  choosePoint,
  controls,
  dragPoint,
  draw,
  field,
  goOnAt,
  goTo,
  patternLines,
  pointAt,
  settled,
  startCrocheting,
  startWith,
  test,
  type,
} from './helpers.ts';

const across = (page: Page) => field(page, 'Across');
const stitchesAround = (page: Page, count: number) =>
  page.locator('.panel').getByText(`${count} stitches around`, { exact: true });
const partRow = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Parts of the object' }).getByRole('button', {
    name: new RegExp(`^${name}`),
  });

test('dragging a point changes its size, the stitches and the pattern', async ({ page }) => {
  await startWith(page, 'Cone');
  const before = await patternLines(page);
  await dragPoint(page, 2, { x: 80, y: 0 });
  await settled(page);
  await expect(page.getByRole('heading', { name: 'Side', level: 2 })).toBeAttached();
  expect(Number(await across(page).inputValue())).toBeGreaterThan(11);
  await expect(stitchesAround(page, 60)).toHaveCount(0);
  expect(await patternLines(page)).not.toBe(before);
});

test('a dragged point stays under the pointer, and only what follows it moves along', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await page.keyboard.press('Tab');
  await choosePoint(page, 3);
  const places = () => Promise.all([1, 2, 3, 4, 5].map((number) => pointAt(page, number)));
  const before = await places();
  await page.mouse.move(before[2].x, before[2].y);
  await page.mouse.down();
  for (const [x, y] of [
    [20, 5],
    [43, 17],
    [31, 38],
  ]) {
    await page.keyboard.down('Alt');
    await page.mouse.move(before[2].x + x, before[2].y + y);
    const now = await places();
    expect(Math.hypot(now[2].x - before[2].x - x, now[2].y - before[2].y - y)).toBeLessThan(1);
    for (const earlier of [0, 1]) {
      expect(
        Math.hypot(now[earlier].x - before[earlier].x, now[earlier].y - before[earlier].y),
      ).toBeLessThan(1);
    }
    for (const later of [3, 4]) {
      expect(Math.abs(now[later].y - before[later].y - y)).toBeLessThan(1);
      expect(Math.abs(now[later].x - before[later].x)).toBeLessThan(1);
    }
  }
  await page.mouse.up();
  await page.keyboard.up('Alt');
});

test('points are taken where sizes stand, and sizes where they are free', async ({ page }) => {
  await startWith(page, 'Round hat');
  await draw(page);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  const crown = page.getByRole('button', { name: /^End of Crown/ });
  const mark = await crown.locator('.body-mark').boundingBox();
  if (mark === null) throw new Error('The end of Crown is not in view');
  const [x, y] = [mark.x + mark.width / 2, mark.y + mark.height / 2];
  const covered = await page.locator('.drawing .tag').evaluateAll(
    (tags, [left, top]) =>
      tags.filter((tag) => {
        const box = tag.getBoundingClientRect();
        return box.left < left && left < box.right && box.top < top && top < box.bottom;
      }).length,
    [x, y],
  );
  expect(covered).toBe(1);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 30, y, { steps: 5 });
  await page.mouse.up();
  await expect(crown).toHaveAttribute('aria-pressed', 'true');
  await expect(crown).not.toHaveAccessibleName(/53\.4/);
  await page.keyboard.press('Control+z');
  await expect(crown).toHaveAccessibleName(/53\.4/);
  await page.keyboard.press('ArrowLeft');
  await expect(crown).not.toHaveAccessibleName(/53\.4/);

  await page
    .locator('.drawing')
    .getByRole('button', { name: /^Length of Crown/ })
    .click();
  await expect(page.locator('.drawing').getByRole('textbox')).toBeFocused();
});

test('of two points close together the one under the pointer is taken', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  for (const number of [4, 5, 4]) {
    await dragPoint(page, number, { x: -15, y: 0 });
    await expect(page.getByTestId(`point-${number}`)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Control+z');
  }
});

test('a side is chosen as well as the point at its end, however short it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  const [from, to] = [await pointAt(page, 4), await pointAt(page, 5)];
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const [side, end] = [page.getByTestId('side-4'), page.getByTestId('point-5')];
  await page.mouse.move(middle.x, middle.y);
  await expect(side).toHaveClass(/over/);
  await expect(side).toHaveAttribute('aria-pressed', 'false');
  // A second press must not meet anything else.
  for (let i = 0; i < 2; i++) {
    await page.mouse.click(middle.x, middle.y);
    await expect(side).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.point')).toHaveCount(7);
  }
  await expect(field(page, 'Name of the part')).toHaveValue('Cylinder');
  await expect(page.getByRole('radio', { name: 'Its side' })).toBeChecked();
  const before = Object.values(await controls(page));

  await page.mouse.click(to.x, to.y);
  await expect(end).toHaveAttribute('aria-pressed', 'true');
  await expect(side).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('radio', { name: 'Point at its end' })).toBeChecked();
  expect(Object.values(await controls(page))).toEqual(before);

  await page.getByRole('radio', { name: 'Point at its end' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(side).toHaveAttribute('aria-pressed', 'true');
});

test('a side after what is crocheted becomes another curve', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '21\u00a0HDC, INC');
  await goTo(page, 'Shape');
  await draw(page);
  await expect(page.getByTestId('point-6')).toHaveAccessibleName(/crocheted already/);
  await page.getByTestId('side-6').focus();
  await page.getByLabel('Straight').check();
  await expect(page.getByLabel('Straight')).toBeChecked();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
});

test('a part after what is crocheted is resized, also if it was as wide as that', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '41\u00a0HDC, INC');
  await goTo(page, 'Shape');
  await partRow(page, 'Cylinder').click();
  await expect(page.getByLabel('As wide as where it begins')).toBeChecked();
  await type(page, 'Around', '55');
  await expect(field(page, 'Around')).toHaveValue('55');
  await expect(page.getByLabel('As wide as where it begins')).not.toBeChecked();
  await partRow(page, 'Crown').click();
  await expect(field(page, 'Around')).toHaveValue('51.6');
});

test('what is crocheted stays as drawn when the part after it is resized, also while dragging', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '54\u00a0HDC, INC');
  await goTo(page, 'Shape');
  await draw(page);
  await choosePoint(page, 5);
  const drawn = async () => {
    const line = await page.getByTestId('side-3').locator('.line').getAttribute('d');
    return line?.match(/[\d.]+/g)?.map(Number) ?? [];
  };
  const before = await drawn();
  const expectAsBefore = async () => {
    expect(await drawn()).toEqual(before.map((at) => expect.closeTo(at, 0)));
  };
  await type(page, 'Around', '54');
  await expect(field(page, 'Around')).toHaveValue('54');
  await expect(page.getByTestId('point-4')).toHaveAccessibleName(/51.6 cm around.*with a corner/);
  await expectAsBefore();

  const at = await pointAt(page, 5);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 30, at.y, { steps: 5 });
  expect((await pointAt(page, 5)).x).toBeGreaterThan(at.x + 20);
  await expectAsBefore();
  await page.mouse.up();
  await expectAsBefore();
});

test('an edit that would change what is crocheted is refused with a word', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await partRow(page, 'Shoulder').click();
  await page.locator('summary', { hasText: 'Extra fabric' }).click();
  await type(page, 'More stitches than lie flat', '50');
  await partRow(page, 'Crown').click();
  await type(page, 'More stitches than lie flat', '100');
  await startCrocheting(page);
  const shoulder = page.locator('.lines [role="group"]').filter({ hasText: 'Shoulder' });
  await shoulder.getByRole('option').nth(3).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await goTo(page, 'Shape');
  await partRow(page, 'Crown').click();
  await page.locator('summary', { hasText: 'Extra fabric' }).click();
  await type(page, 'More stitches than lie flat', '5');
  const refusal = page.getByText('That would change Shoulder, which is crocheted');
  await expect(refusal).toBeVisible();
  await expect(field(page, 'More stitches than lie flat')).toHaveValue('100');
  await type(page, 'Around', '53');
  await expect(refusal).toHaveCount(0);
});

test('a side that would leave no room cannot be chosen', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  await page.getByTestId('side-1').focus();
  await page.getByLabel('Oval').check();
  await expect(page.getByLabel('Out', { exact: true })).toBeChecked();
  await expect(page.getByLabel('In', { exact: true })).toBeDisabled();
  await expect(page.getByText(/^Bulging the other way, it would run into/)).toBeVisible();
});

test('a side becomes another curve and leaves the points and the other sides', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  await page.getByTestId('side-2').focus();
  const drawn = () =>
    page
      .locator('.side .line')
      .evaluateAll((lines) => lines.map((line) => line.getAttribute('d')?.match(/[\d.]+/g)));
  const before = await drawn();
  await page.getByLabel('Straight').check();
  await expect.poll(async () => (await drawn())[1]).not.toEqual(before[1]);
  const after = await drawn();
  for (const other of [0, 2, 3, 4, 5]) {
    after[other]?.forEach((at, i) => {
      expect(Math.abs(Number(at) - Number(before[other]?.[i]))).toBeLessThan(0.3);
    });
  }
  await expect(page.getByTestId('point-2')).toHaveAccessibleName(/with a corner/);
});

test('the pattern is not called done before its lines are there', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await type(page, 'Across', '20');
  const before = await patternLines(page);
  await goTo(page, 'Stitches');
  await settled(page);
  const listedWhenDone = await page.locator('.pattern').evaluateHandle((panel) => {
    const listed: (string | null | undefined)[] = [];
    new MutationObserver(() => {
      if (panel.ariaBusy === 'false') listed.push(panel.querySelector('.lines')?.textContent);
    }).observe(panel, { attributeFilter: ['aria-busy'] });
    return listed;
  });
  const lines = () => page.locator('.lines').evaluate((element) => element.textContent);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(lines).not.toBe(before);
  await settled(page);
  expect(await listedWhenDone.jsonValue()).toEqual([await lines()]);
});

test('typed sizes are exact, take units, and stitches follow from them', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await type(page, 'Across', '20 cm');
  await expect(stitchesAround(page, 121)).toBeVisible();
  await type(page, 'Across', '4 in');
  await expect(across(page)).toHaveValue('10.2');
  await type(page, 'Around', '52');
  await expect(stitchesAround(page, 100)).toBeVisible();

  const around = field(page, 'Around');
  await around.fill('wide');
  await around.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Type a number');
  await around.press('Escape');
  await expect(around).toHaveValue('52');
});

test('what is typed is kept when something in the drawing is pressed', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  await partRow(page, 'Belly').click();
  await field(page, 'Around').fill('50');
  const rim = await pointAt(page, 5);
  await page.mouse.click(rim.x, rim.y);
  await expect(field(page, 'Name of the part')).toHaveValue('Rim');
  await expect(partRow(page, 'Belly')).toBeVisible();
  await field(page, 'Name of the part').fill('Lip');
  await dragPoint(page, 4, { x: 20, y: 0 });
  await expect(partRow(page, 'Lip')).toBeVisible();
  await field(page, 'Name of the part').fill('Throat');
  const [bottom, belly] = [await pointAt(page, 1), await pointAt(page, 2)];
  await page.mouse.click((bottom.x + belly.x) / 2, belly.y);
  await expect(field(page, 'Name of the part')).toHaveValue('Bottom');
  await expect(partRow(page, 'Throat')).toBeVisible();
  await partRow(page, 'Belly').click();
  await expect(field(page, 'Around')).toHaveValue('50');
});

test('sizes are typed in the drawing, one after the other', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  const tag = (name: RegExp) => page.locator('.drawing').getByRole('button', { name });
  await tag(/^Around at the end of Belly/).click();
  const typed = page.locator('.drawing').getByRole('textbox');
  await expect(typed).toBeFocused();
  await page.keyboard.type('45');
  await page.keyboard.press('Tab');
  await expect(typed).toHaveAccessibleName(/^Length of Neck/);
  await page.keyboard.type('9');
  await page.keyboard.press('Enter');
  await expect(tag(/^Length of Neck along the fabric, 9 cm/)).toBeFocused();
  await expect(tag(/^Around at the end of Belly, 45 cm/)).toBeVisible();
  await expect(field(page, 'Name of the part')).toHaveValue('Neck');

  await page.keyboard.press('Enter');
  await page.keyboard.type('much');
  await page.keyboard.press('Enter');
  await expect(page.locator('.drawing').getByRole('alert')).toContainText('Type a number');
  await page.keyboard.press('Escape');
  await expect(tag(/^Length of Neck along the fabric, 9 cm/)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();

  await page.keyboard.press('Control+z');
  await expect(tag(/^Around at the end of Belly, 45 cm/)).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(tag(/^Around at the end of Belly, 45 cm/)).toHaveCount(0);
});

test('a part that is as wide as where it begins stays so', async ({ page }) => {
  await startWith(page, 'Round hat');
  const even = page.getByLabel('As wide as where it begins');
  await partRow(page, 'Wall').click();
  await expect(even).toBeChecked();
  await partRow(page, 'Crown').click();
  await type(page, 'Around', '60');
  await partRow(page, 'Wall').click();
  await expect(field(page, 'Around')).toHaveValue('60');

  await even.uncheck();
  await type(page, 'Around', '50');
  await partRow(page, 'Crown').click();
  await expect(field(page, 'Around')).toHaveValue('60');
  await partRow(page, 'Wall').click();
  await even.check();
  await expect(field(page, 'Around')).toHaveValue('60');
});

test('a part that is let go stays so', async ({ page }) => {
  await startWith(page, 'Round hat');
  const even = page.getByLabel('As wide as where it begins');
  await partRow(page, 'Wall').click();
  await even.uncheck();
  await page.keyboard.press('Control+z');
  await expect(even).toBeChecked();
  await page.keyboard.press('Control+Shift+z');
  await expect(even).not.toBeChecked();
  await partRow(page, 'Crown').click();
  await page.getByRole('button', { name: 'Split in two' }).click();
  await settled(page);
  await page.reload();
  await partRow(page, 'Part 2').click();
  await type(page, 'Around', '60');
  await partRow(page, 'Wall').click();
  await expect(even).not.toBeChecked();
  await expect(field(page, 'Around')).toHaveValue('53.4');
});

test('an object goes on after its last part, unless its end is closed', async ({ page }) => {
  await startWith(page, 'Round hat');
  await draw(page);
  const add = page.getByRole('button', { name: 'Add a part at the end' });
  await add.click();
  await expect(field(page, 'Name of the part')).toHaveValue('Part 3');
  await expect(page.getByTestId('point-4')).toBeInViewport();
  await expect(page.getByTestId('point-4')).toHaveAttribute('aria-pressed', 'true');
  await settled(page);
  await page.locator('.row.whole').click();
  await page.getByLabel('Pulled closed').check();
  await expect(add).toHaveCount(0);
  await expect(page.getByRole('button', { name: /closed end/ })).toBeDisabled();
});

test('a part is renamed, split and removed', async ({ page }) => {
  await startWith(page, 'Vase');
  await partRow(page, 'Neck').click();
  await type(page, 'Name of the part', 'Long and very slender neck that hardly ends');
  await expect(partRow(page, 'Long and very')).toBeVisible();
  await page.getByRole('button', { name: 'Split in two' }).click();
  await expect(page.locator('.parts li')).toHaveCount(6);
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.parts li')).toHaveCount(5);
  await partRow(page, 'Long and very').click();
  await type(page, 'Name of the part', '');
  await expect(partRow(page, 'Part 3')).toBeVisible();
});

test('a new gauge changes the stitches and keeps the sizes', async ({ page }) => {
  await startWith(page, 'Cone');
  await partRow(page, 'Side').click();
  await expect(stitchesAround(page, 60)).toBeVisible();
  await page.locator('.yarn').click();
  await type(page, 'Width of 10 stitches', '26 mm');
  await partRow(page, 'Side').click();
  await expect(stitchesAround(page, 121)).toBeVisible();
  await expect(across(page)).toHaveValue('10');
});

test('the pattern calls the stitch what the user calls it', async ({ page }) => {
  await startWith(page, 'Cone');
  const before = await patternLines(page);
  await page.locator('.yarn').click();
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
  await page.locator('.yarn').click();
  await expect(page.getByText(/^Measured on an earlier hat/).first()).toBeVisible();
  const kind = page.getByLabel('Kind of stitch');
  await kind.fill('treble crochet (US)');
  await kind.press('Enter');
  await expect(page.getByText(/^Estimated and not measured.* 50\s%/)).toBeVisible();
  await expect(page.locator('.yarn')).toContainText('estimated');
  await expect(field(page, 'Height of 10 rows')).toHaveValue('8');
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
  await draw(page);
  await partRow(page, 'Crown').click();
  await expect(page.getByRole('radio', { name: 'Smooth', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Extra smooth' })).toBeDisabled();
  await expect(page.getByText(/^Extra smooth cannot be: one of the two sides/)).toBeVisible();
  await expect(page.locator('.handle')).toHaveCount(0);

  await page.getByLabel('Free', { exact: true }).check();
  await expect(page.locator('.handle')).toHaveCount(2);
  await page.getByRole('radio', { name: 'Extra smooth' }).check();
  await dragPoint(page, 2, { x: 30, y: 20 });
  await expect(page.getByRole('radio', { name: 'Extra smooth' })).toBeChecked();
  await expect(page.getByLabel('Free', { exact: true })).toBeChecked();

  await page.getByLabel('Straight').check();
  await expect(page.getByText(/^Extra smooth does not hold now/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Extra smooth' })).toBeChecked();
  await expect(page.getByTestId('point-2')).toHaveAccessibleName(/does not hold now/);
});

test('a tube starts with a chain', async ({ page }) => {
  await startWith(page, 'Cone');
  await partRow(page, 'Start').click();
  await type(page, 'Across', '10');
  await expect(partRow(page, 'Start')).toContainText('Chain');
  const lines = await patternLines(page);
  expect(lines).toContain('Chain 60 and join them into a ring');
  expect(lines).toContain('60 HDC, one in each chain');
  await goTo(page, 'Stitches');
  await type(page, 'Stitch', '1');
  await expect(page.locator('.facts').first()).toContainText('Worked intochain 1');
});

test('undo and redo take back whole drags', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const before = await across(page).inputValue();
  await dragPoint(page, 3, { x: 50, y: 10 });
  const dragged = await across(page).inputValue();
  expect(dragged).not.toBe(before);
  await page.keyboard.press('Control+z');
  await expect(across(page)).toHaveValue(before);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(across(page)).toHaveValue(dragged);
});

test('undoing during a drag takes back the drag alone', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const before = await across(page).inputValue();
  await type(page, 'Across', '14.3');
  const at = await pointAt(page, 3);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y, { steps: 5 });
  await expect(across(page)).not.toHaveValue('14.3');
  await page.keyboard.press('Control+z');
  await expect(across(page)).toHaveValue('14.3');
  await page.mouse.move(at.x + 80, at.y, { steps: 5 });
  await page.mouse.up();
  await expect(across(page)).toHaveValue('14.3');
  await page.keyboard.press('Control+z');
  await expect(across(page)).toHaveValue(before);
  await page.keyboard.press('Control+Shift+z');
  await expect(across(page)).toHaveValue('14.3');
});

test('a dragged point stays under the pointer when the view changes', async ({ page }) => {
  await startWith(page, 'Vase');
  for (const number of [3, 1]) {
    await choosePoint(page, number);
    const at = await pointAt(page, number);
    const isUnder = async (x: number, y: number) => {
      const now = await pointAt(page, number);
      expect(Math.hypot(now.x - x, now.y - y)).toBeLessThan(1.5);
    };
    await page.keyboard.down('Alt');
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 30, at.y - 10, { steps: 3 });
    await page.mouse.wheel(0, -200);
    await page.mouse.move(at.x + 40, at.y - 20, { steps: 3 });
    await isUnder(at.x + 40, at.y - 20);
    await page.locator('.drawing').getByRole('button', { name: 'Show all of it' }).press('Enter');
    await page.setViewportSize({ width: 1100, height: 640 });
    await expect
      .poll(() => page.locator('.drawing > svg').evaluate(({ clientHeight }) => clientHeight))
      .toBeLessThan(450);
    await page.mouse.move(at.x + 20, at.y - 30, { steps: 3 });
    await isUnder(at.x + 20, at.y - 30);
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await page.setViewportSize({ width: 1280, height: 720 });
  }
});

test('points snap to round values of the size that is shown', async ({ page }) => {
  await startWith(page, 'Vase');
  for (const [x, label] of [
    [23, 'Around'],
    [-31, 'Around'],
    [17, 'Across'],
  ] as const) {
    if (label === 'Across')
      await page.getByRole('button', { name: 'cm around', exact: true }).click();
    await dragPoint(page, 3, { x, y: 0 });
    expect(Number(await field(page, label).inputValue()) % 0.5).toBe(0);
  }
});

test('a point dragged out of view is brought back with the object', async ({ page }) => {
  await startWith(page, 'Cone');
  await draw(page);
  const { y } = await pointAt(page, 2);
  await dragPoint(page, 2, { x: 0, y: 700 - y + 200 });
  await expect(page.getByTestId('point-2')).toBeInViewport();
  const drawing = await page.locator('.drawing').boundingBox();
  await expect
    .poll(async () => (await pointAt(page, 2)).y)
    .toBeLessThan((drawing?.y ?? 0) + (drawing?.height ?? 0));
});

test('keys on the buttons of the drawing leave the shape alone', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 2);
  await page.getByText('Outline').click();
  await type(page, 'Square', '50');
  await page.getByLabel('Front', { exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mode-bar').getByLabel('Side')).toBeChecked();
  const around = await field(page, 'Around').inputValue();
  await page.locator('.drawing').getByRole('button', { name: 'Zoom in' }).click();
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('point-2')).toBeVisible();
  await expect(field(page, 'Around')).toHaveValue(around);
});

test('the shape can be edited from the keyboard alone', async ({ page }) => {
  await startWith(page, 'Cone');
  await page.getByRole('button', { name: 'Edit drawing' }).press('Enter');
  await choosePoint(page, 2);
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(across(page)).toHaveValue('12.2');
  // Repeated presses are one step back.
  await page.keyboard.press('Control+z');
  await expect(across(page)).toHaveValue('10');
  for (const key of ['Enter', ' ']) {
    await page.keyboard.press('Escape');
    await expect(across(page)).toHaveCount(0);
    await page.keyboard.press(key);
    await expect(across(page)).toHaveValue('10');
  }
  await page.getByRole('button', { name: 'Split in two' }).press('Enter');
  await expect(page.getByTestId('point-3')).toBeVisible();
  await choosePoint(page, 2);
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('point-3')).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Edit drawing' })).toBeVisible();
});

test('a side can be bent, and a click on the chosen one adds a point', async ({ page }) => {
  await startWith(page, 'Cone');
  await draw(page);
  const [from, to] = [await pointAt(page, 1), await pointAt(page, 2)];
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  await page.mouse.click(middle.x, middle.y);
  await expect(page.getByLabel('Out', { exact: true })).toBeDisabled();
  await page.getByLabel('Round', { exact: true }).check();
  await expect(page.getByLabel('Out', { exact: true })).toBeChecked();
  await page.getByLabel('In', { exact: true }).check();
  await page.getByLabel('Straight').check();

  await page.getByTestId('side-1').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('point-2')).toHaveAccessibleName(/32 cm around/);
  await page.keyboard.press('Control+z');

  await expect(page.getByTestId('point-3')).toHaveCount(0);
  await page.mouse.click(middle.x, middle.y);
  await expect(page.getByTestId('point-3')).toBeVisible();
  await expect(page.getByTestId('point-2')).toHaveAttribute('aria-pressed', 'true');
});

test('an outline is stretched and shifted from above, and keeps its size around', async ({
  page,
}) => {
  await startWith(page, 'Basket');
  await draw(page);
  await page.getByRole('radio', { name: 'Above' }).check();
  await partRow(page, 'Wall').click();
  const around = await field(page, 'Around').inputValue();
  const drag = async (selector: string, x: number, y: number) => {
    const box = await page.locator(selector).boundingBox();
    if (box === null) throw new Error(`${selector} is not in view`);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + x, at.y + y, { steps: 5 });
    await page.mouse.up();
  };
  await drag('[data-testid="handle-width"] rect', 50, 0);
  await expect(page.locator('.counted')).toContainText(' × ');
  await expect(field(page, 'Around')).toHaveValue(around);
  await expect(page.locator('summary', { hasText: 'Outline' })).toContainText('Not round');

  const outline = await page.getByTestId('outline-3').locator('.line').boundingBox();
  if (outline === null) throw new Error('The outline is not in view');
  await page.mouse.move(outline.x + 1, outline.y + outline.height / 2);
  await page.mouse.down();
  await page.mouse.move(outline.x + 41, outline.y + outline.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('summary', { hasText: 'Sideways shift' })).not.toContainText('None');
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
});

test('a shape that cannot be made is drawn, explained and can be put right', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const pattern = await patternLines(page);
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1.5');
  await expect(
    page
      .locator('.findings')
      .getByRole('button', { name: /Cannot be crocheted Not enough fabric/ }),
  ).toBeVisible();
  await expect(page.locator('.findings')).toContainText('Brim is set to 1.5 cm of fabric');
  await expect(page.getByTestId('mark')).toHaveCount(1);
  await expect(partRow(page, 'Brim')).toContainText('1.5 cm long');
  await expect(page.locator('.totals')).toContainText('– stitches');
  expect(await patternLines(page)).toBe(pattern);
  await goTo(page, 'Stitches');
  await expect(page.getByText('This is the pattern from before the change')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeDisabled();

  await goTo(page, 'Shape');
  await dragPoint(page, 6, { x: 0, y: 60 });
  await settled(page);
  await expect(page.getByText('Not enough fabric')).toHaveCount(0);
  await goTo(page, 'Stitches');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeEnabled();
});

const boxes = (page: Page, selector: string) =>
  page.locator(`.drawing ${selector}`).evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
type Box = Awaited<ReturnType<typeof boxes>>[number];

const isApart = (a: Box, b: Box) =>
  a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;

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
  const [note] = await boxes(page, '.mat-note');
  for (const other of [...marks, ...(await boxes(page, '.tag'))]) {
    expect(isApart(other, note), JSON.stringify([other, note])).toBe(true);
  }
});

test('sizes cover neither each other nor points nor buttons', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await draw(page);
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    // Wide numbers take the most room.
    for (const unit of ['cm', 'inches']) {
      await page.locator('.row.whole').click();
      await page.getByRole('radio', { name: unit, exact: true }).check();
      const tags = await boxes(page, '.tag');
      const others = await boxes(page, ':is(.body-mark, .mark .back, .views button)');
      expect(tags).toHaveLength(13);
      tags.forEach((tag, i) => {
        for (const other of [...others, ...tags.slice(i + 1)]) {
          const places = JSON.stringify([tag, other]);
          expect(isApart(tag, other), `${size.width} px, ${unit}: ${places}`).toBe(true);
        }
      });
    }
  }
});

test('the missing fabric is previewed and added with one press', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 7);
  await type(page, 'Across', '40');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  const remedy = page.getByRole('button', { name: /^Set [\d.]+ cm$/ });
  await expect(page.locator('.proposal')).toHaveCount(0);
  await remedy.hover();
  await expect(page.locator('.proposal')).toBeVisible();
  await remedy.click();
  await settled(page);
  await expect(page.getByText('Not enough fabric')).toHaveCount(0);
  await expect(page.locator('.proposal')).toHaveCount(0);
  await expect(across(page)).toHaveValue('40');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
});

test('an outline that takes too much fabric is drawn, and is there after a reload', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 4);
  await page.getByText('Outline').click();
  await type(page, 'Lobes', '40');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await settled(page);
  await page.reload();
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await draw(page);
  await expect(page.getByTestId('point-7')).toBeVisible();
});

test('outline, shift, extra fabric, end and spread all change the pattern', async ({ page }) => {
  await startWith(page, 'Round hat');
  await partRow(page, 'Wall').click();
  const open = (title: string) => page.locator('summary', { hasText: title }).click();
  const steps: readonly (readonly [string, () => Promise<unknown>])[] = [
    ['square', () => open('Outline').then(() => type(page, 'Square', '100'))],
    ['shift', () => open('Sideways shift').then(() => type(page, 'To the right', '3'))],
    [
      'fabric',
      () => open('Extra fabric').then(() => type(page, 'More stitches than lie flat', '20')),
    ],
    ['whole', () => page.locator('.row.whole').click()],
    ['end', () => page.getByLabel('Pulled closed').check()],
    ['spread', () => type(page, 'Spread of increases', '0')],
  ];
  for (const [name, change] of steps) {
    const before = await patternLines(page);
    await change();
    await settled(page);
    if (name !== 'whole') expect(await patternLines(page), name).not.toBe(before);
  }
});
