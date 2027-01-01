import { expect } from '@playwright/test';
import {
  choosePoint,
  chooseStitch,
  compared,
  controls,
  draw,
  expectNothingUnderEdit,
  field,
  goTo,
  objectShown,
  openDetails,
  openIncreases,
  placeBy,
  pointAt,
  settled,
  show,
  startWith,
  startWithWalledHat,
  stitchNumber,
  test,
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

  const curve = (kind: string) => page.locator('.panel').getByLabel(kind, { exact: true });
  await curve('Straight').scrollIntoViewIfNeeded();
  const scrolled = await controls(page);
  for (const kind of ['Straight', 'Round', 'Free']) {
    await curve(kind).check();
    await settled(page);
    expect(await controls(page), kind).toEqual(scrolled);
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
  for (const title of ['Extra fabric', 'Outline', 'Sideways shift', 'Direction of the curve']) {
    await page.locator('summary', { hasText: title }).click();
  }
  await refuse([
    ...['Around', 'Across', 'In height', 'More stitches than lie flat', 'Width to depth'],
    ...['Square', 'Lobes', 'To the right', 'To the back', 'Direction before', 'Pull before'],
  ]);
  await page.locator('.yarn').click();
  await refuse(['Hook', 'Width of 10 stitches']);
});

test('only a panel of another kind starts at its top', async ({ page }) => {
  await startWith(page, 'Vase');
  const panel = page.locator('.panel');
  const top = () => panel.evaluate((element) => element.scrollTop);
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  await row('Neck').click();
  await panel.evaluate((element) => element.scrollTo(0, 200));
  await row('Belly').click();
  expect(await top()).toBe(200);
  await page.locator('.yarn').click();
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
    await expect(parts).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Edit drawing' })).toBeVisible();
    await page.keyboard.press('Control+z');

    // These two go on with what is there after the first click.
    await page
      .getByRole('button', { name: /^Belly/ })
      .first()
      .click();
    await page.locator('summary', { hasText: 'Direction of the curve' }).click();
    for (const split of await page.getByRole('button', { name: /^Split .*in two$/ }).all()) {
      if (!(await split.isVisible())) continue;
      await split.dblclick();
      await expect(parts).toHaveCount(7);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await expect(parts).toHaveCount(5);
    }
    await page.getByRole('button', { name: 'Remove' }).dblclick();
    await expect(parts).toHaveCount(4);
    await settled(page);
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(5);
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
    'the magic ring': () => lines.first().click(),
    'the last line': () => lines.last().click(),
    'the drawn shape': () => show(page, 'Drawn shape'),
    'without the drawn shape': () => show(page, 'Drawn shape', false),
    'the spiral': () => show(page, 'Spiral'),
    'a cut': () => show(page, 'Cut open'),
  };
  for (const hasDetails of [false, true]) {
    for (const [what, step] of Object.entries(steps)) {
      // They give way to the ways to show the object.
      if (hasDetails) await openDetails(page);
      const before = await controls(page);
      await step();
      if (hasDetails && (await page.locator('.sheet').count()) === 0) await openDetails(page);
      // What it is worked into are one or two buttons in a line of text, or none.
      const now = withoutLinks(await controls(page));
      expect(now, what).toEqual(withoutLinks(before));
    }
  }
});

test('choosing the other pattern moves nothing, nor what it is compared by', async ({ page }) => {
  await startWith(page, 'Ball');
  const table = page.getByRole('table', { name: 'The two ways compared' });
  const compare = page.getByRole('button', { name: 'Compare the two' });
  const look = async () => {
    await compare.click();
    const seen = { text: await table.textContent(), height: (await table.boundingBox())!.height };
    await page.keyboard.press('Escape');
    await expect(table).toBeHidden();
    return seen;
  };
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [600, 440],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Stitch by stitch');
    const numbers = await look();
    const other = page.getByRole('radio', { name: 'Even rounds' });
    await other.scrollIntoViewIfNeeded();
    const before = await controls(page);
    await other.dblclick();
    await settled(page);
    await compared(page);
    // The way to the stitch that is furthest off stands in a sentence.
    expect(withoutLinks(await controls(page))).toEqual(withoutLinks(before));
    expect(await look()).toEqual(numbers);
  }
});

test('the pattern is split by round only once that is asked for, and what is said follows', async ({
  page,
}) => {
  await startWith(page, 'Cone');
  const verdict = page.locator('.methods .hint');
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Even rounds');
    await expect(verdict).toContainText('stitch by stitch takes fewer steps');
    await goTo(page, 'Crochet');
    await settled(page);
    const before = await controls(page);
    await expect(page.locator('.lines .round')).toHaveCount(0);
    await show(page, 'Split the pattern by round');
    await expect(page.locator('.lines .round').first()).toBeVisible();
    expect(await controls(page)).toEqual(before);
    await goTo(page, 'Design');
    await openIncreases(page);
    await compared(page);
    await expect(verdict).toContainText('Split by round');
    await goTo(page, 'Crochet');
    await show(page, 'Split the pattern by round', false);
    await goTo(page, 'Design');
  }
});

