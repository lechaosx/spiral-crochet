import { expect, type Locator, type Page } from '@playwright/test';
import {
  choosePoint,
  chooseStitch,
  controls,
  details,
  draw,
  expectNoWayBackAtOnce,
  field,
  goTo,
  nameField,
  objectShown,
  openRest,
  openSetting,
  openSettings,
  openStart,
  placeBy,
  pointAt,
  settled,
  splitByRound,
  startWith,
  startWithWalledHat,
  stitchNumber,
  test,
  toWhole,
  type,
} from './helpers.ts';

/** Without the stitches that the chosen one is worked into. */
const withoutLinks = (places: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(places)
      .filter(([name]) => !name.includes('.link'))
      .map(([name, place], i) => [name.replace(/ \d+$/, ` ${i}`), place]),
  );

test('no control moves while an object is changed', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePoint(page, 4);
  await settled(page);
  const before = await controls(page);
  const at = await pointAt(page, 4);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (const [x, y] of [
    [-30, 0],
    [60, 12],
    [90, -20],
  ]) {
    await page.mouse.move(at.x + x, at.y + y);
    expect(await controls(page)).toEqual(before);
  }
  await page.mouse.up();
  expect(await controls(page)).toEqual(before);
  await settled(page);
  expect(await controls(page)).toEqual(before);

  // What belongs to the kind of curve that is chosen stands below the choice.
  const curve = (kind: string) => page.locator('.panel').getByLabel(kind, { exact: true });
  await curve('Straight').scrollIntoViewIfNeeded();
  const upToChoice = async () => {
    const choice = page.locator('.panel label').filter({ hasText: 'Free' });
    const { y, height } = (await choice.boundingBox())!;
    const places = Object.entries(await controls(page));
    return places.filter(([, place]) => Number(place.split(' ')[1]) < y + height);
  };
  const scrolled = await upToChoice();
  for (const kind of ['Straight', 'Round', 'Free']) {
    await curve(kind).check();
    await settled(page);
    expect(await upToChoice(), kind).toEqual(scrolled);
  }
});

test('no control moves when a value is refused', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  const refuse = async (labels: readonly string[]) => {
    for (const label of labels) {
      const input = field(page, label);
      await input.scrollIntoViewIfNeeded();
      const before = await controls(page);
      for (const value of ['abc', '99999', '-99999']) {
        await type(page, label, value);
        await expect(page.getByRole('alert')).toBeVisible();
        expect(await controls(page), `${label}: ${value}`).toEqual(before);
      }
      await input.press('Escape');
    }
  };
  await page.getByRole('button', { name: /^Neck/ }).first().click();
  for (const title of ['Extra fabric', 'Outline', 'Sideways shift'] as const) {
    await openRest(page, title);
  }
  await refuse([
    ...['Around', 'Across', 'In height', 'More stitches than lie flat', 'Width to depth'],
    ...['Square', 'To the right', 'To the back'],
  ]);
  await openSetting(page, 'Yarn and stitch');
  await refuse(['Hook', 'Width of 10 stitches']);
});

test('only a panel of another kind starts at its top', async ({ page }) => {
  await startWith(page, 'Vase');
  const panel = page.locator('.panel');
  const top = () => panel.evaluate((element) => element.scrollTop);
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  await page.setViewportSize({ width: 1280, height: 500 });
  await row('Neck').click();
  await openRest(page, 'Outline');
  await panel.evaluate((element) => element.scrollTo(0, 150));
  await row('Belly').click();
  expect(await top()).toBe(150);
  await openSetting(page, 'Yarn and stitch');
  expect(await top()).toBe(0);
  await panel.evaluate((element) => element.scrollTo(0, 100));
  await row('Belly').click();
  expect(await top()).toBe(0);
});

test('a reload leads back to the drawing or to the object', async ({ page }) => {
  await startWith(page, 'Cone');
  const edit = page.getByRole('button', { name: 'Edit drawing' });
  await draw(page);
  await page.reload();
  const done = page.getByRole('button', { name: 'Done' });
  await done.click();
  await expect(edit).toBeVisible();
  await page.reload();
  await expect(edit).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'New object' })).toBeVisible();
});

