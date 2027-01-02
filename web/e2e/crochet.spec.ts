import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import {
  beginningSeen,
  choosePart,
  choosePoint,
  details,
  done,
  expectSaved,
  field,
  goOnAt,
  goTo,
  goToLastStep,
  listed,
  madeBy,
  openFile,
  openShare,
  placeBy,
  setStep,
  settled,
  startCrocheting,
  startWith,
  startWithWalledHat,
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
    openShare(page).then((share) => share.getByRole('button', { name: 'Save as file' }).click()),
  ]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

test('a pattern is followed step by step, taken back, and found again', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await expect(page.locator('.step')).toContainText('7 HDC');
  await done(page).click();
  await expect(page.locator('.step')).toContainText('7 INC');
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

test('the first stitches are read whole at every size', async ({ page }) => {
  await startWith(page, 'Cone');
  await choosePoint(page, 1);
  await type(page, 'Around', '100');
  await settled(page);
  await startCrocheting(page);
  const begin = page.locator('.step strong');
  await expect(begin).toHaveText('190 HDC');
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [740, 360],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(begin, `${width}`).toBeInViewport({ ratio: 1 });
    const [text, step] = [
      (await begin.boundingBox())!,
      (await page.locator('.step').boundingBox())!,
    ];
    expect(text.height, `${width}`).toBeLessThanOrEqual(step.height + 1);
  }
});

test('what cannot be crocheted yet says why, and leads to where it is set right', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await type(page, 'Length', '1');
  await settled(page);
  await choosePart(page, 'Crown');
  await goTo(page, 'Crochet');
  const panel = page.getByRole('region', { name: 'Start crocheting' });
  await expect(panel.getByRole('heading')).toHaveText('Not ready yet');
  await expect(panel).toContainText('Not enough fabric Brim');
  await expect(button(page, 'Start crocheting')).toHaveCount(0);
  await button(page, 'Go to Brim').click();
  await expect(field(page, 'Length')).toHaveValue('1');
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
      await new Promise((resolve) => setTimeout(resolve));
      one.click();
    }
    // Only once this call has returned, as it would be cut off by it.
    setTimeout(() => location.reload());
  });
  await reloaded;
  await expect(button(page, 'Back')).toBeEnabled();
  for (let i = 0; i < 9; i++) await button(page, 'Back').click();
  await expect(page.locator('.progress strong')).toHaveText('0');
});

test('a file brings back the pattern as it was accepted, whatever it says', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  for (let i = 0; i < 3; i++) await done(page).click();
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
  await expectSaved(page);
  await page.reload();
  await expect(done(page)).toBeVisible();
  expect(await exported(page)).toEqual(file);
});

test('the place is set by hand for a piece that is begun already', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await done(page).click();
  const own = await toDo(page);
  const lines = page.locator('.lines').getByRole('option');
  await lines.nth(12).click();
  await expect(button(page, 'Back to my step')).toBeVisible();
  await button(page, 'Back to my step').click();
  expect(await toDo(page)).toBe(own);
  await lines.nth(12).click();
  await button(page, 'I am here').click();
  await expect(lines.nth(12)).toHaveClass(/now/);
  await expect(lines.nth(11)).toHaveClass(/made/);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('another step is looked at from where it begins, and nothing is marked as made there', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const own = await toDo(page);
  // The bottom before it is flat, where every place lies in front.
  const lines = page.locator('.lines [role="group"]').nth(1).getByRole('option');
  for (const line of [5, 12, 13, 14]) {
    await lines.nth(line).click();
    await expect(button(page, 'Back to my step')).toBeVisible();
    await expect
      .poll(async () => Math.abs((await beginningSeen(page)) ?? 1), `line ${line}`)
      .toBeLessThan(0.4);
    await expect(done(page)).toHaveCount(0);
    await expect(button(page, 'Back')).toHaveCount(0);
  }
  await button(page, 'Back to my step').click();
  expect(await toDo(page)).toBe(own);
  await done(page).click();
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('the step that is worked on is not elsewhere', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const own = await toDo(page);
  const line = page.locator('.lines .now');
  await line.click();
  expect(await toDo(page)).toBe(own);
  await expect(button(page, 'Back to my step')).toHaveCount(0);
  await page.locator('.lines .now + [role="option"]').click();
  await expect(button(page, 'Back to my step')).toBeVisible();
  await expect(done(page)).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(button(page, 'Back to my step')).toHaveCount(0);
  await done(page).click();
  expect(await toDo(page)).not.toBe(own);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('nothing that is pressed moves for what comes', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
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
      await done(page).click();
      expect(await boxes(), `step ${i} at ${width}`).toEqual(before);
    }
  }
});

