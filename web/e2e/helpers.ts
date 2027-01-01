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
  await expect(page.locator(':is(.stitch-count, .pattern)[aria-busy="false"]')).toBeAttached();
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

export const stopped = (page: Page) => page.getByRole('button', { name: 'Stopped in the middle' });

export async function splitByRound(page: Page, isSplit = true): Promise<void> {
  const settings = await openSettings(page);
  await settings.getByRole('checkbox', { name: 'Split by round' }).setChecked(isSplit);
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
}

/** Goes back to the whole object from whatever is chosen or opened. */
export async function toWhole(page: Page): Promise<void> {
  const whole = page.getByRole('region', { name: 'Whole object' });
  const back = page
    .locator('.left, .right')
    .getByRole('button', { name: /^(Close|Whole object)$/ })
    .or(page.locator('.part-panel > .back'))
    .filter({ visible: true });
  while (!(await whole.isVisible())) await back.click();
}

/** Chooses a part in the list, which a phone opens with a press. */
export async function choosePart(page: Page, name: string): Promise<void> {
  const part = page.locator('.parts').getByRole('button', { name: new RegExp(`^${name}`) });
  if (!(await part.isVisible())) {
    await toWhole(page);
    await page.locator('.to-parts button').click();
  }
  if ((await part.getAttribute('aria-pressed')) !== 'true') await part.click();
}

/** Opens the point where the first part begins. */
export async function openStart(page: Page, first: string): Promise<void> {
  await choosePart(page, first);
  await openFull(page);
  await page
    .locator('.part-panel')
    .getByRole('button', { name: /^Start/ })
    .click();
}

/** Shows all about a part, of which a phone has the sizes alone at first. */
export async function openFull(page: Page): Promise<void> {
  const more = page.getByRole('button', { name: 'More about it' });
  if (await more.isVisible()) await more.click();
}

/** Opens one of the settings of the whole object. */
export async function openSetting(
  page: Page,
  name: 'Yarn and stitch' | 'Increases',
): Promise<Locator> {
  const panel = page.getByRole('region', { name, exact: true });
  if (!(await panel.isVisible())) {
    await toWhole(page);
    await page
      .locator('.whole-panel')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
  }
  await expect(panel).toBeVisible();
  return panel;
}

/** It stands at the top, or above all that is set for the whole object. */
export const nameField = (page: Page) =>
  page.getByLabel('Name of the object').filter({ visible: true });

/** What holds for the whole app. */
export async function openSettings(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  return page.getByRole('dialog', { name: 'Settings' });
}

/** The ways to take something out of the app. */
export async function openShare(page: Page): Promise<Locator> {
  const share = page.getByRole('button', { name: 'Share', exact: true }).filter({ visible: true });
  if (!(await share.isVisible())) await toWhole(page);
  await share.click();
  return page.getByRole('dialog', { name: 'Share' });
}

/** Opens what is rarely needed about the part that is chosen, and something of that. */
export async function openRest(
  page: Page,
  title?: 'Extra fabric' | 'Outline' | 'Sideways shift',
): Promise<void> {
  await openFull(page);
  const rest = page.locator('.part-panel details').first();
  const open = async (details: Locator) => {
    if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) {
      await details.locator('> summary').click();
    }
  };
  await open(rest);
  if (title) await open(rest.locator('details', { hasText: title }));
}

/** Zooms the drawing in, around the middle of it. */
export async function zoomIn(page: Page, times = 1): Promise<void> {
  const box = await page.locator('.drawing > svg').boundingBox();
  if (box === null) throw new Error('The drawing is not in view');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < times; i++) await page.mouse.wheel(0, -250);
}

const options = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option');

/** How many stitches a text of the pattern makes, worked out from what it says. */
export function madeBy(text: string): number {
  let rest = text.replaceAll('\u00a0', ' ').replace(/^(Begin with \d+) stitches/, '$1 HDC');
  for (;;) {
    const [whole, body, times] = /\[([^[\]]*)\] × (\d+)/.exec(rest) ?? [];
    if (whole === undefined) break;
    rest = rest.replace(whole, `${Number(times) * madeBy(body)} HDC`);
  }
  return [...rest.matchAll(/(\d[\d,]* )?(HDC|INC|DEC)/g)].reduce(
    (sum, [, count = '1', code]) => sum + Number(count.replace(',', '')) * (code === 'INC' ? 2 : 1),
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

/** Where the chosen stitch is, as it is read out. */
export const placeSaid = (page: Page) =>
  page.getByRole('status').filter({ hasText: /, stitch [\d,]+$/ });

export const stitchNumber = async (page: Page) =>
  Number(
    /stitch ([\d,]+)$/.exec((await placeSaid(page).textContent()) ?? '')?.[1].replace(',', ''),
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

/** What there is to know about the chosen stitch. */
export const details = (page: Page) => page.getByRole('region', { name: /(^R|, r)ound \d+$/ });

/** Brings that into view, where a phone has no room for it. */
export async function openDetails(page: Page): Promise<Locator> {
  const place = page.locator('.place-card');
  if ((await place.isVisible()) && !(await details(page).isVisible())) await place.click();
  await expect(details(page)).toBeVisible();
  return details(page);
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

/** Goes to the last line of the pattern, and makes all but the last step of it. */
export async function goToLastStep(page: Page): Promise<void> {
  await page.locator('.lines').getByRole('option').last().click();
  await page.getByRole('button', { name: 'I am here' }).click();
  while (!(await page.locator('.then').getByText('are left').isVisible())) await done(page).click();
}

/** Chooses how increases and decreases are placed, and waits for the pattern. */
export async function placeBy(page: Page, way: 'Stitch by stitch' | 'Even rounds'): Promise<void> {
  await openSetting(page, 'Increases');
  await page.getByRole('radio', { name: way }).check();
  await settled(page);
}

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

export const field = (page: Page, label: string | RegExp) =>
  page.getByRole('textbox', { name: label, exact: true });

export async function type(page: Page, label: string | RegExp, value: string): Promise<void> {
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

/** Presses the one place that leads into the drawing and out of it twice at each size. */
export async function expectNoWayBackAtOnce(
  page: Page,
  sizes: readonly (readonly [number, number])[],
): Promise<void> {
  const edit = page.getByRole('button', { name: 'Edit drawing' });
  const done = page.getByRole('button', { name: 'Done' });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const way = (await edit.boundingBox())!;
    await edit.dblclick();
    await expect(done, `${width} × ${height}`).toBeVisible();
    const back = (await done.boundingBox())!;
    expect([back.x + back.width, back.y], `${width} × ${height}`).toEqual([
      way.x + way.width,
      way.y,
    ]);
    await done.dblclick();
    await expect(edit, `${width} × ${height}`).toBeVisible();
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
      if (element.closest('.mat, .chip, .findings, .lines, .popup')) continue;
      const { x, y, width, height } = element.getBoundingClientRect();
      if (width === 0) continue;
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
