import { createHash } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  beginningSeen,
  choosePart,
  choosePoint,
  details,
  goTo,
  madeBy,
  nameField,
  objectShown,
  openSettings,
  openShare,
  placeBy,
  seen,
  setStep,
  settled,
  startWith,
  startWithWalledHat,
  test,
  toWhole,
  type,
} from './helpers.ts';

const objectOf = (page: Page) => page.getByRole('region', { name: 'Object', exact: true });

async function lookAt(page: Page, name: string) {
  await startWith(page, name);
  await goTo(page, 'Crochet');
  await settled(page);
}
const picture = (page: Page) => page.getByRole('application');
const options = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option');
const chosenLine = (page: Page) =>
  page.getByRole('listbox', { name: 'Instructions' }).getByRole('option', { selected: true });
/** Waits until the object is drawn and no longer turns, and returns what it looks like. */
async function look(page: Page): Promise<string> {
  await objectShown(page);
  let last = '';
  await expect(async () => {
    const next = createHash('sha256')
      .update(
        await picture(page).screenshot({
          style: ':is(.right, .over-mat, .way-back) { opacity: 0 }',
        }),
      )
      .digest('hex');
    const isStill = next === last;
    last = next;
    expect(isStill).toBe(true);
  }).toPass();
  return last;
}

test('a press on the object leads to the step there, and a line to its step or the one pressed in it', async ({
  page,
}) => {
  await lookAt(page, 'Vase');
  await setStep(page, '10 st');
  await look(page);
  const facts = details(page);
  await picture(page).click();
  await expect(chosenLine(page)).toBeInViewport();
  await expect(facts).toContainText('of fabric');
  await expect(facts.getByRole('heading')).toHaveText(/^(Belly|Neck)$/);
  await expect.poll(() => beginningSeen(page)).not.toBeNull();

  const repeated = options(page)
    .filter({ hasText: /^\[.*INC.*INC\]/ })
    .first();
  const [first, second] = await repeated.locator('.phrase').allTextContents();
  await repeated.locator('.phrase').nth(1).click();
  const said = facts.locator('.instruction-of-step .phrase');
  await expect(said).toHaveText([second]);
  await repeated.click({ position: { x: 4, y: 8 } });
  await expect(said).toHaveText([first]);
  await expect(repeated).toHaveAttribute('aria-selected', 'true');
  await expect(repeated.locator('.marked')).toHaveText(first);
  await page.keyboard.press('Escape');
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(facts).toHaveCount(0);
  await expect.poll(() => beginningSeen(page)).toBeNull();

  // Where all that is repeated is one step, it is that.
  await setStep(page, '50 st');
  await repeated.locator('.phrase').nth(1).click();
  await expect(said).toHaveText(await repeated.locator('.phrase').allTextContents());
  await expect(repeated.locator('.marked')).toHaveCount(0);
});

test('the steps of a long run are found, and the way back to its line', async ({ page }) => {
  await lookAt(page, 'Round hat');
  const longest = options(page)
    .filter({ hasText: /^\d{3,}\sHDC|^\d,\d{3}\sHDC/ })
    .first();
  const text = (await longest.textContent())!;
  const all = /^[\d,]+/.exec(text)![0];
  await longest.click();
  const said = details(page).locator('.instruction-of-step');
  await expect(said).toContainText(`1–50 of ${all}`);
  await picture(page).press('ArrowDown');
  await expect(said).toContainText(`51–100 of ${all}`);
  await expect(chosenLine(page)).toHaveText(text);
  await expect(chosenLine(page)).toBeInViewport();

  await setStep(page, 'One round');
  await expect(chosenLine(page)).toBeInViewport();
});

test('arrow keys go from step to step', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  await options(page).nth(4).click();
  const facts = details(page);
  const said = () => facts.innerText();
  const close = facts.getByRole('button', { name: 'Close' });
  const list = page.getByRole('listbox', { name: 'Instructions' });
  const own = await said();
  for (const target of [picture(page), close, list]) {
    for (const [on, back] of [
      ['ArrowRight', 'ArrowLeft'],
      ['ArrowDown', 'ArrowUp'],
    ] as const) {
      await target.press(on);
      expect(await said()).not.toBe(own);
      await target.press(back);
      expect(await said()).toBe(own);
    }
    // Together with these keys they are the browser's, which goes back a page with one of them.
    for (const held of ['Alt', 'Control', 'Meta']) {
      await target.press(`${held}+ArrowLeft`);
      expect(await said(), held).toBe(own);
    }
  }
  await list.press('End');
  await expect(chosenLine(page)).toHaveText((await options(page).last().textContent())!);
  await list.press('Home');
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  // What is being typed has arrow keys of its own.
  const name = nameField(page);
  await name.fill('Hat');
  await name.press('ArrowRight');
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  await close.press('Escape');
  await expect(facts).toHaveCount(0);
  await expect(chosenLine(page)).toHaveCount(0);
});

