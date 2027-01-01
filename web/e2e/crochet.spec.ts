import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import {
  choosePart,
  controls,
  details,
  done,
  field,
  goOnAt,
  goTo,
  openDetails,
  openFile,
  openRest,
  openSettings,
  openShare,
  placeBy,
  settled,
  splitByRound,
  startCrocheting,
  startWith,
  startWithWalledHat,
  stopped,
  test,
  toDo,
  type,
} from './helpers.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const part = (page: Page, name: string) =>
  page.locator('.parts').getByRole('button', { name: new RegExp(`^${name}`) });

async function exported(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    openShare(page).then((share) => share.getByRole('button', { name: 'Save a copy' }).click()),
  ]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

test('a pattern is followed step by step, taken back, and found again', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await expect(page.locator('.step')).toContainText('7 HDC into a magic ring');
  await done(page).click();
  await expect(page.locator('.step')).toContainText('8 INC');
  await expect(page.locator('.then')).toContainText('Then');
  const second = await toDo(page);
  await done(page).click();
  expect(await toDo(page)).not.toBe(second);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(second);
  for (let i = 0; i < 8; i++) await done(page).click();
  const later = await toDo(page);
  await page.reload();
  await expect(done(page)).toBeVisible();
  expect(await toDo(page)).toBe(later);
  await expect(page.locator('.instruction.made').first()).toBeVisible();

  // Undoing is about the design, which is not in view.
  await expect(button(page, 'Undo')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  expect(await toDo(page)).toBe(later);
});

test('what cannot be crocheted yet says why, and leads to where it is set right', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await type(page, 'Along the fabric', '1');
  await settled(page);
  await choosePart(page, 'Crown');
  await goTo(page, 'Crochet');
  const panel = page.getByRole('region', { name: 'Start crocheting' });
  await expect(panel.getByRole('heading')).toHaveText('Not ready yet');
  await expect(panel).toContainText('Not enough fabric Brim');
  await expect(button(page, 'Start crocheting')).toHaveCount(0);
  await button(page, 'Go to Brim').click();
  await expect(field(page, 'Along the fabric')).toHaveValue('1');
  await page.getByRole('button', { name: /^Set 2/ }).click();
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(panel.getByRole('heading')).toHaveCount(0);
  await expect(button(page, 'Start crocheting')).toBeEnabled();
});

test('every tap counts, even if the page is closed right after it', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  const reloaded = page.waitForEvent('load');
  await done(page).evaluate(async (one: HTMLElement) => {
    for (let i = 0; i < 9; i++) {
      one.click();
      await new Promise((resolve) => setTimeout(resolve));
    }
    location.reload();
  });
  await reloaded;
  await expect(button(page, 'Back')).toBeEnabled();
  for (let i = 0; i < 9; i++) await button(page, 'Back').click();
  await expect(button(page, 'Back')).toBeDisabled();
});

const settledWork = (page: Page) =>
  expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeAttached();

test('a file brings back the pattern as it was accepted, whatever it says', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await done(page).click();
  await done(page).click();
  const file = await exported(page);
  // The app would not make this pattern.
  const { steps } = file.work.plans[0].record;
  const second = steps.findIndex(({ code }: { code: string }) => code === 'PLAIN');
  steps.splice(second, 0, { code: 'PLAIN', times: 2 }, { code: 'DEC', times: 3 });
  await openFile(page, file);
  await expect(done(page)).toBeVisible();
  await expect(page.locator('.step')).toContainText('3 DEC');
  await expect(page.locator('.lines')).toContainText('3\u00a0DEC');
  expect(await exported(page)).toEqual(file);
  await settledWork(page);
  await page.reload();
  await expect(done(page)).toBeVisible();
  expect(await exported(page)).toEqual(file);
});

