import { expect, type Page } from '@playwright/test';
import { field, patternLines, settled, test } from './helpers.ts';

async function begin(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'New object' }).click();
  await expect(page.locator('.grid')).toBeAttached();
  const box = await page.locator('.drawing > svg').boundingBox();
  if (box === null) throw new Error('The sheet is not in view');
  /** Clicks beside the centre line, by pixels. */
  return (x: number, y: number) => page.mouse.click(box.x + box.width / 2 + x, box.y + y);
}
const points = (page: Page) => page.getByTestId('pen-point');
const parts = (page: Page) => page.locator('.parts li');

test('a hat is drawn with clicks and ended with a double click', async ({ page }) => {
  const click = await begin(page);
  await click(2, 80);
  await page.getByRole('radio', { name: 'Oval' }).check();
  await click(150, 220);
  await page.getByRole('radio', { name: 'Straight' }).check();
  await click(150, 330);
  await click(200, 370);
  await expect(points(page)).toHaveCount(4);
  await click(201, 370);
  await settled(page);
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(parts(page)).toHaveCount(4);
  await expect(parts(page).nth(3)).toContainText('Part 3');
  expect(await patternLines(page)).toContain('Magic ring');
  await page.goto('/');
  await expect(page.getByRole('link', { name: /^New object .*\d{4}/ })).toBeVisible();
});

test('a tube is typed from the keyboard alone', async ({ page }) => {
  await begin(page);
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(1);
  await page.keyboard.type('12.5');
  await page.keyboard.press('Tab');
  await page.keyboard.type('30');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(2);
  await page.keyboard.press('Enter');
  await settled(page);
  await parts(page).nth(1).getByRole('button').click();
  await expect(field(page, 'Around')).toHaveValue('30');
  await expect(field(page, 'Along the fabric')).toHaveValue('12.5');
  expect(await patternLines(page)).toContain('Chain');
});

test('a size can be typed right after choosing the kind of side', async ({ page }) => {
  const click = await begin(page);
  await click(0, 100);
  await page.getByRole('radio', { name: 'Round' }).check();
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(2);
});

test('a click on the centre line closes the object', async ({ page }) => {
  const click = await begin(page);
  await click(0, 100);
  await click(120, 200);
  await click(1, 300);
  await settled(page);
  await page.locator('.row.whole').click();
  await expect(page.getByLabel('Pulled closed')).toBeChecked();
  await expect(parts(page)).toHaveCount(3);
});

for (const [way, end] of [
  [
    'a double click on the centre line',
    async (page) => {
      const box = await page.locator('.drawing > svg').boundingBox();
      if (box === null) throw new Error('The sheet is not in view');
      await page.mouse.dblclick(box.x + box.width / 2, box.y + 300);
    },
  ],
  ['Done', (page) => page.getByRole('button', { name: 'Done' }).dblclick()],
  [
    'Enter held down',
    (page) =>
      page.locator('.pen').evaluate((element) => {
        for (let i = 0; i < 3; i++) {
          element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }
      }),
  ],
] satisfies [string, (page: Page) => Promise<unknown>][]) {
  test(`${way} makes one object`, async ({ page }) => {
    const click = await begin(page);
    await click(0, 100);
    await click(120, 200);
    await end(page);
    await settled(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^New object .*\d{4}/ })).toHaveCount(1);
  });
}

test('an object is made even if the others cannot be read', async ({ page }) => {
  const click = await begin(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.getAll = () => {
      throw new DOMException('Damaged', 'UnknownError');
    };
  });
  await click(50, 100);
  await click(120, 200);
  await page.getByRole('button', { name: 'Done' }).click();
  await settled(page);
  await expect(parts(page)).toHaveCount(2);
});

test('what is typed comes into view, whatever its size', async ({ page }) => {
  const click = await begin(page);
  const areInView = async () => {
    const sheet = await page.locator('.drawing > svg').boundingBox();
    if (sheet === null) throw new Error('The sheet is not in view');
    for (const point of await points(page).all()) {
      const { x, y } = (await point.boundingBox()) ?? { x: -1, y: -1 };
      expect(x > sheet.x && x < sheet.x + sheet.width, `across: ${x}`).toBe(true);
      expect(y > sheet.y && y < sheet.y + sheet.height, `down: ${y}`).toBe(true);
    }
  };
  await click(100, 100);
  await page.mouse.wheel(0, -600);
  await page.keyboard.type('40');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(2);
  await expect(areInView).toPass();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.keyboard.type('300');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(1);
  await expect(areInView).toPass();
  await page.keyboard.type('500');
  await page.keyboard.press('Enter');
  await expect(points(page)).toHaveCount(2);
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Show all of it' }).click();
  await expect(areInView).toPass();
});

test('points are taken back one by one, and survive a reload', async ({ page }) => {
  const click = await begin(page);
  await click(0, 100);
  await click(120, 100);
  await click(140, 200);
  await page.keyboard.press('Control+z');
  await expect(points(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(points(page)).toHaveCount(3);
  await page.reload();
  await expect(points(page)).toHaveCount(3);
  for (const left of [2, 1, 0]) {
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(points(page)).toHaveCount(left);
  }
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('link', { name: 'All objects' }).click();
  await page.getByRole('link', { name: 'New object' }).click();
  await expect(page.locator('.grid')).toBeAttached();
  await expect(points(page)).toHaveCount(0);
  await click(0, 100);
  await click(120, 100);
  await page.getByRole('button', { name: 'Done' }).click();
  await settled(page);
  await page.goto('/#/new');
  await expect(points(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled();
});

test('what cannot be drawn is refused with a reason', async ({ page }) => {
  const click = await begin(page);
  await click(0, 100);
  await click(1, 200);
  await expect(page.getByRole('alert')).toContainText('Go away from the centre line');
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  await page.keyboard.type('60');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('too short');
  await expect(points(page)).toHaveCount(1);
});