test('a second click on a button never meets another one', async ({ page }) => {
  const parts = page.locator('.parts li');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await startWith(page, 'Vase');
    await page.getByRole('button', { name: 'Add a part at the end' }).dblclick();
    await expect(field(page, 'Name of the part')).toHaveValue('Part 5');
    await expect(parts).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Edit drawing' })).toBeVisible();
    await page.keyboard.press('Control+z');

    await page
      .getByRole('button', { name: /^Belly/ })
      .first()
      .click();
    await openRest(page);
    await page.getByRole('button', { name: 'Split in two' }).dblclick();
    await expect(parts).toHaveCount(5);
    await settled(page);
    expect(await parts.count()).toBe(5);
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(4);
    await page.getByRole('button', { name: 'Remove' }).dblclick();
    await expect(parts).toHaveCount(3);
    await settled(page);
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  }
});

test('no control moves while the pattern is looked through', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  await settled(page);
  await chooseStitch(page, 700);
  const lines = page.locator('.lines').getByRole('option');
  const steps: Record<string, () => Promise<void>> = {
    'the next stitch': () => page.keyboard.press('ArrowRight'),
    'a stitch once around': () => page.keyboard.press('ArrowUp'),
    'the first stitches': () => lines.first().click(),
    'the last line': () => lines.last().click(),
  };
  for (const [what, step] of Object.entries(steps)) {
    const before = await controls(page);
    await step();
    // What it is worked into are one or two buttons in a line of text, or none.
    const now = withoutLinks(await controls(page));
    expect(now, what).toEqual(withoutLinks(before));
  }
});

test('choosing the other pattern moves nothing', async ({ page }) => {
  await startWith(page, 'Ball');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [600, 440],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Stitch by stitch');
    const other = page.getByRole('radio', { name: 'Even rounds' });
    await other.scrollIntoViewIfNeeded();
    const before = await controls(page);
    await other.dblclick();
    await settled(page);
    expect(await controls(page)).toEqual(before);
  }
});

test('the pattern is split by round only once that is asked for', async ({ page }) => {
  await startWith(page, 'Cone');
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Even rounds');
    await goTo(page, 'Crochet');
    await settled(page);
    const before = await controls(page);
    await expect(page.locator('.lines .round')).toHaveCount(0);
    await splitByRound(page);
    await expect(page.locator('.lines .round').first()).toBeVisible();
    expect(await controls(page)).toEqual(before);
    await splitByRound(page, false);
    await goTo(page, 'Design');
  }
});

test('what opens over the rest moves nothing, and closing it leaves the chosen stitch', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  await settled(page);
  await chooseStitch(page, 700);
  const before = await controls(page);
  const share = page.getByRole('button', { name: 'Share' });
  const print = page.getByRole('button', { name: 'Print or save as PDF' });
  for (const open of [() => share.click(), () => share.press('Enter')]) {
    await open();
    await expect(print).toBeInViewport({ ratio: 1 });
    expect(await controls(page)).toEqual(before);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(print).toBeHidden();
    expect(await stitchNumber(page)).toBe(700);
    await expect(share).toBeFocused();
  }
  await share.press('Escape');
  await expect(details(page)).toHaveCount(0);
});

test('a second click while the pattern is looked through meets nothing else', async ({ page }) => {
  await startWith(page, 'Vase');
  const line = page.locator('.lines').getByRole('option', { selected: true });
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [844, 390],
    [600, 440],
  ]) {
    await page.setViewportSize({ width, height });
    await goTo(page, 'Crochet');
    await settled(page);
    await chooseStitch(page, 700);
    const place = page.locator('.place-card');
    if (await place.isVisible()) await place.dblclick();
    await expect(details(page).getByText('Worked into')).toBeVisible();
    await details(page).getByRole('button', { name: 'Close' }).dblclick();
    await expect(details(page)).toHaveCount(0);
    await expect(line).toHaveCount(0);
  }
});