test('the place is set by hand for a piece that is begun already', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await expect(page.getByText('To go on from another stitch')).toBeVisible();
  await done(page).click();
  const own = await toDo(page);
  const lines = page.locator('.lines').getByRole('option');
  await lines.nth(12).click();
  await expect(button(page, 'Back to my stitch')).toBeVisible();
  await button(page, 'Back to my stitch').click();
  expect(await toDo(page)).toBe(own);
  await lines.nth(12).click();
  await button(page, 'I am here').click();
  await expect(lines.nth(12)).toHaveClass(/now/);
  await expect(lines.nth(11)).toHaveClass(/made/);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('another place is looked at from the front, and nothing is marked as made there', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const own = await toDo(page);
  const object = page.getByRole('region', { name: 'Object', exact: true });
  const flag = page.locator('.stitch-flag');
  // The bottom before it is flat, where every place lies in front.
  const lines = page.locator('.lines [role="group"]').nth(1).getByRole('option');
  for (const line of [5, 12, 13, 14]) {
    await lines.nth(line).click();
    await expect(button(page, 'Back to my stitch')).toBeVisible();
    await expect
      .poll(async () => {
        const [mat, mark] = [await object.boundingBox(), await flag.boundingBox()];
        if (mat === null || mark === null) return 1;
        return Math.abs(mark.x + mark.width / 2 - mat.x - mat.width / 2) / (mat.width / 2);
      }, `line ${line}`)
      .toBeLessThan(0.4);
    await expect(done(page)).toHaveCount(0);
    await expect(button(page, 'Back')).toHaveCount(0);
  }
  await button(page, 'Back to my stitch').click();
  expect(await toDo(page)).toBe(own);
  await done(page).click();
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('the step that is worked on is not elsewhere', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const own = await toDo(page);
  const line = page.locator('.lines .now');
  await line.click();
  expect(await toDo(page)).toBe(own);
  await expect(button(page, 'Back to my stitch')).toHaveCount(0);
  await page.locator('.lines .now + [role="option"]').click();
  await expect(button(page, 'Back to my stitch')).toBeVisible();
  await expect(done(page)).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(button(page, 'Back to my stitch')).toHaveCount(0);
  await expect(button(page, 'I am here')).toBeVisible();
  await done(page).click();
  expect(await toDo(page)).not.toBe(own);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('the place can be set by hand within the step that is worked on', async ({ page }) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  await done(page).click();
  const own = await toDo(page);
  const next = page.locator('.lines .now + [role="option"]');
  const here = button(page, 'I am here');
  await next.click();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowLeft');
  // Going on is still about the step, which is in view.
  await expect(done(page)).toBeVisible();
  for (const [width, height] of [
    [375, 553],
    [600, 440],
    [740, 360],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await openDetails(page);
    await here.click({ trial: true });
  }
  await here.click();
  await expect(page.locator('.step')).toContainText('left of 39');
  await expect(here).toHaveCount(0);
  await expect(details(page)).toHaveCount(0);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);

  await next.click();
  await page.keyboard.press('ArrowLeft');
  await done(page).click();
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('what was marked last stays in view, and nothing that is pressed moves for what comes', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  const last = page.locator('.last');
  const boxes = () =>
    Promise.all([done(page), button(page, 'Back')].map((one) => one.boundingBox()));
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await boxes();
    for (let i = 0; i < 7; i++) {
      const now = (await page.locator('.step strong').allTextContents()).at(-1)!;
      await done(page).click();
      await expect(last).toContainText('Marked last: ');
      await expect(last).toContainText(now);
      expect(await boxes(), `step ${i} at ${width}`).toEqual(before);
    }
    while (!(await stopped(page).isVisible())) await done(page).click();
    await stopped(page).click();
    await type(page, /^Made of these/, '3');
    expect(await boxes()).toEqual(before);
  }
});

test('a new plan is decided on in the place of the step, and no key marks one meanwhile', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  const own = await toDo(page);
  await goTo(page, 'Design');
  await part(page, 'Neck').click();
  await type(page, 'Around', '20');
  await settled(page);
  const hold = async (name: string) => {
    await button(page, name).focus();
    for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  };
  const decision = page.getByRole('region', { name: 'New plan', exact: true });
  await hold('Look at it');
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [740, 360],
    [375, 553],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(decision.getByText('stitches stay')).toBeVisible();
    for (const name of ['Use the new plan', 'Keep the old plan', 'Decide later']) {
      await expect(decision.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    for (const gone of [done(page), button(page, 'Back'), stopped(page)]) {
      await expect(gone).toHaveCount(0);
    }
    for (const key of ['Enter', 'Space']) await page.keyboard.press(key);
    await expect(decision).toBeFocused();
    await hold('Decide later');
    await expect(done(page)).toBeFocused();
    expect(await toDo(page)).toBe(own);
    await hold('Look at it');
  }
  await hold('Use the new plan');
  await expect(done(page)).toBeFocused();
  expect(await toDo(page)).toBe(own);
});

test('the chosen line looks chosen under the pointer too, and a part is marked only among several', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  const lines = page.locator('.lines').getByRole('option');
  const colour = (line: Locator) => line.evaluate((e) => getComputedStyle(e).backgroundColor);
  const marked = (line: Locator) =>
    line
      .locator('.phrase')
      .evaluateAll(
        (all) =>
          all.filter((e) => getComputedStyle(e).textDecorationLine.includes('underline')).length,
      );
  const one = lines.filter({ hasText: /^9\sINC/ });
  const several = lines.filter({ hasText: /^\[2\sHDC,\sINC,/ });
  for (const [line, parts] of [
    [one, 0],
    [several, 1],
  ] as const) {
    await line.click();
    await expect(line).toHaveAttribute('aria-selected', 'true');
    const pointed = await colour(line);
    await page.mouse.move(700, 400);
    expect(await colour(line)).toBe(pointed);
    expect(pointed).not.toBe(await colour(lines.first()));
    expect(await marked(line)).toBe(parts);
  }
});

test('the counts stand in a column beside the first row, and no instruction is broken', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await placeBy(page, 'Even rounds');
  await settled(page);
  await goTo(page, 'Crochet');
  await splitByRound(page);
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [375, 553],
  ]) {
    await page.setViewportSize({ width, height });
    const wrong = await page.locator('.lines').evaluate((list) => {
      const edges = new Set<number>();
      const found: string[] = [];
      for (const line of list.querySelectorAll('.instruction')) {
        const count = line.querySelector('.around')?.getBoundingClientRect();
        const words = line.querySelector('.text')!;
        const first = words.getClientRects()[0];
        if (count) edges.add(Math.round(count.right));
        const isBeside = !count || (count.top < first.top + 12 && count.left >= first.right);
        const isWhole = [...words.querySelectorAll('.phrase')].every(
          (phrase) =>
            new Set([...phrase.getClientRects()].map(({ top }) => Math.round(top))).size === 1,
        );
        if (!isBeside || !isWhole) found.push(line.textContent ?? '');
      }
      return { found, edges: edges.size };
    });
    expect(wrong, `${width}`).toEqual({ found: [], edges: 1 });
  }
});

