import { createHash } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { choosePoint, goTo, objectShown, settled, startWith, type } from './helpers.ts';

const objectOf = (page: Page) => page.getByRole('region', { name: 'Object', exact: true });
const about = (page: Page) => page.getByRole('complementary', { name: 'The chosen stitch' });

async function lookAt(page: Page, name: string) {
  await startWith(page, name);
  await goTo(page, 'Stitches');
  await settled(page);
}
const picture = (page: Page) => page.getByRole('application');
const options = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option');
const chosenLine = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option', { selected: true });
const stitchNumber = async (page: Page) =>
  Number(await page.getByRole('textbox', { name: 'Stitch', exact: true }).inputValue());

/** Waits until the object is drawn and no longer turns, and returns what it looks like. */
async function look(page: Page): Promise<string> {
  await objectShown(page);
  let last = '';
  await expect(async () => {
    const next = createHash('sha256')
      .update(await picture(page).screenshot())
      .digest('hex');
    const isStill = next === last;
    last = next;
    expect(isStill).toBe(true);
  }).toPass();
  return last;
}

/** The stitches that each line makes, counted from what the lines say. */
async function stretches(page: Page) {
  const lines = await options(page).allTextContents();
  let made = 0;
  return lines.map((text) => {
    const [, count = '1', code] = /([\d,]+)? ?(HDC|INC|DEC)/.exec(text) ?? [];
    const each = code === 'INC' ? 2 : code === undefined ? 0 : 1;
    const first = made + 1;
    made += Number(count.replace(',', '')) * each;
    return { text, first, last: made };
  });
}

test('a stitch on the object leads to its instruction, and an instruction to its stitches', async ({
  page,
}) => {
  await lookAt(page, 'Vase');
  await look(page);
  const lines = await stretches(page);
  await picture(page).click();
  await expect(chosenLine(page)).toBeInViewport();
  const picked = await stitchNumber(page);
  const line = lines.find(({ first, last }) => first <= picked && picked <= last);
  await expect(chosenLine(page)).toContainText(line?.text.split(/\d+ around/)[0] ?? '?');
  await expect(about(page).getByText('worked into')).toBeVisible();
  await expect(page.locator('.stitch-flag')).toBeVisible();

  const decrease = lines.findIndex(({ text }) => text.startsWith('DEC'));
  await options(page).nth(decrease).click();
  expect(await stitchNumber(page)).toBe(lines[decrease].first);
  await expect(about(page).locator('.facts')).toContainText('DEC');
  await page.keyboard.press('ArrowDown');
  await expect(chosenLine(page)).toContainText('HDC');
  expect(await stitchNumber(page)).toBe(lines[decrease].last + 1);
  await page.keyboard.press('Escape');
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(page.locator('.stitch-flag')).toBeHidden();
});

test('every stitch of a long run is found, and the way back to its line', async ({ page }) => {
  await lookAt(page, 'Round hat');
  const lines = await stretches(page);
  const longest = lines.reduce((a, b) => (b.last - b.first > a.last - a.first ? b : a));
  const inside = longest.first + 1000;
  expect(inside).toBeLessThan(longest.last);
  await type(page, 'Stitch', String(inside));
  await expect(chosenLine(page)).toContainText('number 1,001');
  await expect(chosenLine(page)).toBeInViewport();
  await page.getByRole('button', { name: 'Next stitch' }).click();
  await expect(chosenLine(page)).toContainText('number 1,002');
  await page.getByRole('slider', { name: 'Follow the spiral' }).press('Home');
  await expect(chosenLine(page)).toContainText('Magic ring');
  await page.getByRole('button', { name: 'Next increase or decrease' }).click();
  await expect(about(page).locator('.facts')).toContainText('INC first of the two');

  await page.getByRole('checkbox', { name: 'Show where rounds begin' }).check();
  await type(page, 'Stitch', String(inside));
  await expect(chosenLine(page)).toBeInViewport();
});

test('the object turns and goes back to the front', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  await picture(page).press('0');
  const front = await look(page);
  await picture(page).press('ArrowUp');
  expect(await look(page)).not.toBe(front);
  await picture(page).press('+');
  await picture(page).press('Shift+ArrowLeft');
  await picture(page).press('0');
  expect(await look(page)).toBe(front);
  const middle = await picture(page).boundingBox();
  if (middle === null) throw new Error('The object is not in view');
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.mouse.down();
  await page.mouse.move(middle.x + middle.width / 2 + 60, middle.y + middle.height / 2);
  await page.mouse.up();
  expect(await look(page)).not.toBe(front);
  await expect(chosenLine(page)).toHaveCount(0);
});

