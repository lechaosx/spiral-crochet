import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  choosePoint,
  chooseStitch,
  compared,
  field,
  goTo,
  madeBy,
  objectShown,
  openDetails,
  openIncreases,
  openView,
  patternLines,
  placeBy,
  seen,
  settled,
  show,
  startWith,
  stitchNumber,
  stretches,
  test,
  type,
} from './helpers.ts';

const objectOf = (page: Page) => page.getByRole('region', { name: 'Object', exact: true });
const about = (page: Page) => page.getByRole('region', { name: /^Stitch \d/ });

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
      .update(await picture(page).screenshot())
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
  await expect(about(page)).toHaveCount(0);
  await expect((await openDetails(page)).getByText('Worked into')).toBeVisible();

  const repeated = lines.findIndex(({ text }) => /^\[.*DEC\]/.test(text));
  await options(page).nth(repeated).click();
  expect(await stitchNumber(page)).toBe(lines[repeated].first);
  await expect(about(page).locator('.step-now')).toContainText('time 1 of');
  await page.keyboard.press('ArrowDown');
  expect(await stitchNumber(page)).toBe(lines[repeated + 1].first);
  await page.keyboard.press('ArrowLeft');
  expect(await stitchNumber(page)).toBe(lines[repeated].last);
  await expect(chosenLine(page).locator('.text')).toHaveText(lines[repeated].text);
  await expect(about(page).locator('.step-now p')).toHaveText(/^DEC · time (\d) of \1$/);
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
  const position = (await openDetails(page)).locator('.step-now');
  await expect(position).toContainText('HDC 1 of');
  while ((await stitchNumber(page)) < longest.first + 1000) await page.keyboard.press('ArrowDown');
  const nth = async () => ((await stitchNumber(page)) - longest.first + 1).toLocaleString('en');
  await expect(position).toContainText(`HDC ${await nth()} of`);
  await page.keyboard.press('ArrowRight');
  await expect(position).toContainText(`HDC ${await nth()} of`);
  await expect(chosenLine(page).locator('.text')).toHaveText(longest.text);
  await expect(chosenLine(page)).toBeInViewport();

  await show(page, 'Split the pattern by round');
  await expect(chosenLine(page)).toBeInViewport();
});

test('arrow keys go from stitch to stitch and once around', async ({ page }) => {
  await lookAt(page, 'Cone');
  await look(page);
  await chooseStitch(page, 500);
  const details = await openDetails(page);
  const below = async () => Number(await details.locator('.facts .link').first().textContent());
  const list = page.getByRole('listbox', { name: 'Instructions' });
  const button = page.getByRole('button', { name: 'Details' });
  for (const target of [picture(page), button, details]) {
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
  for (const target of [picture(page), button, details, list]) {
    for (const held of ['Alt', 'Control', 'Meta']) {
      await target.press(`${held}+ArrowLeft`);
      expect(await stitchNumber(page), held).toBe(500);
    }
  }
  await details.locator('.facts .link').first().click();
  const chosen = await stitchNumber(page);
  expect(chosen).toBeLessThan(500);
  // What is being typed has arrow keys of its own.
  const name = field(page, 'Name of the object');
  await name.fill('Hat');
  await name.press('ArrowLeft');
  expect(await stitchNumber(page)).toBe(chosen);
  await details.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(chosenLine(page)).toHaveCount(1);
  await button.press('Escape');
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(page.locator('.place-card')).toHaveCount(0);
});

test('arrow keys scroll what is read while no stitch is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 340 });
  await lookAt(page, 'Vase');
  await page.getByRole('button', { name: 'How to read it' }).click();
  const help = page.getByRole('dialog', { name: 'How to read it' });
  await help.locator('p').first().click();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => help.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
});