test('a made line that wraps goes on below its text and not below its tick', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await page
    .locator('.lines')
    .getByRole('option', { name: /^5\sHDC,\sINC/ })
    .first()
    .click();
  await button(page, 'I am here').click();
  const made = page.locator('.instruction.made').filter({ hasText: /2\sHDC,\sINC,\s5\sHDC/ });
  await expect(made.locator('.tick')).toBeVisible();
  const rows = await made.locator('.phrase').evaluateAll((all) => {
    const firsts = new Map<number, number>();
    for (const one of all) {
      const { top, left } = one.getBoundingClientRect();
      if (!firsts.has(top)) firsts.set(top, left);
    }
    return [...firsts.values()];
  });
  expect(rows).toHaveLength(2);
  // The first one has a bracket before it.
  expect(rows[1]).toBeGreaterThan(rows[0] - 8);
});

test('what is chosen is said below what is to be done, which stays where it is', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const lines = page.locator('.lines').getByRole('option');
  const start = button(page, 'Start crocheting');
  const before = (await start.boundingBox())!;
  await lines.nth(6).click();
  await expect(details(page).getByText('Worked into')).toBeVisible();
  expect(await start.boundingBox()).toEqual(before);
  expect((await details(page).boundingBox())!.y).toBeGreaterThan(before.y + before.height);
  await expect(button(page, 'I am here')).toHaveCount(0);
  await start.click();
  await expect(details(page)).toHaveCount(0);

  const own = (await done(page).boundingBox())!;
  // The last stitch of the step that is next
  await lines.nth(1).click();
  await page.keyboard.press('ArrowLeft');
  await expect(details(page)).toBeVisible();
  await expect(done(page)).toBeVisible();
  expect(await done(page).boundingBox()).toEqual(own);
  expect((await details(page).boundingBox())!.y).toBeGreaterThan(own.y + own.height);

  await lines.nth(6).click();
  const back = button(page, 'Back to my stitch');
  const there = (await back.boundingBox())!;
  expect((await details(page).boundingBox())!.y).toBeGreaterThan(there.y + there.height);
  await details(page).getByRole('button', { name: 'Close' }).click();
  await expect(done(page)).toBeVisible();
  await expect(details(page)).toHaveCount(0);
  // What it was closed with is gone, and so the keys go on from the list.
  await expect(page.getByRole('listbox', { name: 'Instructions' })).toBeFocused();
});