test('the chosen line looks chosen under the pointer too, and a part is marked only among several', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await setStep(page, '10 st');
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

test('no count in the list is parted from what it counts', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await placeBy(page, 'Even rounds');
  await settled(page);
  await goTo(page, 'Crochet');
  await setStep(page, 'One round');
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [375, 553],
  ]) {
    await page.setViewportSize({ width, height });
    const wrong = await page.locator('.lines').evaluate((list) => {
      const found: string[] = [];
      for (const line of list.querySelectorAll('.instruction')) {
        const words = line.querySelector('.text')!;
        const isWhole = [...words.querySelectorAll('.phrase')].every(
          (phrase) =>
            new Set([...phrase.getClientRects()].map(({ top }) => Math.round(top))).size === 1,
        );
        if (!isWhole) found.push(line.textContent ?? '');
      }
      return found;
    });
    expect(wrong, `${width}`).toEqual([]);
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

test('nothing that is pressed moves for what is said about a step', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Crochet');
  const lines = page.locator('.lines').getByRole('option');
  const start = button(page, 'Start crocheting');
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await start.boundingBox();
    await lines.nth(3).click();
    await expect(details(page)).toContainText('of fabric');
    expect(await start.boundingBox()).toEqual(before);
    await expect(button(page, 'I am here')).toHaveCount(0);
    await details(page).getByRole('button', { name: 'Close' }).click();
    await expect(details(page)).toHaveCount(0);
  }

  await start.click();
  await setStep(page, 'One round');
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    if (await button(page, 'Pattern').isVisible()) await button(page, 'Pattern').click();
    const back = button(page, 'Back to my step');
    const places = new Set<string>();
    for (const line of [3, 8, 14]) {
      await lines.nth(line).click();
      places.add(JSON.stringify(await back.boundingBox()));
    }
    expect(places.size, `${width}`).toBe(1);
  }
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
  await button(page, 'Back to my step').focus();
  await page.keyboard.press('Space');
  await expect(done(page)).toBeFocused();
  await expect(page.locator('.progress strong')).toHaveText('7');
});

test('going back at the start leads to before it, where the same key does nothing', async ({
  page,
}) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  for (let i = 0; i < 2; i++) await done(page).click();
  await button(page, 'Back').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Start crocheting' })).toBeFocused();
  await expect(button(page, 'Start crocheting')).toBeEnabled();
});

test('at the end of the piece, going on with the same key does nothing', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await goToLastStep(page);
  await done(page).click({ trial: true });
  await done(page).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await expect(page.locator('.step')).toContainText('All done');
  await expect(page.getByRole('region', { name: 'Crochet', exact: true })).toBeFocused();
});

test('a part that is renamed is so in the pattern, which stays as it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const before = await listed(page);
  await goTo(page, 'Design');
  await part(page, 'Brim').click();
  await field(page, 'Name of the part').fill('Border');
  await field(page, 'Name of the part').press('Enter');
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(page.locator('.lines .part-made > span')).toHaveText([
    ...['Antenna', 'Shoulder', 'Crown', 'Border'],
  ]);
  expect(await listed(page)).toEqual(before);
});

test('what is begun cannot be changed, and going back passes a change of the rest', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await page.locator('.lines [role="group"]').nth(1).getByRole('option').nth(3).click();
  await button(page, 'I am here').click();
  const before = await toDo(page);

  await goTo(page, 'Design');
  await part(page, 'Belly').click();
  await expect(field(page, 'Around its end')).toBeDisabled();
  await expect(page.getByText('Crocheted already')).toBeVisible();
  await choosePart(page, 'Neck');
  await type(page, 'Around its end', '20');
  await settled(page);
  await goTo(page, 'Crochet');
  expect(await toDo(page)).toBe(before);
  await done(page).click();
  for (let i = 0; i < 2; i++) await button(page, 'Back').click();
  await expect(page.locator('.progress strong')).toHaveText('0');
  await expectSaved(page);
  const { work } = await exported(page);
  expect(work.plans).toHaveLength(2);
  expect(work.places).toEqual([0]);
});