test('arrow keys scroll what opens over the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 240 });
  await startWith(page, 'Vase');
  const settings = await openSettings(page);
  await settings.getByText('Colours').click();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => settings.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
});

for (const [width, height] of [
  [740, 360],
  [667, 375],
  [844, 340],
  [390, 600],
  [1280, 720],
]) {
  test(`the chosen line is seen in the list at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await lookAt(page, 'Mushroom hat');
    for (const step of ['50 st', 'One round'] as const) {
      await setStep(page, step);
      const lines = await options(page).count();
      for (const line of [0.9, 0.2, 0.95]) {
        await options(page)
          .nth(Math.floor(line * lines))
          .click();
        // The arrow keys bring into view what the pointer has left where it was.
        await page.keyboard.press('ArrowRight');
        // A round can be longer than there is room for, and its beginning is what has to be seen.
        const own = chosenLine(page);
        const marked = own.locator('.marked, .round [aria-hidden]').or(own).last();
        await expect.poll(() => seen(marked), `${line}`).toBeGreaterThan(0.98);
      }
    }
  });
}

test('what is clicked in the list is chosen, and stays under the pointer', async ({ page }) => {
  await lookAt(page, 'Vase');
  const fourth = options(page).nth(3);
  const box = (await fourth.boundingBox())!;
  await page.mouse.click(box.x + 60, box.y + 8);
  await expect(fourth).toHaveAttribute('aria-selected', 'true');
  expect(await fourth.boundingBox()).toEqual(box);

  const list = (await page.locator('.lines').boundingBox())!;
  const boxes = await options(page).evaluateAll((all) =>
    all.map((one) => one.getBoundingClientRect().toJSON()),
  );
  const cut = boxes.findIndex(({ top }) => top > list.y + list.height - 10);
  await page
    .locator('.lines')
    .evaluate(
      (element, by) => element.scrollBy(0, by),
      boxes[cut].top - (list.y + list.height) + 10,
    );
  const partly = options(page).nth(cut);
  const before = await partly.boundingBox();
  await page.mouse.click(list.x + 100, list.y + list.height - 4);
  await expect(partly).toHaveAttribute('aria-selected', 'true');
  expect(await partly.boundingBox()).toEqual(before);
});

test('copying moves none of the buttons beside it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await lookAt(page, 'Vase');
  await page.getByRole('button', { name: 'Share' }).click();
  const print = page.getByRole('button', { name: 'Print or PDF' });
  const before = await print.boundingBox();
  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await print.boundingBox()).toEqual(before);
});

test('the pattern is split by round, and what was chosen stays so', async ({ page }) => {
  await lookAt(page, 'Vase');
  const total = async () => (await options(page).locator('.text').allTextContents()).map(madeBy);
  const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
  const stitches = sum(await total());
  await options(page).nth(20).click();
  const said = await details(page).innerText();
  await setStep(page, 'One round');
  await expect(chosenLine(page)).toBeInViewport();
  await expect(details(page).getByRole('heading')).toHaveText(/^Round \d+$/);

  let next = 1;
  let made = 0;
  for (const option of await options(page).all()) {
    const { text, round } = await option.evaluate((element) => ({
      text: element.querySelector('.text')?.textContent ?? '',
      round: element.querySelector('.round [aria-hidden]')?.textContent ?? '',
    }));
    const [from, to = from] = round.split('–').map(Number);
    expect(from).toBe(next);
    next = to + 1;
    made += (next - from) * madeBy(text);
  }
  expect(made).toBe(stitches);
  await setStep(page, '50 st');
  await expect(chosenLine(page)).toBeInViewport();
  expect(await details(page).innerText()).toBe(said);
});

test('a step that is looked up is called by its part, or by its round if that is the step', async ({
  page,
}) => {
  await lookAt(page, 'Mushroom hat');
  await options(page).nth(3).click();
  await expect(details(page).getByRole('heading')).toHaveText('Antenna');
  await expect(details(page)).not.toContainText(/round/i);
  await setStep(page, 'One round');
  await options(page).nth(2).click();
  await expect(details(page).getByRole('heading')).toHaveText('Round 14');
  await expect(options(page).first()).toHaveText('Round 1: 15\u00a0HDC');
});

test('what the whole piece comes to is said where one begins, and how it is worked', async ({
  page,
}) => {
  await lookAt(page, 'Mushroom hat');
  const start = page.getByRole('region', { name: 'Start crocheting' });
  await expect(start).toContainText('3,398 stitches');
  await expect(start).toContainText('half double crochet (US), 4 mm hook');
  await start.getByRole('button').click();
  await expect(page.locator('.progress')).toContainText('0 of 3,398');
});

test('every part of the pattern says how many stitches it has, also beside a long name', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await choosePart(page, 'Crown');
  await type(page, 'Name of the part', 'The upper half of a very tall mushroom');
  await goTo(page, 'Crochet');
  await settled(page);
  const parts = page.locator('.lines').getByRole('group');
  const texts = await Promise.all(
    (await parts.all()).map((part) => part.locator('.text').allTextContents()),
  );
  const made = texts.map((lines) => lines.map(madeBy).reduce((sum, count) => sum + count, 0));
  for (const step of ['50 st', 'One round'] as const) {
    await setStep(page, step);
    for (const [i, part] of (await parts.all()).entries()) {
      const said = part.locator('.part-made > small');
      await expect(said).toHaveText(`${made[i].toLocaleString('en')} stitches`);
      expect(await said.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
    }
  }
  const list = (await page.locator('.lines').boundingBox())!;
  const title = parts.nth(2).locator('.part-title');
  await parts.nth(2).getByRole('option').last().click();
  await page.keyboard.press('ArrowRight');
  expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(Math.floor(list.y));
  await expect(title).toBeInViewport({ ratio: 1 });
});

test('the other way to place increases is chosen and undone', async ({ page }) => {
  await lookAt(page, 'Vase');
  await options(page).nth(20).click();
  const distance = async () =>
    Number.parseFloat(await details(page).getByText('of fabric').innerText());
  /** What the pattern says, and where in it the chosen step is. */
  const read = async () => {
    await goTo(page, 'Crochet');
    await settled(page);
    await expect(chosenLine(page)).toBeInViewport();
    const all = { lines: await options(page).allTextContents(), cm: await distance() };
    await goTo(page, 'Design');
    return all;
  };
  const undo = page.getByRole('button', { name: 'Undo' });
  const before = await read();
  await expect(undo).toBeDisabled();

  await placeBy(page, 'Even rounds');
  const even = await read();
  expect(even.lines).not.toEqual(before.lines);
  expect(Math.abs(even.cm - before.cm)).toBeLessThanOrEqual(1);
  await undo.click();
  await settled(page);
  expect(await read()).toEqual(before);
  await expect(undo).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await settled(page);
  await page.reload();
  await settled(page);
  await expect(page.getByRole('radio', { name: 'Even rounds' })).toBeChecked();
  await goTo(page, 'Crochet');
  await expect.poll(() => options(page).allTextContents()).toEqual(even.lines);
});

test('the view stays when increases are placed the other way', async ({ page }) => {
  await startWith(page, 'Vase');
  const front = await look(page);
  await picture(page).press('ArrowLeft');
  // The object has no outline while something else has the focus.
  await page.getByRole('radio', { name: 'Where needed' }).focus();
  await page.mouse.move(0, 0);
  const turned = await look(page);
  expect(turned).not.toBe(front);
  await placeBy(page, 'Even rounds');
  expect(await look(page)).not.toBe(turned);
  await placeBy(page, 'Where needed');
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(turned);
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

for (const stage of ['Design', 'Crochet'] as const) {
  test(`what leads back to all of the object is only there when it is needed, in ${stage}`, async ({
    page,
  }) => {
    await startWith(page, 'Vase');
    await goTo(page, stage);
    await page.mouse.move(0, 0);
    const front = await look(page);
    const back = page.getByRole('button', { name: 'Show all' });
    await expect(back).toHaveCount(0);
    for (const key of ['ArrowLeft', '+']) {
      await picture(page).press(key);
      await expect(back).toBeVisible();
      await back.click();
      await expect(picture(page)).toBeFocused();
      await page.mouse.move(0, 0);
      await expect(back).toHaveCount(0);
      expect(await look(page)).toBe(front);
    }

    // The second click of a double click meets nothing, and so lets go of nothing.
    await picture(page).click();
    const chosen = page.locator('.lines [aria-selected="true"], .parts [aria-pressed="true"]');
    await expect(chosen).toHaveCount(1);
    await picture(page).press('+');
    await back.dblclick();
    await expect(back).toHaveCount(0);
    await expect(chosen).toHaveCount(1);
  });
}

test('the object of an earlier shape is marked as such', async ({ page }) => {
  await startWithWalledHat(page);
  await goTo(page, 'Crochet');
  await options(page).nth(12).click();
  const own = await details(page).innerText();
  await goTo(page, 'Design');
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await page.keyboard.press('Escape');
  const whole = page.locator('.whole-panel');
  await expect(whole).toBeVisible();
  await goTo(page, 'Crochet');
  await expect(page.getByText('from before the change')).toBeVisible();
  const share = await openShare(page);
  await expect(share.getByRole('button', { name: 'Print or PDF' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await picture(page).click();
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(details(page)).toHaveCount(0);
  // Nothing can be chosen, and what was is there again with a pattern for the shape.
  await picture(page).press('ArrowRight');
  await page.getByRole('button', { name: 'Settings', exact: true }).press('ArrowRight');
  await goTo(page, 'Design');
  await page.getByRole('button', { name: 'Undo' }).click();
  await goTo(page, 'Crochet');
  await settled(page);
  expect(await details(page).innerText()).toBe(own);
});

test('what was asked for is drawn over what can be made', async ({ page }) => {
  await startWithWalledHat(page);
  await objectShown(page);
  await page.locator('.parts').getByRole('button', { name: /^Brim/ }).click();
  const wanted = page.locator('.outlines .wanted');
  await expect(wanted).toHaveAttribute('d', '');
  await type(page, 'Along the fabric', '1');
  await expect(wanted).toHaveAttribute('d', /^M/);
  await page.locator('.findings .remedy').click();
  await expect(page.locator('.findings')).not.toContainText('Not enough fabric');
  await expect(wanted).toHaveAttribute('d', '');
});

test('everything else works in a browser without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await lookAt(page, 'Vase');
  await expect(objectOf(page).getByText('cannot draw in 3D')).toBeVisible();
  await options(page).nth(6).click();
  await expect(chosenLine(page)).toBeInViewport();
  await expect(details(page).getByText('of fabric')).toBeVisible();
});

test('zooming with the keys keeps the beginning of the chosen step where it is', async ({
  page,
}) => {
  await lookAt(page, 'Vase');
  await options(page).nth(20).click();
  await look(page);
  const before = (await beginningSeen(page))!;
  for (let i = 0; i < 4; i++) await picture(page).press('+');
  await look(page);
  expect(Math.abs((await beginningSeen(page))! - before)).toBeLessThan(0.1);
});

for (const [name, which] of [
  ['beginning', /^\d\sHDC$/],
  ['line inside a run', /^\d\d+\sHDC/],
] as const) {
  test(`a chosen ${name} stays chosen while the shape changes`, async ({ page }) => {
    await lookAt(page, 'Vase');
    await options(page).filter({ hasText: which }).first().click();
    const holds = async () => {
      await goTo(page, 'Crochet');
      await settled(page);
      await expect(chosenLine(page)).toHaveText(name === 'line inside a run' ? /HDC|INC/ : which);
      await goTo(page, 'Design');
    };
    await goTo(page, 'Design');
    await page
      .locator('.parts')
      .getByRole('button', { name: /^Belly/ })
      .click();
    await type(page, 'Across', '20');
    await holds();
    await page.getByRole('button', { name: 'Undo' }).click();
    await holds();
    await page.getByRole('button', { name: 'Redo' }).click();
    await holds();
    await toWhole(page);
    await page.getByRole('radio', { name: 'Top' }).check();
    await holds();
  });
}