test('the keys go on from what was pressed, and nothing is marked by holding one', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const start = button(page, 'Start crocheting');
  await expect(start).toBeEnabled();
  await start.focus();
  // A key that is held presses again and again.
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(done(page)).toBeFocused();
  await expect(page.locator('.progress strong')).toHaveText('0');
  await done(page).click({ trial: true });
  await page.keyboard.press('Enter');
  await expect(page.locator('.progress strong')).toHaveText('7');

  await page.locator('.lines').getByRole('option').nth(6).click();
  await button(page, 'Back to my stitch').focus();
  await page.keyboard.press('Space');
  await expect(done(page)).toBeFocused();
  await expect(page.locator('.progress strong')).toHaveText('7');
});

test('at the start of the piece, going back with the same key does nothing', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  const panel = page.getByRole('region', { name: 'Crochet', exact: true });
  const made = page.locator('.progress strong');
  for (let i = 0; i < 2; i++) await done(page).click();
  await button(page, 'Back').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await expect(button(page, 'Back')).toBeDisabled();
  await expect(made).toHaveText('0');
  await expect(panel).toBeFocused();
});

test('at the end of the piece, going on with the same key does nothing', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await goOnAt(page, 'pull closed');
  await expect(page.locator('.step')).toContainText('Pull closed');
  await done(page).click({ trial: true });
  await done(page).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await expect(page.locator('.step')).toContainText('All done');
  await expect(page.getByRole('region', { name: 'Crochet', exact: true })).toBeFocused();
});

test('a change that cannot be crocheted says why, and leads to where it is set right', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  await type(page, 'Around', '75');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await settled(page);
  await expect(page.locator('.plan-notice')).toHaveCount(0);
  const stages = page.getByRole('navigation', { name: 'Stages' });
  await expect(stages).not.toContainText('is ready');
  await goTo(page, 'Crochet');
  await expect(page.locator('.lines .mark')).toHaveCount(0);
  const panel = page.getByRole('region', { name: 'New plan', exact: true });
  await expect(panel.getByRole('heading')).toHaveText('Not ready yet');
  await expect(panel).toContainText('Not enough fabric');
  await expect(button(page, 'Keep the old plan')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Go to Brim')).toBeInViewport({ ratio: 1 });
  await button(page, 'Go to Brim').click();
  await expect(field(page, 'Around')).toHaveValue('75');
});

test('the pattern that is followed keeps the names of its parts, except where one is renamed', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const headings = page.locator('.lines .part-made > span');
  const parts = ['Antenna', 'Shoulder', 'Crown', 'Brim'];
  await expect(headings).toHaveText(parts);
  await goTo(page, 'Design');
  await part(page, 'Brim').click();
  await field(page, 'Name of the part').fill('Border');
  await field(page, 'Name of the part').press('Enter');
  await part(page, 'Crown').click();
  await openRest(page);
  await button(page, 'Remove').click();
  await button(page, 'Add a part at the end').click();
  await settled(page);
  await goTo(page, 'Crochet');
  await button(page, 'Decide later').click();
  await expect(headings).toHaveText(parts);
  await goTo(page, 'Design');
  for (let i = 0; i < 2; i++) await button(page, 'Undo').click();
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(headings).toHaveText([...parts.slice(0, -1), 'Border']);
});

