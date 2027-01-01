import { test as base, expect, type Locator, type Page } from '@playwright/test';
import walledHat from './walled-hat.json' with { type: 'json' };

/**
 * On a busy machine Chromium can take up to a minute after its start before it draws anything, even
 * an empty page. Every worker waits for that once, before the time of its first test counts.
 */
export const test = base.extend<object, { firstFrames: undefined }>({
  firstFrames: [
    async ({ browser }, use) => {
      const page = await browser.newPage();
      await page.evaluate(
        () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
      );
      await page.close();
      await use(undefined);
    },
    { scope: 'worker', auto: true, timeout: 120_000 },
  ],
});

export async function startWith(page: Page, name: string, address = '/'): Promise<void> {
  await page.goto(address);
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeAttached();
  await settled(page);
}

export async function openFile(page: Page, file: unknown): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Project file').setInputFiles({
    name: 'object.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.getByRole('navigation', { name: 'Stages' })).toBeVisible();
}

/**
 * A hat of seven points that lie close together in places: with a wall of two rows between crown and
 * brim, lengths that are fixed along the fabric, and an edge that waves with extra fabric.
 */
export async function startWithWalledHat(page: Page): Promise<void> {
  await openFile(page, walledHat);
  await settled(page);
}

/** Waits for the pattern of the shape as it is, and for it to be saved. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator(':is(.findings, .pattern)[aria-busy="false"]')).toBeAttached();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeAttached();
}

export const goTo = (page: Page, stage: 'Design' | 'Crochet') =>
  page.getByRole('navigation', { name: 'Stages' }).getByRole('button', { name: stage }).click();

/** Accepts the pattern of the object that is open. */
export async function startCrocheting(page: Page): Promise<void> {
  await goTo(page, 'Crochet');
  await page.getByRole('button', { name: 'Start crocheting' }).click();
  await expect(done(page)).toBeVisible();
}

export const done = (page: Page) => page.locator('.crochet .done');

export const count = (page: Page) => page.getByRole('button', { name: /^Count, / });

/** Goes to how the object and its pattern are shown, which a phone has in its menu. */
export async function openView(page: Page): Promise<Locator> {
  const sheet = page.getByRole('region', { name: 'View', exact: true });
  if (await sheet.isVisible()) return sheet;
  const open = page.getByRole('button', { name: 'View', exact: true }).filter({ visible: true });
  const menu = page.getByRole('button', { name: 'View, name, colours and file' });
  await expect(open.or(menu).first()).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await open.click();
  return sheet;
}

/** Shows the object or its pattern in one of the ways that there are, or no longer. */
export async function show(
  page: Page,
  way: 'Drawn shape' | 'Spiral' | 'Cut open' | 'Split the pattern by round',
  isOn = true,
): Promise<void> {
  const sheet = await openView(page);
  await sheet.getByRole('checkbox', { name: way }).setChecked(isOn);
  await sheet.getByRole('button', { name: 'Close' }).click();
}

const options = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option');

/** How many stitches a text of the pattern makes, worked out from what it says. */
export function madeBy(text: string): number {
  let rest = text.replaceAll('\u00a0', ' ');
  for (;;) {
    const [whole, body, times] = /\[([^[\]]*)\] × (\d+)/.exec(rest) ?? [];
    if (whole === undefined) break;
    rest = rest.replace(whole, `${Number(times) * madeBy(body)} HDC`);
  }
  return [...rest.matchAll(/(\d+ )?(HDC|INC|DEC)/g)].reduce(
    (sum, [, count = '1', code]) => sum + Number(count) * (code === 'INC' ? 2 : 1),
    0,
  );
}

/** The stitches of each line. */
export async function stretches(page: Page) {
  let made = 0;
  return (await options(page).locator('.text').allTextContents()).map((text) => {
    const first = made + 1;
    made += madeBy(text);
    return { text, first, last: made };
  });
}

export const stitchNumber = async (page: Page) =>
  Number(
    /stitch ([\d,]+)$/
      .exec((await page.locator('.place-name').textContent()) ?? '')?.[1]
      .replace(',', ''),
  );

/** Chooses a stitch by its line in the list, and goes on from there with the arrow keys. */
export async function chooseStitch(page: Page, stitch: number): Promise<void> {
  const line = (await stretches(page)).findIndex(({ last }) => stitch <= last);
  await options(page).nth(line).click();
  const from = await stitchNumber(page);
  for (let i = 0; i < Math.abs(stitch - from); i++) {
    await page.keyboard.press(stitch > from ? 'ArrowRight' : 'ArrowLeft');
  }
  expect(await stitchNumber(page)).toBe(stitch);
}

/** What there is to say about the chosen stitch. */
export async function openDetails(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Details' }).click();
  return page.getByRole('region', { name: /^Stitch \d/ });
}

/** Stands in for a browser that refuses to store anything more. */
export const fillStorage = (page: Page) =>
  page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });

/** What is to be done now, and how much of the piece is made. */
export const toDo = async (page: Page) => {
  const now = await page.locator('.crochet .now').innerText();
  const [made] = await page.locator('.crochet .progress strong').allTextContents();
  return `${made}: ${now.replaceAll('\u00a0', ' ').replace(/\s+/g, ' ')}`;
};

/** Goes to the first line of the pattern that says something, and works on from there. */
export async function goOnAt(page: Page, text: string): Promise<void> {
  await page.locator('.lines').getByRole('option').filter({ hasText: text }).first().click();
  await page.getByRole('button', { name: 'I am here' }).click();
}

