import { createHash } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  choosePoint,
  field,
  goTo,
  objectShown,
  placeBy,
  seen,
  settled,
  startWith,
  test,
  type,
} from './helpers.ts';

const objectOf = (page: Page) => page.getByRole('region', { name: 'Object', exact: true });
const about = (page: Page) => page.getByRole('complementary', { name: 'The chosen stitch' });

async function lookAt(page: Page, name: string) {
  await startWith(page, name);
  await goTo(page, 'Stitches');
  await settled(page);
}
const picture = (page: Page) => page.getByRole('application');
const line = (page: Page) => page.getByRole('slider', { name: 'Follow the spiral' });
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

/** How many stitches a text of the pattern makes, worked out from what it says. */
function madeBy(text: string): number {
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
async function stretches(page: Page) {
  let made = 0;
  return (await options(page).locator('.text').allTextContents()).map((text) => {
    const first = made + 1;
    made += madeBy(text);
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
  await expect(chosenLine(page).locator('.text')).toHaveText(line?.text ?? '?');
  await expect(about(page).getByText('Worked into')).toBeVisible();
  await expect(page.locator('.stitch-flag')).toBeVisible();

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
  const longest = lines.reduce((a, b) => (b.last - b.first > a.last - a.first ? b : a));
  const inside = longest.first + 1000;
  expect(inside).toBeLessThan(longest.last);
  const position = about(page).locator('.step-now');
  await type(page, 'Stitch', String(inside));
  await expect(position).toContainText('HDC 1,001 of');
  await expect(chosenLine(page).locator('.text')).toHaveText(longest.text);
  await expect(chosenLine(page)).toBeInViewport();
  await page.getByRole('button', { name: 'Next stitch' }).click();
  await expect(position).toContainText('HDC 1,002 of');
  await line(page).press('Home');
  await expect(chosenLine(page)).toContainText('Magic ring');
  await page.getByRole('button', { name: 'Next increase or decrease' }).click();
  await expect(position).toContainText('INC 1 of 8, first of the two');

  await page.getByRole('checkbox', { name: 'Split by round' }).check();
  await type(page, 'Stitch', String(inside));
  await expect(chosenLine(page)).toBeInViewport();
});

test('the line along the bottom is dragged to a stitch', async ({ page }) => {
  await lookAt(page, 'Vase');
  await look(page);
  const { x, y, width } = (await line(page).boundingBox())!;
  const total = Number(await line(page).getAttribute('aria-valuemax'));
  // A number that is typed but not confirmed does not take the choice back.
  await page.getByRole('textbox', { name: 'Stitch', exact: true }).fill('3');
  await page.mouse.move(x + 0.2 * width, y + 60);
  await page.mouse.down();
  for (const share of [0.2, 0.5, 0.8]) {
    await page.mouse.move(x + share * width, y + 60);
    await expect.poll(() => stitchNumber(page)).toBeCloseTo(share * total, -1);
    await expect(chosenLine(page)).toBeInViewport();
  }
  // It holds on beyond its end.
  await page.mouse.move(x + 2 * width, y - 200);
  await expect.poll(() => stitchNumber(page)).toBe(total);
  await page.mouse.up();
  await page.mouse.move(x + 0.1 * width, y + 60);
  expect(await stitchNumber(page)).toBe(total);
  await expect(page.locator('.stitch-flag')).not.toHaveClass(/is-behind/);
});

test('arrow keys go from stitch to stitch and once around', async ({ page }) => {
  await lookAt(page, 'Cone');
  await look(page);
  await type(page, 'Stitch', '500');
  const number = field(page, 'Stitch');
  const button = page.getByRole('button', { name: 'Previous stitch' });
  const below = async () => Number(await about(page).locator('.facts .link').first().textContent());
  for (const target of [picture(page), line(page), number, button]) {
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
  const list = page.getByRole('listbox', { name: 'Instructions' });
  for (const target of [picture(page), line(page), number, button, list]) {
    for (const held of ['Alt', 'Control', 'Meta']) {
      await target.press(`${held}+ArrowLeft`);
      expect(await stitchNumber(page), held).toBe(500);
    }
  }
  await line(page).press('Shift+ArrowRight');
  expect(await stitchNumber(page)).toBe(510);
  await about(page).locator('.facts .link').first().click();
  expect(await stitchNumber(page)).toBeLessThan(500);
  // What is being typed has arrow keys of its own.
  await number.fill('321');
  await number.press('ArrowLeft');
  await number.press('Enter');
  expect(await stitchNumber(page)).toBe(321);
  await button.press('Escape');
  await expect(chosenLine(page)).toHaveCount(0);
});

test('arrow keys scroll what is read while no stitch is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await lookAt(page, 'Vase');
  await page.getByRole('button', { name: 'How to read it' }).click();
  const help = page.getByRole('dialog', { name: 'How to read it' });
  await help.locator('p').first().click();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => help.evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(0);
});

test('the place within a round is marked in its line, and said beside it', async ({ page }) => {
  await lookAt(page, 'Mushroom hat');
  await page.getByRole('checkbox', { name: 'Split by round' }).check();
  const step = chosenLine(page).locator('[aria-current="step"]');
  const place = about(page).locator('.facts > div', { hasText: 'Stitch of the round' });
  await type(page, 'Stitch', '3,065');
  await expect(step).toHaveText('15\u00a0HDC,\u00a0INC');
  const [, first] = /(\d+) of 155$/.exec((await place.textContent()) ?? '') ?? [];
  const round = await chosenLine(page).locator('.round').textContent();
  await type(page, 'Stitch', '3109');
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
    // The first one that is chosen leads to what there is to say about it.
    await type(page, 'Stitch', '1');
    const tab = page.getByRole('radio', { name: 'Pattern' });
    if (await tab.isVisible()) await tab.check();
    for (const isSplit of [false, true]) {
      await page.getByRole('checkbox', { name: 'Split by round' }).setChecked(isSplit);
      for (const stitch of ['2996', '700', '3200']) {
        await type(page, 'Stitch', stitch);
        const step = chosenLine(page).locator('[aria-current="step"]');
        await expect.poll(() => seen(step), stitch).toBeGreaterThan(0.98);
      }
    }
  });
}

test('what is clicked in the list is chosen, and stays under the pointer', async ({ page }) => {
  await lookAt(page, 'Vase');
  const lines = await stretches(page);
  const fourth = options(page).nth(3);
  const box = (await fourth.boundingBox())!;
  await field(page, 'Stitch').fill('900');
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

test('a number that is refused is not kept beside another choice', async ({ page }) => {
  await lookAt(page, 'Vase');
  await type(page, 'Stitch', '1,20');
  await expect(page.getByRole('alert')).toContainText('Type a number');
  await expect(chosenLine(page)).toHaveCount(0);
  await options(page).nth(3).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await stitchNumber(page)).toBeGreaterThan(1);
});

test('copying moves none of the buttons beside it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await lookAt(page, 'Vase');
  const print = page.getByRole('button', { name: 'Print' });
  const before = await print.boundingBox();
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.locator('.pattern [aria-live]')).toHaveText('Copied');
  expect(await print.boundingBox()).toEqual(before);

  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const [left, right] = await page.locator('.pattern > .actions').evaluate((row) => {
      const { left, right } = row.getBoundingClientRect();
      const first = row.firstElementChild!.getBoundingClientRect();
      const last = row.lastElementChild!.getBoundingClientRect();
      return [first.left - left, right - last.right];
    });
    expect(right, `at ${width}`).toBeCloseTo(left, 0);
  }
});