test('a second click on the way into the drawing changes nothing', async ({ page }) => {
  await startWith(page, 'Basket');
  await objectShown(page);
  // Seen from above is what the drawing opens with from now on.
  await draw(page);
  await page.getByRole('radio', { name: 'Above' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await expectNoWayBackAtOnce(page, [
    [1440, 900],
    [1280, 720],
    [1180, 820],
    [1024, 768],
    [940, 700],
  ]);
});

test('a size on the object leads to where it is typed', async ({ page }) => {
  const typed = page.locator('.drawing [data-typing]');
  const press = async (what: string) => {
    const size = page.locator('.sizes').getByRole('button', { name: what });
    const [value] = (await size.innerText()).split(' ');
    await size.click();
    await expect(typed).toBeFocused();
    await expect(typed).toHaveValue(value);
  };
  await startWith(page, 'Mushroom hat');
  await objectShown(page);
  await press('wide');
  await typed.fill('27');
  await typed.press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  await toWhole(page);
  await expect(page.locator('.sizes')).toContainText('27 cm wide');

  await page.goto('/');
  await startWith(page, 'Vase');
  await objectShown(page);
  await page.locator('.parts').getByRole('button', { name: 'Neck' }).click();
  await press('across');
  await page.getByRole('button', { name: 'Done' }).click();
  await press('long');
  await expect(typed).toHaveAccessibleName('Length of Neck along the fabric, in cm');
  await typed.fill('9');
  await typed.press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.sizes')).toContainText('9 cm long');

  // A second click in the same place leaves the part chosen that the first one was about.
  await page.locator('.sizes').getByRole('button', { name: 'across' }).dblclick();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(field(page, 'Name of the part')).toHaveValue('Neck');
});

test('fields take a press as soon as they are there', async ({ page }) => {
  await startWith(page, 'Vase');
  await page.locator('.parts').getByRole('button', { name: 'Neck' }).click();
  await goTo(page, 'Crochet');
  const met = await page.evaluate(async () => {
    const tabs = [...document.querySelectorAll<HTMLElement>('.stages button')];
    tabs.find(({ textContent }) => textContent === 'Design')?.click();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const field = document.querySelector('.panel input');
    const { x, y, width, height } = field?.getBoundingClientRect() ?? new DOMRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === field;
  });
  expect(met).toBe(true);
});

test('what belongs to a side or to a point comes into view when it is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await startWith(page, 'Vase');
  await draw(page);
  await page.locator('.parts').getByRole('button', { name: 'Neck' }).click();
  const panel = page.locator('.panel');
  const isSeen = (label: string) =>
    expect(page.getByLabel(label, { exact: true })).toBeInViewport({ ratio: 1 });
  for (const [choice, label] of [
    ['Point at its end', 'Around'],
    ['Its side', 'In height'],
  ]) {
    const option = page.getByRole('radio', { name: choice });
    await panel.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    const before = await option.boundingBox();
    await option.check();
    await isSeen(label);
    expect(await option.boundingBox(), choice).toEqual(before);
  }
});

test('the side and the join of a part are in view beside a problem', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await page.locator('.parts').getByRole('button', { name: 'Shoulder' }).click();
  await type(page, 'Across', '48');
  await expect(page.locator('.findings .help')).toBeVisible();
  const [side, join] = ['Free', 'Extra smooth'].map((name) =>
    page.locator('.panel label', { hasText: name }),
  );
  await expect(side).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(side).toBeInViewport({ ratio: 1 });
  await expect(join).toBeInViewport({ ratio: 1 });
});

test('what needs no action is said at the part that it is about, and nowhere else', async ({
  page,
}) => {
  await startWithWalledHat(page);
  const note = page.getByText('The fabric will wave');
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  await expect(page.locator('.chip')).toHaveCount(0);
  await expect(note).toHaveCount(0);
  await row('Crown').click();
  await expect(note).toHaveCount(0);
  await row('Edge').click();
  await expect(note).toBeVisible();
  await draw(page);
  await expect(note).toHaveCount(0);
  await goTo(page, 'Crochet');
  await settled(page);
  await expect(note).toHaveCount(0);
});