test('the place within a round is marked in its line, and said beside it', async ({ page }) => {
  await lookAt(page, 'Mushroom hat');
  await show(page, 'Split the pattern by round');
  const step = chosenLine(page).locator('[aria-current="step"]');
  const place = about(page).locator('.facts > div', { hasText: 'Stitch of the round' });
  await chooseStitch(page, 3065);
  await openDetails(page);
  await expect(step).toHaveText('15\u00a0HDC,\u00a0INC');
  const [, first] = /(\d+) of 155$/.exec((await place.textContent()) ?? '') ?? [];
  const round = await chosenLine(page).locator('.round').textContent();
  await chooseStitch(page, 3109);
  await expect(place).toHaveText(new RegExp(`${Number(first) + 44} of 155$`));
  await expect(chosenLine(page).locator('.round')).toHaveText(round ?? '?');
  const steps = chosenLine(page).locator('.phrase');
  await expect(steps.nth(5)).toHaveAttribute('aria-current', 'step');

  // What it says goes on from there, as in the panel.
  const texts = await steps.allTextContents();
  const before = texts.slice(0, 3).reduce((sum, text) => sum + madeBy(text), 0);
  await steps.nth(3).click();
  await expect(step).toHaveText(texts[3]);
  await expect(place).toHaveText(new RegExp(`${before + 1} of 155$`));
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
      await show(page, 'Split the pattern by round', isSplit);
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
  const print = page.getByRole('button', { name: 'Print' });
  const before = await print.boundingBox();
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.locator('.pattern [aria-live]')).toHaveText('Copied');
  expect(await print.boundingBox()).toEqual(before);
});

test('the pattern is split by round, and the same stitches stay chosen', async ({ page }) => {
  await lookAt(page, 'Vase');
  const total = (await stretches(page)).at(-1)?.last;
  await chooseStitch(page, 1000);
  await show(page, 'Split the pattern by round');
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
    expect(said).toBe(`${count} stitches`);
    made = 0;
  }
  await expect(await openDetails(page)).toContainText(`of ${next - 1}`);
  await show(page, 'Split the pattern by round', false);
  await expect(chosenLine(page)).toBeInViewport();
  expect(await stitchNumber(page)).toBe(1000);
});