test('a change ahead is planned and taken, and going back passes it', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await page.locator('.lines [role="group"]').nth(1).getByRole('option').nth(3).click();
  await button(page, 'I am here').click();
  const before = await toDo(page);

  await goTo(page, 'Design');
  await part(page, 'Belly').click();
  await expect(field(page, 'Around')).toBeDisabled();
  await expect(page.getByText('Crocheted already')).toBeVisible();
  await choosePart(page, 'Neck');
  await type(page, 'Around', '20');
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(page.getByText('stitches stay')).toBeVisible();
  await button(page, 'Decide later').click();
  expect(await toDo(page)).toBe(before);

  await button(page, 'Look at it').click();
  await button(page, 'Use the new plan').click();
  expect(await toDo(page)).toBe(before);
  await done(page).click();
  for (let i = 0; i < 4; i++) await button(page, 'Back').click();
  await settledWork(page);
  const { work } = await exported(page);
  expect(work.plans).toHaveLength(2);
  expect(work.made).toBeLessThan(work.plans[1].kept);
});

test('a change that is not in the pattern yet is said without moving anything, and by part', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  const notice = page.getByText(/in the pattern.yet$/);
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await goTo(page, 'Design');
    await choosePart(page, 'Neck');
    await settled(page);
    await expect(notice).toHaveCount(0);
    const before = await controls(page);
    await type(page, 'Around', '20');
    await settled(page);
    await expect(notice).toBeInViewport({ ratio: 1 });
    const places = Object.values(await controls(page));
    expect(places).toEqual(expect.arrayContaining(Object.values(before)));

    // The second click meets nothing.
    await button(page, 'Look at it').dblclick();
    const changes = page.getByRole('table', { name: 'What changes' });
    await expect(changes.getByRole('row', { name: /^Neck/ })).toHaveText(/\d+ → to \d+ around$/);
    await expect(changes.getByRole('row', { name: /^Rim/ })).toHaveCount(0);
    await expect(page.locator('.instruction.now .mark')).toHaveText('New plan from here');
    await button(page, 'Decide later').dblclick();
    await expect(page.locator('.instruction .mark')).toHaveCount(0);
    await button(page, 'Look at it').click();
    await button(page, 'Keep the old plan').click();
  }
});

test('the old plan can be kept, which brings its shape back', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  await goTo(page, 'Design');
  await choosePart(page, 'Neck');
  const size = await field(page, 'Around').inputValue();
  await type(page, 'Around', '20');
  await settled(page);
  await goTo(page, 'Crochet');
  await button(page, 'Keep the old plan').click();
  await expect(page.locator('.plan-card')).toHaveCount(0);
  await goTo(page, 'Design');
  await expect(field(page, 'Around')).toHaveValue(size);
});

test('the old plan can still be kept once a changed part is begun by it', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '47\u00a0HDC, INC');
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  const size = await field(page, 'Around').inputValue();
  await type(page, 'Around', '72');
  await settled(page);
  await goTo(page, 'Crochet');
  await button(page, 'Decide later').click();
  const brim = page.locator('.lines [role="group"]').filter({ hasText: 'Brim' });
  await brim.getByRole('option').nth(1).click();
  await button(page, 'I am here').click();
  await button(page, 'Look at it').click();
  await button(page, 'Keep the old plan').click();
  await expect(page.locator('.plan-card')).toHaveCount(0);
  await goTo(page, 'Design');
  await expect(field(page, 'Around')).toHaveValue(size);
});

test('work in which a count was taken by an earlier version goes on by its plan', async ({
  page,
}) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await done(page).click();
  await done(page).click();
  const file = await exported(page);
  const [plan] = file.work.plans;
  const { record } = plan;
  const counted = { ...record, steps: [{ code: 'INC', times: 7 }, { liveStitches: 24 }] };
  counted.steps.push({ code: 'PLAIN', times: 200 } as never);
  file.work = { ...file.work, plans: [plan, { ...plan, record: counted, kept: 8 }], made: 9 };
  await openFile(page, file);
  await expect(done(page)).toBeVisible();
  await expect(page.getByText('24 stitches around now')).toBeVisible();
  await expect(page.locator('.lines')).toContainText('Counted: 24 live stitches');
  await expect(page.locator('.step')).toContainText('1–50 of 200');
  expect(await exported(page)).toEqual(file);

  await button(page, 'Back').click();
  await expect(page.getByText('14 stitches around now')).toBeVisible();
  await expect(page.locator('.lines')).not.toContainText('Counted');
});