test('what is beside the object changes with what is chosen, and nothing else moves', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await objectShown(page);
  const places = () =>
    page
      .locator('.top, .left, .middle, .mode-bar, .mat, .turntable, .parts button')
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const object = () =>
    page.locator('.sizes').evaluate((sizes) => {
      const at = ['--left', '--right', '--top', '--bottom'];
      return at.map((name) =>
        Number.parseFloat((sizes as HTMLElement).style.getPropertyValue(name)),
      );
    });
  const beside = page.locator('.right');
  const corner = async () => {
    const { x, y, width } = (await beside.boundingBox())!;
    return [x, y, width];
  };
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  const ways: Record<string, () => Promise<unknown>> = {
    'a part': () => row('Crown').click(),
    'the start': () => openStart(page, 'Antenna'),
    yarn: () => openSetting(page, 'Yarn and stitch'),
    increases: () => openSetting(page, 'Increases'),
  };
  for (const [width, height] of [
    [1280, 720],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await toWhole(page);
    await expect.poll(async () => (await object())[1]).toBeLessThan((await corner())[0]);
    const before = [await places(), await object(), await corner()];
    for (const [what, open] of Object.entries(ways)) {
      await open();
      expect([await places(), await object(), await corner()], what).toEqual(before);
    }
    const ground = (await page.locator('.mat').boundingBox())!;
    expect(ground.x + (await object())[1]).toBeLessThan((await corner())[0]);
  }
});

test('with no part chosen the panel is about the whole object, and every way leads back there', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  const whole = page.getByRole('region', { name: 'Whole object' });
  const row = page.locator('.parts').getByRole('button', { name: 'Neck' });
  const object = page.getByRole('application');
  await expect(whole).toBeVisible();
  const ground = { position: { x: 20, y: 200 } };
  const ways: Record<string, () => Promise<unknown>> = {
    'the empty ground': () => object.click(ground),
    Escape: () => page.keyboard.press('Escape'),
    'the part again': () => row.click(),
    'the cross': () => page.locator('.right').getByRole('button', { name: 'Close' }).click(),
  };
  for (const [what, leave] of Object.entries(ways)) {
    await row.click();
    await expect(row, what).toHaveAttribute('aria-pressed', 'true');
    await expect(whole, what).toHaveCount(0);
    await leave();
    await expect(whole, what).toBeVisible();
    await expect(page.locator('.parts [aria-pressed="true"]'), what).toHaveCount(0);
  }

  // Turning the object neither chooses nor drops anything.
  await row.click();
  const { x, y } = (await object.boundingBox())!;
  await page.mouse.move(x + 20, y + 200);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 210, { steps: 4 });
  await page.mouse.up();
  await expect(row).toHaveAttribute('aria-pressed', 'true');

  // The way back from a setting gives the focus to the line that led there.
  await row.click();
  const line = whole.getByRole('button', { name: /^Increases/ });
  for (const leave of ['Enter', 'Escape']) {
    await line.press('Enter');
    await expect(page.getByRole('region', { name: 'Increases', exact: true })).toBeFocused();
    await expect(whole).toHaveCount(0);
    if (leave === 'Enter') await page.getByRole('button', { name: 'Whole object' }).press('Enter');
    else await page.keyboard.press('Escape');
    await expect(line).toBeFocused();
  }
});

test('the panel in the drawing keeps its place whatever is chosen or wrong', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePoint(page, 6);
  const parts = await controls(page, '.panel');
  await choosePoint(page, 3);
  expect(Object.values(await controls(page, '.panel'))).toEqual(Object.values(parts));
  await page.getByTestId('side-4').focus();
  expect(Object.values(await controls(page, '.panel'))).toEqual(Object.values(parts));
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1.5');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  expect(await controls(page, '.panel')).toEqual(parts);
});