test('help opens over the rest, and closing it leaves the chosen stitch', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  await settled(page);
  await chooseStitch(page, 700);
  const before = await controls(page);
  const help = page.getByRole('button', { name: 'How to read it' });
  const text = page.getByText('two HDC into the same stitch');
  for (const open of [() => help.click(), () => help.press('Enter')]) {
    await open();
    await expect(text).toBeInViewport({ ratio: 1 });
    expect(await controls(page)).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(text).toBeHidden();
    expect(await stitchNumber(page)).toBe(700);
  }
  // Keys go to what was clicked in it, and to nothing behind it.
  await help.click();
  await text.click();
  await page.keyboard.press('ArrowDown');
  expect(await stitchNumber(page)).toBe(700);
  await page.keyboard.press('Escape');
  await expect(text).toBeHidden();
  expect(await stitchNumber(page)).toBe(700);
  await expect(help).toBeFocused();
  await help.press('Escape');
  await expect(page.locator('.place-card')).toHaveCount(0);
});

test('it is said if the two ways could not be compared', async ({ page }) => {
  await page.route('**/*compare-worker*', (route) => route.abort());
  await startWith(page, 'Ball');
  await openIncreases(page);
  await page.getByRole('button', { name: 'Compare the two' }).click();
  await expect(page.locator('.methods').getByRole('alert')).toContainText('could not be compared');
});

test('a second click while the pattern is looked through meets nothing else', async ({ page }) => {
  await startWith(page, 'Vase');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const flag = page.locator('.stitch-flag');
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
    await button('Details').dblclick();
    await expect(page.getByText('Worked into')).toBeVisible();
    await button('Close').click();
    await button('Choose no stitch').dblclick();
    await expect(page.locator('.place-card')).toHaveCount(0);
    await button('View').dblclick();
    const sheet = page.getByRole('region', { name: 'View' });
    await expect(sheet).toBeVisible();
    const cut = sheet.getByRole('checkbox', { name: 'Cut open' });
    await cut.dblclick();
    await expect(cut).not.toBeChecked();
    await button('Close').click();

    await goTo(page, 'Design');
    await button('Show it').dblclick();
    await expect(flag).toBeVisible();
    await button('View').dblclick();
    await expect(sheet).toBeVisible();
    await button('Close').click();
  }
});

test('a second click on the way into the drawing changes nothing', async ({ page }) => {
  await startWith(page, 'Basket');
  await objectShown(page);
  // Seen from above is what the drawing opens with from now on.
  await draw(page);
  await page.getByRole('radio', { name: 'Above' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await expectNothingUnderEdit(page, [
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
  await page.locator('.row.whole').click();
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
  await expect(page.locator('.findings .what')).toBeVisible();
  const [side, join] = ['Free', 'Extra smooth'].map((name) =>
    page.locator('.panel label', { hasText: name }),
  );
  await expect(side).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(side).toBeInViewport({ ratio: 1 });
  await expect(join).toBeInViewport({ ratio: 1 });
});

test('what is good to know about another part takes a line until it is asked for', async ({
  page,
}) => {
  await startWithWalledHat(page);
  const note = page.locator('.findings').getByRole('button', { name: 'The fabric will wave' });
  await expect(note).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.chip')).toBeEmpty();
  await note.click();
  await expect(note).toHaveAttribute('aria-expanded', 'true');
  await expect(field(page, 'Name of the part')).toHaveValue('Edge');
});

test('panels keep their places whatever is chosen, wrong or seen', async ({ page }) => {
  await startWithWalledHat(page);
  const frame = () =>
    page.locator('.top, .left, .right, .bottom, .mode-bar, .mat, .findings').evaluateAll((all) =>
      all.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return `${element.className.split(' ')[0]} ${[x, y, width, height].join(' ')}`;
      }),
    );
  const before = await frame();
  await draw(page);
  expect(await frame()).toEqual(before);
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
  expect(await frame()).toEqual(before);
  await page.getByRole('button', { name: 'Done' }).click();
  // What stands beside the object is as wide on both stages.
  const columns = () =>
    page.locator('.left, .right').evaluateAll((all) =>
      all.map((element) => {
        const { x, y, width } = element.getBoundingClientRect();
        return [x, y, width];
      }),
    );
  const sides = await columns();
  await goTo(page, 'Crochet');
  expect(await columns()).toEqual(sides);
});

test('only Done leaves the drawing, and nothing in it turns the object', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  const object = page.getByRole('application');
  await object.press('ArrowRight');
  await object.press('ArrowUp');
  // The focus shows on the object as well.
  await page.getByRole('button', { name: 'Edit drawing' }).focus();
  const picture = () => object.screenshot();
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
  await expect(page.getByRole('heading', { name: 'Whole object' })).toBeVisible();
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

test('the line along the bottom shows the parts and chooses them', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const line = page.locator('.line');
  await line.getByRole('button', { name: /^Brim/ }).click();
  await expect(field(page, 'Name of the part')).toHaveValue('Brim');
  await expect(line.getByRole('button', { name: /^Brim/ })).toHaveAttribute('aria-pressed', 'true');
});

test('colours follow the choice and not only the system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await startWith(page, 'Cone');
  const ground = () =>
    page.locator('.top').evaluate((element) => getComputedStyle(element).backgroundColor);
  const light = await ground();
  await page.getByRole('button', { name: 'Dark colours' }).click();
  expect(await ground()).not.toBe(light);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Light colours' })).toBeVisible();
  expect(await ground()).not.toBe(light);
});