test('where one stopped in the middle of a long step is set beside it', async ({ page }) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  await expect(stopped(page)).toHaveCount(0);
  await done(page).click();
  await expect(page.locator('.step')).toContainText('39 HDC');
  const own = await done(page).boundingBox();
  await stopped(page).click();
  await type(page, 'Made of these 40', '3');
  expect(await done(page).boundingBox()).toEqual(own);
  await expect(page.locator('.step')).toContainText('36 HDC');
  await expect(page.locator('.step')).toContainText('left of 39');
  await expect(done(page).getByText('with 39 HDC, INC')).toBeVisible();
  await button(page, 'Made of these 40, more').click();
  await expect(page.locator('.step')).toContainText('35 HDC');
});

test('how long a step is at most is chosen with the rest, on both stages', async ({ page }) => {
  await startWithWalledHat(page);
  const most = async (stitches: string) => {
    const settings = await openSettings(page);
    await settings.getByRole('radio', { name: stitches }).check();
    await page.keyboard.press('Escape');
  };
  await most('20');
  await startCrocheting(page);
  await done(page).click();
  await expect(page.locator('.step')).toContainText('20 HDC');
  await most('10');
  await expect(page.locator('.step')).toContainText('10 HDC');
  await page.reload();
  await expect(page.locator('.step')).toContainText('10 HDC');
});

test('it is seen that a step was taken, also between pieces of a long run', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '161\u00a0HDC');
  for (const piece of ['1–50 of 161', '51–100 of 161', '101–150 of 161', '151–161 of 161']) {
    await expect(page.locator('.step')).toContainText(piece);
    const lit = page.evaluate(
      () =>
        new Promise((resolve) =>
          document.addEventListener(
            'animationstart',
            ({ animationName }) => animationName === 'taken' && resolve(true),
          ),
        ),
    );
    await done(page).click();
    expect(await lit).toBe(true);
  }
});

test('steps end with the rounds if the pattern is split by them', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await splitByRound(page);
  await expect(page.getByText('Round 1 ends: 7 stitches')).toBeVisible();
  await done(page).click();
  await expect(page.getByText('Round 2 ends: 14 stitches')).toBeVisible();
});

test('that the marker moves up is read whole at every size', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await splitByRound(page);
  await goOnAt(page, '100\u00a0HDC');
  await done(page).click();
  const line = page.getByText(/^Round 73 ends/);
  await expect(line).toContainText('100 stitches');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [740, 360],
    [375, 553],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(line).toBeInViewport({ ratio: 1 });
    const left = await line.evaluate((e) => e.clientWidth - e.scrollWidth);
    expect(left, `${width}`).toBeGreaterThanOrEqual(0);
  }
});

test('a piece is worked to its end', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await goOnAt(page, 'pull closed');
  await expect(page.locator('.step')).toContainText('Pull closed');
  await done(page).click();
  await expect(page.locator('.step')).toContainText('All done');
  await expect(done(page)).toBeDisabled();
  await button(page, 'Back').click();
  await expect(page.locator('.step')).toContainText('Pull closed');
});

test.describe('without a network', () => {
  test.use({ serviceWorkers: 'allow' });

  test('the app opens and goes on where the piece is', async ({ page, context }) => {
    await startWith(page, 'Ball');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await startCrocheting(page);
    for (let i = 0; i < 5; i++) await done(page).click();
    const before = await toDo(page);
    await context.setOffline(true);
    await page.reload();
    await expect(done(page)).toBeVisible();
    expect(await toDo(page)).toBe(before);
    await done(page).click();
    await expect(page.locator('.instruction.now')).toBeVisible();
    // What draws in 3D was kept as well.
    const back = button(page, 'Show my stitch');
    await expect(back).toHaveCount(0);
    await page.getByRole('application').press('0');
    await back.click();
    await expect(back).toHaveCount(0);
  });
});