test('the difference leads to the stitch that is furthest off', async ({ page }) => {
  await lookAt(page, 'Ball');
  await page.getByRole('radio', { name: 'Difference' }).check();
  await expect(about(page).getByText('All stitches are off by less')).toBeVisible();
  const said = await about(page).getByText('The furthest is').textContent();
  const [amount] = /[\d.]+ mm (inside|outside)/.exec(said ?? '') ?? [];
  await about(page).getByRole('button', { name: 'Show it' }).click();
  await expect(about(page).locator('.facts')).toContainText(amount ?? '?');
});

test('a cut goes through the chosen stitch and tells its size', async ({ page }) => {
  await lookAt(page, 'Round hat');
  await type(page, 'Stitch', '2800');
  await page.getByRole('combobox', { name: 'Cut open' }).selectOption('Cut across');
  const cut = page.getByRole('region', { name: 'Cut' });
  await expect(cut).toContainText('Drawn17 cm × 17 cm');
  const slider = cut.getByRole('slider');
  await slider.press('Home');
  await expect(cut).not.toContainText('17 cm × 17 cm');
  await page.getByRole('combobox', { name: 'Cut open' }).selectOption('Cut lengthwise');
  await expect(cut).toContainText('Drawn17 cm × 16.5 cm');
});

test('the object of an earlier shape is marked as such', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await goTo(page, 'Stitches');
  await expect(objectOf(page).getByText('from before the change')).toBeVisible();
  await picture(page).click();
  await expect(chosenLine(page)).toHaveCount(0);
});

test('everything else works in a browser without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await lookAt(page, 'Vase');
  await expect(objectOf(page).getByText('cannot draw in 3D')).toBeVisible();
  await type(page, 'Stitch', '100');
  await expect(chosenLine(page)).toBeInViewport();
  await page.getByRole('combobox', { name: 'Cut open' }).selectOption('Cut across');
  await expect(page.getByRole('region', { name: 'Cut' })).toContainText('cm × ');
});

test('zooming with the buttons keeps the chosen stitch where it is', async ({ page }) => {
  await lookAt(page, 'Vase');
  await type(page, 'Stitch', '1500');
  await look(page);
  const ring = async () => {
    const box = await picture(page).locator('.stitch-flag').boundingBox();
    if (box === null) throw new Error('No stitch is marked');
    return box;
  };
  const before = await ring();
  for (let i = 0; i < 4; i++) {
    await objectOf(page).getByRole('button', { name: 'Zoom in' }).click();
    await picture(page).press('+');
  }
  await look(page);
  const after = await ring();
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(3);
});

test('a lengthwise cut is turned to when it is made', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  for (let i = 0; i < 8; i++) await picture(page).press('ArrowRight');
  const cut = page.getByRole('combobox', { name: 'Cut open' });
  await cut.focus();
  await cut.selectOption('Cut lengthwise');
  const made = await look(page);
  await page.getByRole('button', { name: 'Look straight at it' }).click();
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(made);
});

for (const [name, which] of [
  ['magic ring', /^Magic ring/],
  ['line inside a run', /^\d\d+ HDC/],
  ['taper', /^Over the remaining/],
  ['last line', /^Fasten off/],
] as const) {
  test(`a chosen ${name} stays chosen while the shape changes`, async ({ page }) => {
    await lookAt(page, 'Vase');
    await options(page).filter({ hasText: which }).first().click();
    const holds = async () => {
      await goTo(page, 'Stitches');
      await settled(page);
      await expect(chosenLine(page)).toHaveText(name === 'line inside a run' ? /HDC|INC/ : which);
      await goTo(page, 'Shape');
    };
    await goTo(page, 'Shape');
    await page.getByRole('button', { name: /^Belly \d/ }).click();
    await type(page, 'Across', '20');
    await holds();
    await page.getByRole('button', { name: 'Undo' }).click();
    await holds();
    await page.getByRole('button', { name: 'Redo' }).click();
    await holds();
    await page.locator('.row.whole').click();
    await page.getByRole('radio', { name: 'At the top' }).check();
    await holds();
  });
}