test('how long a step is at most is chosen with the rest, on both stages', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await setStep(page, '20 st');
  await startCrocheting(page);
  await goOnAt(page, '161\u00a0HDC');
  await expect(page.locator('.step')).toContainText('20 HDC');
  await setStep(page, '10 st');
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

test('a round is a step if that is asked for, and the pattern is split by them', async ({
  page,
}) => {
  await startWith(page, 'Round hat');
  await startCrocheting(page);
  await setStep(page, 'One round');
  const round = page.locator('.crochet h2');
  await expect(round).toHaveText('Round 1');
  await done(page).click();
  await expect(round).toHaveText('Round 2');
  await expect(page.locator('.lines .now .round')).toContainText('Round 2');
  // Rounds that are worked alike are one line, and a step each.
  const alike = page.locator('.lines').getByRole('option', { name: /^Rounds (\d+)–/ });
  await alike.first().click();
  const [, first] = /Rounds (\d+)–/.exec((await alike.first().textContent())!)!;
  await button(page, 'I am here').click();
  await expect(round).toHaveText(`Round ${first}`);
  await done(page).click();
  await expect(round).toHaveText(`Round ${Number(first) + 1}`);
  await expect(alike.first()).toHaveClass(/now/);
});

test('the longest round is read whole at every size, and nothing moves for it', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await setStep(page, 'One round');
  const lines = page.locator('.lines').getByRole('option');
  const lengths = (await listed(page)).map((text) => text.length);
  const longest = lengths.indexOf(Math.max(...lengths));
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [740, 360],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    const before = await done(page).boundingBox();
    if (await button(page, 'Pattern').isVisible()) await button(page, 'Pattern').click();
    await lines.nth(longest).click();
    await button(page, 'I am here').click();
    expect(await done(page).boundingBox(), `${width}`).toEqual(before);
    await expect
      .poll(
        () =>
          page.locator('.step').evaluate((step) => {
            const text = step.querySelector('.long')!;
            const isWhole =
              step.scrollHeight <= step.clientHeight && step.scrollWidth <= step.clientWidth;
            return isWhole ? Number.parseFloat(getComputedStyle(text).fontSize) : 0;
          }),
        `${width}`,
      )
      .toBeGreaterThanOrEqual(18);
    await button(page, 'Back').click();
  }
});

test('a piece is worked to its end', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await goToLastStep(page);
  const last = await toDo(page);
  await done(page).click();
  await expect(page.locator('.step')).toContainText('All done');
  await expect(done(page)).toBeDisabled();
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(last);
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
    const back = button(page, 'Show my step');
    await expect(back).toHaveCount(0);
    await page.getByRole('application').press('0');
    await back.click();
    await expect(back).toHaveCount(0);
  });
});

test('a line that is ticked keeps its place and its size', async ({ page }) => {
  await startWith(page, 'Round hat');
  await setStep(page, 'One round');
  await startCrocheting(page);
  for (const width of [1440, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = () =>
      page.getByRole('option').evaluateAll((lines) => {
        const [first] = lines;
        return lines.slice(0, 12).map((line) => {
          const text = line.querySelector('.text')!.getBoundingClientRect();
          const top = line.getBoundingClientRect().top - first.getBoundingClientRect().top;
          return [top, line.clientHeight, text.left, text.width].map(Math.round);
        });
      });
    const before = await boxes();
    for (let i = 0; i < 4; i++) await done(page).click();
    await expect(page.locator('.instruction.made')).toHaveCount(width === 1440 ? 4 : 8);
    expect(await boxes()).toEqual(before);
  }
});

test('the progress grows by the stitches of each step', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  const made = async () => Number(await page.locator('.progress strong').innerText());
  for (const size of ['10 st', '50 st', 'One round'] as const) {
    await setStep(page, size);
    for (let i = 0; i < 4; i++) {
      const after = (await made()) + madeBy(await page.locator('.step').innerText());
      await done(page).click();
      expect(await made()).toBe(after);
    }
  }
});