/** Opens what there is to choose about increases and decreases. */
export async function openIncreases(page: Page): Promise<void> {
  const details = page.locator('details', { hasText: 'Increases' });
  if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) {
    await details.locator('summary').click();
  }
}

/** Chooses how increases and decreases are placed, and waits for the pattern and the comparison. */
export async function placeBy(page: Page, way: 'Stitch by stitch' | 'Even rounds'): Promise<void> {
  await openIncreases(page);
  await page.getByRole('radio', { name: way }).check();
  await settled(page);
  await compared(page);
}

export const compared = (page: Page) =>
  expect(page.locator('.methods')).toHaveAttribute('aria-busy', 'false');

/** The button for everything that can be done with an object on the first page. */
export const menuOf = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`export or delete ${name}$`) });

/** Opens the menu of an object on the first page. */
export async function openMenu(page: Page, name: string): Promise<void> {
  await menuOf(page, name).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

export async function doWith(
  page: Page,
  name: string,
  action: 'Rename' | 'Duplicate' | 'Export' | 'Delete',
): Promise<void> {
  await openMenu(page, name);
  await page.getByRole('dialog').getByRole('button', { name: action }).click();
}

/** Goes to the drawing, unless that is where it is. */
export async function draw(page: Page): Promise<void> {
  const edit = page.getByRole('button', { name: 'Edit drawing' });
  const done = page.getByRole('button', { name: 'Done' });
  await expect(edit.or(done)).toBeVisible();
  if (await edit.isVisible()) await edit.click();
  await expect(page.getByTestId('point-1')).toBeAttached();
}

export async function objectShown(page: Page): Promise<void> {
  const object = page.getByRole('region', { name: 'Object', exact: true });
  await expect(object.locator('canvas')).toBeVisible();
  await expect(object.getByText('Getting the object ready')).toHaveCount(0);
}

export async function centreOf(page: Page, testId: string, part: string) {
  const box = await page.getByTestId(testId).locator(part).boundingBox();
  if (box === null) throw new Error(`${testId} is not in view`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export const pointAt = (page: Page, number: number) =>
  centreOf(page, `point-${number}`, '.body-mark');

export async function dragPoint(
  page: Page,
  number: number,
  by: { readonly x: number; readonly y: number },
): Promise<void> {
  await draw(page);
  const from = await pointAt(page, number);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

export async function choosePoint(page: Page, number: number): Promise<void> {
  await draw(page);
  await page.getByTestId(`point-${number}`).focus();
}

export const field = (page: Page, label: string) =>
  page.getByRole('textbox', { name: label, exact: true });

export async function type(page: Page, label: string, value: string): Promise<void> {
  await field(page, label).fill(value);
  await field(page, label).press('Enter');
}

/** What the pattern says. */
export async function patternLines(page: Page) {
  await goTo(page, 'Crochet');
  await settled(page);
  const text = await page.locator('.lines [role="listbox"]').textContent();
  await goTo(page, 'Design');
  // Spaces that keep a step on one line say no more than others.
  return text?.replaceAll('\u00a0', ' ');
}

/** Looks for anything that acts where "Edit drawing" was, once it has been pressed. */
export async function expectNothingUnderEdit(
  page: Page,
  sizes: readonly (readonly [number, number])[],
): Promise<void> {
  const edit = page.getByRole('button', { name: 'Edit drawing' });
  const done = page.getByRole('button', { name: 'Done' });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const box = await edit.boundingBox();
    if (box === null) throw new Error('"Edit drawing" is not in view');
    await edit.click();
    await expect(done).toBeVisible();
    const met = await page.evaluate(({ x, y, width: wide, height: high }) => {
      const found = Array.from({ length: 41 }, (_, i) =>
        document
          .elementFromPoint(x + 1 + ((wide - 2) * i) / 40, y + high / 2)
          ?.closest('button, input, label, select, svg'),
      );
      return [...new Set(found.map((one) => one?.textContent ?? null))];
    }, box);
    expect(met, `${width} × ${height}`).toEqual([null]);
    await done.click();
  }
}

/**
 * Where every control of the page is, by what it is. The drawing itself may follow the shape, and
 * the list of instructions scrolls to the one that is chosen.
 */
export const controls = (page: Page, within = 'body') =>
  page.locator(within).evaluate((root) => {
    const places: Record<string, string> = {};
    for (const element of root.querySelectorAll('button, input, select, summary, h3, legend')) {
      if (element.closest('.mat, .line, .chip, .findings, .lines, .popup')) continue;
      const { x, y, width, height } = element.getBoundingClientRect();
      const kind = [...(element.closest('[class]')?.classList ?? [])].join('.');
      const name = `${element.tagName}.${kind} ${Object.keys(places).length}`;
      // Headings say what they are about, and may get longer.
      const isText = element.matches('h3, legend');
      places[name] = (isText ? [x, y] : [x, y, width, height]).map(Math.round).join(' ');
    }
    return places;
  });

/** The part of an element that can be seen in the list of the pattern, from 0 to 1. */
export const seen = (part: Locator) =>
  part.evaluate((element) => {
    const list = element.closest('.lines')!.getBoundingClientRect();
    const title = element.closest('[role="group"]')!.firstElementChild!.getBoundingClientRect();
    const { top, bottom, height } = element.getBoundingClientRect();
    const from = Math.max(top, list.top + title.height);
    return (Math.min(bottom, list.bottom, window.innerHeight) - from) / height;
  });