test('only Done leaves the drawing, and nothing in it turns the object', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  const object = page.getByRole('application');
  await object.press('ArrowRight');
  await object.press('ArrowUp');
  // The focus shows on the object as well.
  await page.getByRole('button', { name: 'Edit drawing' }).focus();
  const picture = () =>
    object.screenshot({ style: ':is(.right, .over-mat, .way-back) { opacity: 0 }' });
  let turned = await picture();
  await expect(async () => {
    const next = await picture();
    const isStill = next.equals(turned);
    turned = next;
    expect(isStill).toBe(true);
  }).toPass();

  await draw(page);
  const done = page.getByRole('button', { name: 'Done' });
  const mat = await page.locator('.drawing > svg').boundingBox();
  if (mat === null) throw new Error('The drawing is not in view');
  const before = await pointAt(page, 2);
  await page.mouse.move(mat.x + 200, mat.y + 40);
  await page.mouse.down();
  await page.mouse.move(mat.x + 230, mat.y + 90, { steps: 4 });
  await page.mouse.up();
  const after = await pointAt(page, 2);
  expect(after.x - before.x).toBeCloseTo(30, 0);
  expect(after.y - before.y).toBeCloseTo(50, 0);

  await page.mouse.dblclick(mat.x + 40, mat.y + 60);
  await page.mouse.move(mat.x + 200, mat.y + 200);
  await page.mouse.wheel(0, -300);
  for (const key of ['Escape', 'Enter', 'Escape', '0', '+', 'ArrowLeft', 'Shift+ArrowLeft']) {
    await page.keyboard.press(key);
  }
  await page.getByTestId('point-3').focus();
  for (const key of ['Escape', 'Escape']) await page.keyboard.press(key);
  await page.getByRole('radio', { name: 'Side', exact: true }).first().check();
  await page.getByRole('radio', { name: 'Above' }).check();
  await page.getByRole('radio', { name: 'Front' }).check();
  await goTo(page, 'Crochet');
  await goTo(page, 'Design');
  await expect(done).toBeVisible();
  await expect(object).toBeHidden();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  await done.click();
  await page.mouse.move(0, 0);
  await expect(object).toBeVisible();
  await expect.poll(async () => (await picture()).equals(turned)).toBe(true);
});

test('a click on the object chooses a part, and a double click draws it', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  const canvas = page.getByRole('application').locator('canvas');
  await expect(async () => {
    await page.getByRole('application').hover();
    await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 1000 });
  }).toPass();
  await expect(async () => {
    await page.getByRole('application').click();
    await expect(field(page, 'Name of the part')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const name = await field(page, 'Name of the part').inputValue();
  await page.getByRole('application').dblclick();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(field(page, 'Name of the part')).toHaveValue(name);
  await expect(page.locator('.side.chosen')).toHaveCount(1);
});

const groundOf = (page: Page) =>
  page.locator('.top').evaluate((top) => getComputedStyle(top).backgroundColor);

test('colours follow the computer until they are chosen', async ({ page }) => {
  const colour = (name: 'Light' | 'Dark') => page.getByRole('radio', { name });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const light = await groundOf(page);
  await openSettings(page);
  await expect(colour('Light')).toBeChecked();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(colour('Dark')).toBeChecked();
  const dark = await groundOf(page);
  expect(dark).not.toBe(light);

  // What is shown already can be chosen as well.
  await colour('Dark').click();
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await groundOf(page)).toBe(dark);
  await colour('Light').check();
  expect(await groundOf(page)).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  expect(await groundOf(page)).toBe(light);
  await openSettings(page);
  await expect(colour('Light')).toBeChecked();
});

test('the settings are at the top right on every page, and hold on all of them', async ({
  page,
}) => {
  const gear = page.getByRole('button', { name: 'Settings', exact: true });
  const fromCorner = async () => {
    const { x, y, width, height } = (await gear.boundingBox())!;
    return [page.viewportSize()!.width - x - width, y, width, height];
  };
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [844, 390],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const place = await fromCorner();
    await openSettings(page);
    await page.getByRole('radio', { name: 'inches' }).check();
    await page.goto('/#/new');
    expect(await fromCorner(), `${width}: drawing`).toEqual(place);
    await openSettings(page);
    await expect(page.getByRole('radio', { name: 'inches' })).toBeChecked();
    await page.keyboard.press('Escape');
    await startWith(page, 'Cone');
    expect(await fromCorner(), `${width}: Design`).toEqual(place);
    await expect(page.locator('.sizes')).toContainText('in wide');
    await openSettings(page);
    await page.getByRole('radio', { name: 'cm' }).check();
    await page.keyboard.press('Escape');
    await goTo(page, 'Crochet');
    expect(await fromCorner(), `${width}: Crochet`).toEqual(place);
  }
});

/** Where everything in the bar at the top is, which is not rounded. */
const placesAtTop = (page: Page) =>
  page.locator('.top').evaluate((top) => {
    const all = [...top.querySelectorAll('a, button, input')].filter(
      (one) => one.checkVisibility() && one.closest('[popover]') === null,
    );
    return Object.fromEntries(
      all.map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        const name = one.ariaLabel ?? one.textContent ?? '';
        return [/^(Design|Crochet)/.exec(name)?.[0] ?? name, [x, y, width, height]];
      }),
    );
  });

