import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  choosePart,
  choosePoint,
  chooseStitch,
  details,
  goTo,
  madeBy,
  nameField,
  objectShown,
  openFile,
  openSetting,
  openSettings,
  openShare,
  patternLines,
  placeBy,
  seen,
  settled,
  splitByRound,
  startWith,
  startWithWalledHat,
  stitchNumber,
  stretches,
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
  await expect(chosenLine(page).locator('.text')).toHaveText(line?.text ?? '?');
  await expect(page.locator('.stitch-flag')).toBeVisible();
  await expect(details(page).getByText('Worked into')).toBeVisible();

  const repeated = lines.findIndex(({ text }) => /^\[.*DEC\]/.test(text));
  await options(page).nth(repeated).click();
  expect(await stitchNumber(page)).toBe(lines[repeated].first);
  await expect(details(page).locator('.step-now')).toContainText('time 1 of');
  await page.keyboard.press('ArrowDown');
  expect(await stitchNumber(page)).toBe(lines[repeated + 1].first);
  await page.keyboard.press('ArrowLeft');
  expect(await stitchNumber(page)).toBe(lines[repeated].last);
  await expect(chosenLine(page).locator('.text')).toHaveText(lines[repeated].text);
  await expect(details(page).locator('.step-now p')).toHaveText(/^DEC · time (\d) of \1$/);
  await page.keyboard.press('Escape');
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(page.locator('.stitch-flag')).toBeHidden();
});

test('every stitch of a long run is found, and the way back to its line', async ({ page }) => {
  await lookAt(page, 'Round hat');
  const lines = await stretches(page);
  const length = ({ first, last }: (typeof lines)[number]) => last - first;
  const longest = lines.reduce((a, b) => (length(b) > length(a) ? b : a));
  await options(page).nth(lines.indexOf(longest)).click();
  const position = details(page).locator('.step-now');
  await expect(position).toContainText('HDC 1 of');
  while ((await stitchNumber(page)) < longest.first + 1000) {
    await picture(page).press('ArrowDown');
  }
  const nth = async () => ((await stitchNumber(page)) - longest.first + 1).toLocaleString('en');
  await expect(position).toContainText(`HDC ${await nth()} of`);
  await picture(page).press('ArrowRight');
  await expect(position).toContainText(`HDC ${await nth()} of`);
  await expect(chosenLine(page).locator('.text')).toHaveText(longest.text);
  await expect(chosenLine(page)).toBeInViewport();

  await splitByRound(page);
  await expect(chosenLine(page)).toBeInViewport();
});

test('arrow keys go from stitch to stitch and once around', async ({ page }) => {
  await lookAt(page, 'Cone');
  await look(page);
  await chooseStitch(page, 500);
  const facts = details(page);
  const below = async () => Number(await facts.locator('.facts .link').first().textContent());
  const close = facts.getByRole('button', { name: 'Close' });
  const list = page.getByRole('listbox', { name: 'Instructions' });
  for (const target of [picture(page), close]) {
    const from = await stitchNumber(page);
    await target.press('ArrowRight');
    expect(await stitchNumber(page)).toBe(from + 1);
    await target.press('ArrowLeft');
    expect(await stitchNumber(page)).toBe(from);
    const parent = await below();
    // The cone is worked from its tip down.
    await target.press('ArrowUp');
    expect(await stitchNumber(page)).toBe(parent);
    await target.press('ArrowDown');
    expect(await stitchNumber(page)).toBe(from);
  }
  // Together with these keys they are the browser's, which goes back a page with one of them.
  for (const target of [picture(page), close, list]) {
    for (const held of ['Alt', 'Control', 'Meta']) {
      await target.press(`${held}+ArrowLeft`);
      expect(await stitchNumber(page), held).toBe(500);
    }
  }
  await facts.locator('.facts .link').first().click();
  const chosen = await stitchNumber(page);
  expect(chosen).toBeLessThan(500);
  // What is being typed has arrow keys of its own.
  const name = nameField(page);
  await name.fill('Hat');
  await name.press('ArrowLeft');
  expect(await stitchNumber(page)).toBe(chosen);
  await close.press('Escape');
  await expect(facts).toHaveCount(0);
  await expect(chosenLine(page)).toHaveCount(0);
});

test('arrow keys scroll what opens over the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 240 });
  await startWith(page, 'Vase');
  const settings = await openSettings(page);
  await settings.getByRole('heading').click();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => settings.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
});