test('the object is shown up to the chosen stitch when that is asked for', async ({ page }) => {
  await lookAt(page, 'Vase');
  const upTo = page.getByRole('button', { name: 'Up to here' });
  await expect(upTo).toBeDisabled();
  await type(page, 'Stitch', '900');
  const all = await look(page);
  await upTo.click();
  await page.mouse.move(0, 0);
  const some = await look(page);
  expect(some).not.toBe(all);
  await type(page, 'Stitch', '901');
  expect(await look(page)).not.toBe(some);
});

test('the pattern is split by round, and the same stitches stay chosen', async ({ page }) => {
  await lookAt(page, 'Vase');
  const total = (await stretches(page)).at(-1)?.last;
  await type(page, 'Stitch', '1000');
  const split = page.getByRole('checkbox', { name: 'Split by round' });
  await expect(split).not.toBeChecked();
  await split.check();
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
  await expect(about(page)).toContainText(`of ${next - 1}`);
  await split.uncheck();
  await expect(chosenLine(page)).toBeInViewport();
  expect(await stitchNumber(page)).toBe(1000);
});

test('the other way to place increases is chosen, compared and undone', async ({ page }) => {
  await lookAt(page, 'Vase');
  await type(page, 'Stitch', '1000');
  const lines = () => options(page).allTextContents();
  const fact = async (name: string) =>
    Number.parseInt(
      await about(page)
        .locator('.facts > div')
        .filter({ has: page.getByText(name, { exact: true }) })
        .locator('dd')
        .innerText(),
      10,
    );
  const undo = page.getByRole('button', { name: 'Undo' });
  const [made, round, nth] = [
    await lines(),
    await fact('Round'),
    await fact('Stitch of the round'),
  ];
  await expect(undo).toBeDisabled();

  await placeBy(page, 'Even rounds');
  const even = await lines();
  expect(even).not.toEqual(made);
  expect(await fact('Round')).toBe(round);
  expect(Math.abs((await fact('Stitch of the round')) - nth)).toBeLessThanOrEqual(2);
  await expect(chosenLine(page)).toBeInViewport();
  const total = async (column: number) => {
    const row = page.getByRole('row', { name: /^Stitches/ });
    return Number((await row.getByRole('cell').nth(column).innerText()).replace(',', ''));
  };
  const stretch = (await stretches(page)).at(-1)?.last;
  await page.getByRole('button', { name: 'Compare' }).click();
  expect(await total(1)).toBe(stretch);

  await undo.click();
  await settled(page);
  expect(await lines()).toEqual(made);
  expect(await fact('Round')).toBe(round);
  await expect(undo).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await settled(page);
  await page.reload();
  await goTo(page, 'Stitches');
  await settled(page);
  await expect(page.getByRole('radio', { name: 'Even rounds' })).toBeChecked();
  expect(await lines()).toEqual(even);
});