const WIDTHS = [
  ...[320, 333, 347, 360, 375, 390, 412, 479, 559, 560, 601, 667, 700, 759, 760, 768, 801],
  ...[853, 939, 940, 967, 1023, 1101, 1179, 1180, 1280, 1339, 1340, 1440, 1921],
];

test('nothing at the top moves from one stage to the other, nor when a notice comes', async ({
  page,
}) => {
  test.slow();
  await startWithWalledHat(page);
  const expectStill = async (what: string) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await goTo(page, 'Design');
      const design = await placesAtTop(page);
      await goTo(page, 'Crochet');
      const crochet = await placesAtTop(page);
      const both = Object.keys(design).filter((name) => name in crochet);
      expect(both).toEqual(
        expect.arrayContaining(['All objects', 'Design', 'Crochet', 'Settings']),
      );
      for (const name of both) {
        design[name].forEach((value, i) => {
          const where = `${what} at ${width}: ${name}`;
          expect(Math.abs(value - crochet[name][i]), where).toBeLessThan(0.1);
        });
      }
      seen[width] ??= design;
      for (const name of ['All objects', 'Design', 'Crochet', 'Undo', 'Redo', 'Settings']) {
        expect(design[name], `${what} at ${width}: ${name}`).toEqual(seen[width][name]);
      }
    }
    await goTo(page, 'Design');
  };
  const seen: Record<number, Awaited<ReturnType<typeof placesAtTop>>> = {};
  await page.setViewportSize({ width: 1440, height: 800 });
  await expectStill('as it is');
  for (const name of ['A', 'A very long name that fits in no bar at all']) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await nameField(page).fill(name);
    await nameField(page).press('Enter');
    await expectStill(name);
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.locator('.parts').getByRole('button', { name: 'Brim' }).click();
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.chip')).toBeVisible();
  await expectStill('with a notice');
});

test('no choice changes its size with what is chosen', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  await page.locator('.parts').getByRole('button', { name: 'Neck' }).click();
  const places = (options: Locator) =>
    options.evaluateAll((all) =>
      all.map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        return [x, y, width, height];
      }),
    );
  const expectStill = async (group: Locator) => {
    const options = group.locator('label');
    const before = await places(options);
    for (const option of await options.all()) {
      if (await option.locator('input').isDisabled()) continue;
      await option.click();
      for (const [i, place] of (await places(options)).entries()) {
        place.forEach((value, j) => {
          expect(Math.abs(value - before[i][j]), before[i].join(' ')).toBeLessThan(0.1);
        });
      }
    }
  };
  await expectStill(page.getByRole('group', { name: 'Seen from' }));
  await page.getByRole('radio', { name: 'Front' }).check();
  await expectStill(page.getByRole('group', { name: 'Measured' }));
  await page.getByRole('button', { name: 'Done' }).click();
  await toWhole(page);
  await expectStill(page.getByRole('group', { name: 'Work starts at the' }));
  await openSettings(page);
  for (const name of ['Sizes in', 'Colours', 'Stitches in a step, at most']) {
    await expectStill(page.getByRole('group', { name }));
  }
});

test('the object neither moves nor changes its size from one stage to the other', async ({
  page,
}) => {
  const object = page.getByRole('application');
  const overIt = ':is(.over-mat, .way-back, .sizes, .outlines, .stitch-count)';
  const picture = () =>
    object.screenshot({ style: `${overIt} { visibility: hidden }`, animations: 'disabled' });
  for (const name of ['Vase', 'Basket']) {
    await page.goto('/');
    await startWith(page, name);
    await objectShown(page);
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      await goTo(page, 'Design');
      const columns = () =>
        page
          .locator('.left, .middle, .right')
          .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
      const before = await columns();
      await page.mouse.move(0, 0);
      let design = await picture();
      await expect(async () => {
        const next = await picture();
        const isStill = next.equals(design);
        design = next;
        expect(isStill).toBe(true);
      }).toPass();
      await goTo(page, 'Crochet');
      await page.mouse.move(0, 0);
      expect(await columns()).toEqual(before);
      const isSame = async () => (await picture()).equals(design);
      await expect.poll(isSame, `${name} at ${width}`).toBe(true);
    }
  }
});