test('the place within a round is marked in its line, and said beside it', async ({ page }) => {
  await lookAt(page, 'Mushroom hat');
  await splitByRound(page);
  const step = chosenLine(page).locator('[aria-current="step"]');
  const place = details(page).locator('.facts > div', { hasText: 'In the round' });
  await chooseStitch(page, 2797);
  await expect(step).toHaveText('22\u00a0HDC,\u00a0INC');
  const [, first] = /(\d+) of 133$/.exec((await place.textContent()) ?? '') ?? [];
  const round = await chosenLine(page).locator('.round').textContent();
  await chooseStitch(page, 2867);
  await expect(place).toHaveText(new RegExp(`${Number(first) + 70} of 133$`));
  await expect(chosenLine(page).locator('.round')).toHaveText(round ?? '?');
  const steps = chosenLine(page).locator('.phrase');
  await expect(steps.nth(5)).toHaveAttribute('aria-current', 'step');

  // What it says goes on from there, as in the panel.
  const texts = await steps.allTextContents();
  const before = texts.slice(0, 3).reduce((sum, text) => sum + madeBy(text), 0);
  await steps.nth(3).click();
  await expect(step).toHaveText(texts[3]);
  await expect(place).toHaveText(new RegExp(`${before + 1} of 133$`));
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
    for (const isSplit of [false, true]) {
      await splitByRound(page, isSplit);
      for (const stitch of [2996, 700, 3200]) {
        await chooseStitch(page, stitch);
        // The arrow keys bring into view what the pointer has left where it was.
        await page.keyboard.press('ArrowRight');
        const step = chosenLine(page).locator('[aria-current="step"]');
        await expect.poll(() => seen(step), `${stitch}`).toBeGreaterThan(0.98);
      }
    }
  });
}

test('what is clicked in the list is chosen, and stays under the pointer', async ({ page }) => {
  await lookAt(page, 'Vase');
  const lines = await stretches(page);
  const fourth = options(page).nth(3);
  const box = (await fourth.boundingBox())!;
  await page.mouse.click(box.x + 60, box.y + 8);
  await expect(fourth).toHaveAttribute('aria-selected', 'true');
  expect(await stitchNumber(page)).toBe(lines[3].first);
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
  const print = page.getByRole('button', { name: 'Print or save as PDF' });
  const before = await print.boundingBox();
  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await print.boundingBox()).toEqual(before);
});

test('the pattern is split by round, and the same stitches stay chosen', async ({ page }) => {
  await lookAt(page, 'Vase');
  const total = (await stretches(page)).at(-1)?.last;
  await chooseStitch(page, 1000);
  await splitByRound(page);
  await expect(chosenLine(page)).toBeInViewport();
  expect(await stitchNumber(page)).toBe(1000);
  expect((await stretches(page)).at(-1)?.last).toBe(total);

  let next = 1;
  let [made, rounds] = [0, 1];
  for (const option of await options(page).all()) {
    const { text, round, count, said } = await option.evaluate((element) => ({
      text: element.querySelector('.text')?.textContent ?? '',
      round: element.querySelector('.round [aria-hidden]')?.textContent,
      count: Number.parseInt(element.querySelector('.around')?.textContent ?? '', 10),
      said: element.querySelector('.around')?.textContent ?? '',
    }));
    if (round) {
      const [from, to = from] = round.split('–').map(Number);
      expect(from).toBe(next);
      next = to + 1;
      rounds = next - from;
    }
    made += madeBy(text);
    if (Number.isNaN(count)) continue;
    expect(made, text).toBe(rounds * count);
    expect(said).toBe(`${count} around`);
    made = 0;
  }
  await splitByRound(page, false);
  await expect(chosenLine(page)).toBeInViewport();
  expect(await stitchNumber(page)).toBe(1000);
});

test('the number at the end of a round says what it counts, from the first one on', async ({
  page,
}) => {
  await lookAt(page, 'Mushroom hat');
  const lines = page.locator('.lines').getByRole('option');
  const word = page.locator('.lines').getByText('around', { exact: true });
  // Lines that do not end with a round have none.
  await expect(lines.nth(1)).toHaveText('61\u00a0HDC,\u00a0INC');
  await expect(word).toHaveCount(0);
  await splitByRound(page);
  await expect(lines.first()).toHaveText('Round 1: 1Magic ring: 5\u00a0HDC5 around');
  await expect(word.first()).toBeInViewport({ ratio: 1 });
  await lines.nth(12).evaluate((line) => line.scrollIntoView({ block: 'end' }));
  await expect(word.first()).toBeInViewport({ ratio: 1 });
});

