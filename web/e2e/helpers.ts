import { test as base, expect, type Locator, type Page } from '@playwright/test';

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

export async function startWith(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeAttached();
  await settled(page);
}

/** Waits for the pattern of the shape as it is, and for it to be saved. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator(':is(.findings, .pattern)[aria-busy="false"]')).toBeAttached();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeAttached();
}

export const goTo = (page: Page, stage: 'Shape' | 'Stitches') =>
  page.getByRole('button', { name: stage, exact: true }).click();

/** Chooses how increases and decreases are placed, and waits for the pattern and the comparison. */
export async function placeBy(page: Page, way: 'Stitch by stitch' | 'Even rounds'): Promise<void> {
  await page.getByRole('radio', { name: way }).check();
  await settled(page);
  await compared(page);
}

export const compared = (page: Page) =>
  expect(page.locator('.methods')).toHaveAttribute('aria-busy', 'false');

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
  await expect(object.getByRole('button', { name: 'Zoom in' })).toBeVisible();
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

/** What the pattern says, which is read in the stage for stitches. */
export async function patternLines(page: Page) {
  await goTo(page, 'Stitches');
  await settled(page);
  const text = await page.locator('.lines [role="listbox"]').textContent();
  await goTo(page, 'Shape');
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
      if (element.closest('.mat, .line, .chip, .findings, .lines')) continue;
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