test('every part of the pattern says how many stitches it has, also beside a long name', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await page.getByRole('button', { name: /^Crown, / }).click();
  await type(page, 'Name of the part', 'The upper half of a very tall mushroom');
  await goTo(page, 'Crochet');
  await settled(page);
  const parts = page.locator('.lines').getByRole('group');
  for (const isSplit of [false, true]) {
    await show(page, 'Split the pattern by round', isSplit);
    for (const part of await parts.all()) {
      const made = (await part.locator('.text').allTextContents())
        .map(madeBy)
        .reduce((sum, count) => sum + count, 0);
      const said = part.locator('.part-title > small');
      await expect(said).toHaveText(`${made.toLocaleString('en')} stitches`);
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

test('the other way to place increases is chosen, compared and undone', async ({ page }) => {
  await lookAt(page, 'Vase');
  await chooseStitch(page, 1000);
  const lines = () => options(page).allTextContents();
  /** What the pattern says, and where in it the chosen stitch is. */
  const read = async () => {
    await goTo(page, 'Crochet');
    await settled(page);
    await expect(chosenLine(page)).toBeInViewport();
    await openDetails(page);
    const fact = async (name: string) =>
      Number.parseInt(
        await about(page)
          .locator('.facts > div')
          .filter({ has: page.getByText(name, { exact: true }) })
          .locator('dd')
          .innerText(),
        10,
      );
    const all = {
      lines: await lines(),
      round: await fact('Round'),
      nth: await fact('Stitch of the round'),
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
  expect(even.round).toBe(before.round);
  expect(Math.abs(even.nth - before.nth)).toBeLessThanOrEqual(2);
  await openIncreases(page);
  await compared(page);
  await page.getByRole('button', { name: 'Compare the two' }).click();
  const row = page.getByRole('row', { name: /^Stitches/ });
  const total = await row.getByRole('cell').nth(1).innerText();
  expect(Number(total.replace(',', ''))).toBe(even.total);
  await page.keyboard.press('Escape');

  await undo.click();
  await settled(page);
  expect(await read()).toEqual(before);
  await expect(undo).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await settled(page);
  await page.reload();
  await settled(page);
  await openIncreases(page);
  await expect(page.getByRole('radio', { name: 'Even rounds' })).toBeChecked();
  await goTo(page, 'Crochet');
  expect(await lines()).toEqual(even.lines);
});

test('the view and the cut stay when increases are placed the other way', async ({ page }) => {
  await startWith(page, 'Vase');
  await openIncreases(page);
  const front = await look(page);
  await show(page, 'Cut open');
  const sheet = await openView(page);
  await sheet.getByRole('radio', { name: 'Across' }).check();
  await sheet.getByRole('slider').press('PageDown');
  const place = sheet.getByRole('region', { name: 'Cut' }).locator('label');
  const height = await place.allTextContents();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await picture(page).press('ArrowLeft');
  // The object has no outline while something else has the focus.
  await page.getByRole('radio', { name: 'Stitch by stitch' }).focus();
  await page.mouse.move(0, 0);
  const turned = await look(page);
  expect(turned).not.toBe(front);
  await placeBy(page, 'Even rounds');
  expect(await look(page)).not.toBe(turned);
  await openView(page);
  expect(await place.allTextContents()).toEqual(height);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await placeBy(page, 'Stitch by stitch');
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(turned);
});

test('an object whose increases keep another distance stays as it is until that is changed', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  const usual = await patternLines(page);
  await openIncreases(page);
  const asUsual = page.getByRole('button', { name: 'Place them as usual' });
  await expect(page.getByRole('button', { name: 'Compare the two' })).toBeVisible();
  await expect(asUsual).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export' }).click(),
  ]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  file.design.generation.ridgeAvoidance = 0;
  await page.goto('/');
  await page.getByLabel('Project file').setInputFiles({
    name: 'vase.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await settled(page);
  const own = await patternLines(page);
  expect(own).not.toBe(usual);
  await openIncreases(page);
  await expect(page.getByText('more increases than usual lie right above')).toBeVisible();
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

test('the ways to show the object stay where they are when others join them', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const view = page.getByRole('button', { name: 'View', exact: true });
  const before = await view.boundingBox();
  await page.getByRole('button', { name: 'Start crocheting' }).click();
  await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();
  expect(await view.boundingBox()).toEqual(before);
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
  test(`the drawn shape and the spiral are laid over the object in ${stage}, and taken off`, async ({
    page,
  }) => {
    await startWith(page, 'Ball');
    await goTo(page, stage);
    await page.mouse.move(0, 0);
    const alone = await look(page);
    let before = alone;
    for (const way of ['Drawn shape', 'Spiral'] as const) {
      await show(page, way);
      await page.mouse.move(0, 0);
      await expect.poll(() => look(page)).not.toBe(before);
      before = await look(page);
    }
    // Whole stitches come as close as they can, so there is nothing to explain a colour for.
    const colours = page.getByRole('list', { name: 'Stitches that are off the drawn shape' });
    await expect((await openView(page)).getByText('Cut open')).toBeVisible();
    await expect(colours).toHaveCount(0);
    for (const way of ['Drawn shape', 'Spiral'] as const) await show(page, way, false);
    await page.mouse.move(0, 0);
    await expect.poll(() => look(page)).toBe(alone);
  });
}

test('a part that is chosen is not hidden by the ways to show the object', async ({ page }) => {
  await startWith(page, 'Vase');
  for (const where of ['.parts', '.line']) {
    await openView(page);
    await page
      .locator(where)
      .getByRole('button', { name: /^Belly/ })
      .click();
    await expect(page.getByRole('region', { name: 'View' })).toHaveCount(0);
    await expect(field(page, 'Name of the part')).toHaveValue('Belly');
    await page.locator('.row.whole').click();
  }
});

test('how close the stitches come is said, and leads to the one that is furthest off', async ({
  page,
}) => {
  await startWith(page, 'Ball');
  await look(page);
  const findings = page.locator('.findings');
  await expect(findings).toContainText('Every stitch is within');
  await expect(findings).toContainText(/The furthest is [\d.]+ mm (inside|outside) it/);
  const flag = page.locator('.stitch-flag');
  await expect(flag).toBeHidden();
  await findings.getByRole('button', { name: 'Show it' }).click();
  await expect(flag).toBeVisible();
  await look(page);
  await expect(flag).not.toHaveClass(/is-behind/);
  await page.locator('.parts .row').nth(1).click();
  await expect(flag).toBeHidden();
  await page.getByRole('button', { name: 'Edit drawing' }).click();
  await expect(findings.getByRole('button', { name: 'Show it' })).toHaveCount(0);
});

test('a cut goes through the chosen stitch and tells its size', async ({ page }) => {
  await lookAt(page, 'Round hat');
  const tube = (await stretches(page)).find(({ last }) => last >= 2800)!;
  await chooseStitch(page, tube.first);
  await show(page, 'Cut open');
  await openView(page);
  await page.getByRole('radio', { name: 'Across' }).check();
  const cut = page.getByRole('region', { name: 'Cut' });
  await expect(cut).toContainText('Drawn17 cm × 17 cm');
  await cut.getByRole('slider').press('Home');
  await expect(cut).not.toContainText('17 cm × 17 cm');
  await page.getByRole('radio', { name: 'Lengthwise' }).check();
  await expect(cut).toContainText('Drawn17 cm × 16.5 cm');
});

test('a chosen stitch goes with the half that is cut away', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  await picture(page).click();
  const flag = page.locator('.stitch-flag');
  await expect(flag).toBeVisible();
  await show(page, 'Cut open');
  await expect(flag).toBeHidden();
  await expect(objectOf(page).getByText('is in the part that is cut away')).toBeVisible();
  await openView(page);
  await page.getByRole('region', { name: 'Cut' }).getByRole('slider').press('End');
  await expect(flag).toBeVisible();
  await expect(objectOf(page).getByText('is in the part that is cut away')).toHaveCount(0);
});

test('the object of an earlier shape is marked as such', async ({ page }) => {
  await lookAt(page, 'Mushroom hat');
  await chooseStitch(page, 500);
  await goTo(page, 'Design');
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await expect(page.locator('.closeness')).toHaveCount(0);
  await goTo(page, 'Crochet');
  await expect(page.getByText('from before the change')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share' })).toBeDisabled();
  await picture(page).click();
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(page.locator('.place-card')).toHaveCount(0);
  // Nothing can be chosen, and what was is there again with a pattern for the shape.
  await picture(page).press('ArrowRight');
  await page.getByRole('button', { name: 'View', exact: true }).press('ArrowRight');
  await goTo(page, 'Design');
  await page.getByRole('button', { name: 'Undo' }).click();
  await goTo(page, 'Crochet');
  await settled(page);
  expect(await stitchNumber(page)).toBe(500);
});

test('what was asked for is drawn over what can be made, and so is what a fix would do', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await objectShown(page);
  await page.locator('.parts').getByRole('button', { name: /^Brim/ }).click();
  const [wanted, proposal] = ['.wanted', '.fixed'].map((one) => page.locator(`.outlines ${one}`));
  await expect(wanted).toHaveAttribute('d', '');
  await type(page, 'Along the fabric', '1');
  await expect(wanted).toHaveAttribute('d', /^M/);
  await expect(proposal).toHaveAttribute('d', '');
  const fix = page.locator('.findings .remedy');
  await fix.hover();
  await expect(proposal).toHaveAttribute('d', /^M/);
  expect(await proposal.getAttribute('d')).not.toBe(await wanted.getAttribute('d'));
  await page.mouse.move(700, 20);
  await expect(proposal).toHaveAttribute('d', '');
  await fix.focus();
  await expect(proposal).toHaveAttribute('d', /^M/);
  await expect(field(page, 'Along the fabric')).toHaveValue('1');
  await fix.press('Enter');
  await expect(page.locator('.findings')).not.toContainText('Not enough fabric');
  for (const line of [wanted, proposal]) await expect(line).toHaveAttribute('d', '');
});

test('everything else works in a browser without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await lookAt(page, 'Vase');
  await expect(objectOf(page).getByText('cannot draw in 3D')).toBeVisible();
  await chooseStitch(page, 100);
  await expect(chosenLine(page)).toBeInViewport();
  await show(page, 'Cut open');
  await openView(page);
  await expect(page.getByRole('region', { name: 'Cut' })).toContainText('cm × ');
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

test('a lengthwise cut is turned to when it is made', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  for (let i = 0; i < 8; i++) await picture(page).press('ArrowRight');
  await show(page, 'Cut open');
  await openView(page);
  await page.mouse.move(0, 0);
  const made = await look(page);
  await page.getByRole('button', { name: 'Look straight at it' }).click();
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(made);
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