test('what the whole piece comes to is said where one begins, and how it is worked', async ({
  page,
}) => {
  await lookAt(page, 'Mushroom hat');
  const start = page.getByRole('region', { name: 'Start crocheting' });
  await expect(start).toContainText('3,398 stitches in one spiral');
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
  for (const isSplit of [false, true]) {
    await splitByRound(page, isSplit);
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
  await chooseStitch(page, 1000);
  const lines = () => options(page).allTextContents();
  /** What the pattern says, and where in it the chosen stitch is. */
  const read = async () => {
    await goTo(page, 'Crochet');
    await settled(page);
    await expect(chosenLine(page)).toBeInViewport();
    const fact = async (name: string) =>
      Number.parseInt(
        await details(page)
          .locator('.facts > div')
          .filter({ has: page.getByText(name, { exact: true }) })
          .locator('dd')
          .innerText(),
        10,
      );
    const all = {
      lines: await lines(),
      place: await details(page).getByRole('heading').textContent(),
      nth: await fact('In the round'),
      total: (await stretches(page)).at(-1)?.last,
    };
    await goTo(page, 'Design');
    return all;
  };
  const undo = page.getByRole('button', { name: 'Undo' });
  const before = await read();
  await expect(undo).toBeDisabled();

  await placeBy(page, 'Even rounds');
  const even = await read();
  expect(even.lines).not.toEqual(before.lines);
  expect(even.place).toBe(before.place);
  expect(Math.abs(even.nth - before.nth)).toBeLessThanOrEqual(2);
  await undo.click();
  await settled(page);
  expect(await read()).toEqual(before);
  await expect(undo).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await settled(page);
  await page.reload();
  await settled(page);
  await openSetting(page, 'Increases');
  await expect(page.getByRole('radio', { name: 'Even rounds' })).toBeChecked();
  await goTo(page, 'Crochet');
  expect(await lines()).toEqual(even.lines);
});

test('the view stays when increases are placed the other way', async ({ page }) => {
  await startWith(page, 'Vase');
  await openSetting(page, 'Increases');
  const front = await look(page);
  await picture(page).press('ArrowLeft');
  // The object has no outline while something else has the focus.
  await page.getByRole('radio', { name: 'Stitch by stitch' }).focus();
  await page.mouse.move(0, 0);
  const turned = await look(page);
  expect(turned).not.toBe(front);
  await placeBy(page, 'Even rounds');
  expect(await look(page)).not.toBe(turned);
  await placeBy(page, 'Stitch by stitch');
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(turned);
});

test('an object whose increases keep another distance stays as it is until that is changed', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  const usual = await patternLines(page);
  await openSetting(page, 'Increases');
  const asUsual = page.getByRole('button', { name: 'Place them as usual' });
  await expect(asUsual).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    openShare(page).then((share) => share.getByRole('button', { name: 'Save a copy' }).click()),
  ]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  file.design.generation.ridgeAvoidance = 0;
  await openFile(page, file);
  await settled(page);
  const own = await patternLines(page);
  expect(own).not.toBe(usual);
  await openSetting(page, 'Increases');
  await expect(page.getByText('more of them than usual lie right above')).toBeVisible();
  await asUsual.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'Stitch by stitch' })).toBeFocused();
  await settled(page);
  await expect(asUsual).toHaveCount(0);
  expect(await patternLines(page)).toBe(usual);
  await page.getByRole('button', { name: 'Undo' }).click();
  await settled(page);
  expect(await patternLines(page)).toBe(own);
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
    const chosen = page.locator('.stitch-flag, .parts [aria-pressed="true"]').filter({
      visible: true,
    });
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
  await chooseStitch(page, 500);
  await goTo(page, 'Design');
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await page.keyboard.press('Escape');
  const whole = page.getByRole('region', { name: 'Whole object' });
  await expect(whole).toBeVisible();
  await goTo(page, 'Crochet');
  await expect(page.getByText('from before the change')).toBeVisible();
  const share = await openShare(page);
  await expect(share.getByRole('button', { name: 'Print or save as PDF' })).toBeDisabled();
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
  expect(await stitchNumber(page)).toBe(500);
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
  await chooseStitch(page, 100);
  await expect(chosenLine(page)).toBeInViewport();
  await expect(details(page).getByText('Worked into')).toBeVisible();
});

test('zooming with the keys keeps the chosen stitch where it is', async ({ page }) => {
  await lookAt(page, 'Vase');
  await chooseStitch(page, 1500);
  await look(page);
  const ring = async () => {
    const box = await picture(page).locator('.stitch-flag').boundingBox();
    if (box === null) throw new Error('No stitch is marked');
    return box;
  };
  const before = await ring();
  for (let i = 0; i < 8; i++) {
    await picture(page).press('+');
  }
  await look(page);
  const after = await ring();
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(3);
});

for (const [name, which] of [
  ['magic ring', /^Magic ring/],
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