test('the view and the cut stay when increases are placed the other way', async ({ page }) => {
  await lookAt(page, 'Vase');
  const front = await look(page);
  await page.getByRole('button', { name: 'Cut open' }).click();
  await page.getByRole('radio', { name: 'Across' }).check();
  await page.getByRole('region', { name: 'Cut' }).getByRole('slider').press('PageDown');
  await picture(page).press('ArrowLeft');
  // The object has no outline while something else has the focus.
  await page.getByRole('radio', { name: 'Stitch by stitch' }).focus();
  await page.mouse.move(0, 0);
  const turned = await look(page);
  expect(turned).not.toBe(front);
  const place = page.getByRole('region', { name: 'Cut' }).locator('label');
  const height = await place.allTextContents();
  await placeBy(page, 'Even rounds');
  expect(await place.allTextContents()).toEqual(height);
  expect(await look(page)).not.toBe(turned);
  await placeBy(page, 'Stitch by stitch');
  await page.mouse.move(0, 0);
  expect(await look(page)).toBe(turned);
});

test('the spread of increases is only for those that are placed stitch by stitch', async ({
  page,
}) => {
  await lookAt(page, 'Ball');
  await placeBy(page, 'Even rounds');
  await goTo(page, 'Shape');
  await page.locator('.row.whole').click();
  await expect(field(page, 'Spread of increases')).toBeDisabled();
  await expect(page.locator('.panel')).toContainText('Stitch by stitch');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field(page, 'Spread of increases')).toBeEnabled();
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

test('the drawn shape lies over the stitches, and leads to the one that is furthest off', async ({
  page,
}) => {
  await lookAt(page, 'Ball');
  await look(page);
  const alone = await look(page);
  const drawn = page.getByRole('button', { name: 'Drawn shape' });
  await drawn.click();
  await page.mouse.move(0, 0);
  await expect.poll(() => look(page)).not.toBe(alone);
  const colours = page.getByRole('list', { name: 'Stitches that are off the drawn shape' });
  // Whole stitches come as close as they can, so there is nothing to explain a colour for.
  await expect(about(page).getByText('Every stitch is within')).toBeVisible();
  await expect(colours).toHaveCount(0);
  const said = await about(page).getByText('The furthest is').textContent();
  const [amount] = /[\d.]+ mm (inside|outside)/.exec(said?.split('furthest is')[1] ?? '') ?? [];
  await about(page).getByRole('button', { name: 'Show it' }).click();
  await expect(about(page).locator('.facts').last()).toContainText(amount ?? '?');
});

test('a cut goes through the chosen stitch and tells its size', async ({ page }) => {
  await lookAt(page, 'Round hat');
  await type(page, 'Stitch', '2800');
  await page.getByRole('button', { name: 'Cut open' }).click();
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
  await page.getByRole('button', { name: 'Cut open' }).click();
  await expect(flag).toBeHidden();
  await expect(objectOf(page).getByText('is in the part that is cut away')).toBeVisible();
  await page.getByRole('region', { name: 'Cut' }).getByRole('slider').press('End');
  await expect(flag).toBeVisible();
  await expect(objectOf(page).getByText('is in the part that is cut away')).toHaveCount(0);
});

test('the object of an earlier shape is marked as such', async ({ page }) => {
  await lookAt(page, 'Mushroom hat');
  await type(page, 'Stitch', '500');
  await goTo(page, 'Shape');
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await goTo(page, 'Stitches');
  await expect(objectOf(page).getByText('from before the change')).toBeVisible();
  await picture(page).click();
  await expect(chosenLine(page)).toHaveCount(0);
  await expect(about(page).getByRole('heading', { name: 'All stitches' })).toBeVisible();
  // Nothing can be chosen, and what was is there again with a pattern for the shape.
  await picture(page).press('ArrowRight');
  await picture(page).press('Escape');
  await page.getByRole('button', { name: 'Spiral' }).press('ArrowRight');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(about(page).getByRole('heading', { name: 'Stitch 500' })).toBeVisible();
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
  await type(page, 'Stitch', '100');
  await expect(chosenLine(page)).toBeInViewport();
  await page.getByRole('button', { name: 'Cut open' }).click();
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
  const cut = page.getByRole('button', { name: 'Cut open' });
  await cut.click();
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
