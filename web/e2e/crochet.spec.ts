import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  done,
  field,
  goOnAt,
  goTo,
  settled,
  startCrocheting,
  startWith,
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
    page.getByRole('button', { name: 'Export' }).click(),
  ]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

async function opened(page: Page, file: unknown) {
  await page.goto('/');
  await page.getByLabel('Project file').setInputFiles({
    name: 'object.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.getByRole('navigation', { name: 'Stages' })).toBeVisible();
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

  // Undoing is about the design, and there is nothing to undo.
  await expect(button(page, 'Undo')).toBeDisabled();
  await page.keyboard.press('Control+z');
  expect(await toDo(page)).toBe(later);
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
  await expect(page.locator('.crochet .before')).toContainText('Made: ');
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
  await opened(page, file);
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
  await expect(page.getByText('Begun already?')).toBeVisible();
  await done(page).click();
  const own = await toDo(page);
  const lines = page.locator('.lines').getByRole('option');
  await lines.nth(12).click();
  await expect(page.getByText('Looking at stitch')).toBeVisible();
  await button(page, 'Back to my stitch').click();
  expect(await toDo(page)).toBe(own);
  await lines.nth(12).click();
  await button(page, 'I am here').click();
  await expect(lines.nth(12)).toHaveClass(/now/);
  await expect(lines.nth(11)).toHaveClass(/made/);
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(own);
});

test('a change ahead is planned, compared and taken, and going back passes it', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await page.locator('.lines [role="group"]').nth(1).getByRole('option').nth(3).click();
  await button(page, 'I am here').click();
  const before = await toDo(page);

  await goTo(page, 'Shape');
  await part(page, 'Belly').click();
  await expect(field(page, 'Around')).toBeDisabled();
  await expect(page.getByText('stays as it is')).toBeVisible();
  await page.getByRole('button', { name: /^Neck, / }).click();
  await type(page, 'Around', '20');
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(page.getByText('stitches stay')).toBeVisible();
  await page.getByRole('radio', { name: 'Plan before' }).check();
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

test('the old plan can be kept, which brings its shape back', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  await goTo(page, 'Shape');
  await page.getByRole('button', { name: /^Neck, / }).click();
  const size = await field(page, 'Around').inputValue();
  await type(page, 'Around', '20');
  await settled(page);
  await goTo(page, 'Crochet');
  await button(page, 'Keep the old plan').click();
  await expect(page.locator('.plan-card')).toHaveCount(0);
  await goTo(page, 'Shape');
  await expect(field(page, 'Around')).toHaveValue(size);
});

test('the old plan can still be kept once a changed part is begun by it', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '54\u00a0HDC, INC');
  await goTo(page, 'Shape');
  await page.getByRole('button', { name: /^Brim, / }).click();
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
  await goTo(page, 'Shape');
  await expect(field(page, 'Around')).toHaveValue(size);
});

test('a count that does not agree leads to a plan for the rest', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  for (let i = 0; i < 9; i++) await done(page).click();
  const before = await toDo(page);
  await button(page, 'Count').click();
  const around = Number(await field(page, 'Stitches around now').inputValue());
  await type(page, 'Stitches around now', String(around + 2));
  await button(page, `Plan with ${around + 2}`).click();
  await expect(page.getByText('around as counted')).toBeVisible();

  // Going on in the meantime keeps the difference.
  await done(page).click();
  await button(page, 'Count').click();
  const counted = Number(await field(page, 'Stitches around now').inputValue());
  await expect(page.getByText(`The plan says ${counted - 2} around.`)).toBeVisible();
  await button(page, 'Back').click();
  await button(page, 'Look at it').click();
  await expect(page.getByText(`${around + 2} around as counted`)).toBeVisible();
  await button(page, 'Use the new plan').click();
  await button(page, 'Count').click();
  await expect(field(page, 'Stitches around now')).toHaveValue(String(around + 2));
  await button(page, 'Count').click();
  await button(page, 'Back').click();
  expect(await toDo(page)).toBe(before);
});

test('a long step can be counted within', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await done(page).click();
  await expect(page.locator('.step')).toContainText('39 HDC');
  await button(page, 'Count').click();
  await type(page, 'Made of these 40', '3');
  await button(page, 'Count').click();
  await expect(page.locator('.step')).toContainText('36 HDC');
  await expect(page.locator('.step')).toContainText('left of 39');
  await button(page, 'Count').click();
  await page.getByRole('radio', { name: '10' }).check();
  await button(page, 'Count').click();
  await expect(page.locator('.step')).toContainText('7 HDC');
  await expect(page.locator('.step')).toContainText('left of 10');
});

test('it is seen that a step was taken, also between pieces of a long run', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '102\u00a0HDC');
  for (const piece of ['1–50 of 102', '51–100 of 102', '101–102 of 102']) {
    await expect(page.locator('.step')).toContainText(piece);
    const lit = page.evaluate(
      () =>
        new Promise((resolve) =>
          document.addEventListener('animationstart', (event) => resolve(event.animationName), {
            once: true,
          }),
        ),
    );
    await done(page).click();
    expect(await lit).toBe('taken');
    await expect(page.locator('.crochet .before')).toContainText(piece);
  }
});

test('steps end with the rounds if the pattern is split by them', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await page.getByRole('checkbox', { name: 'Split by round' }).check();
  await expect(page.getByText('Round 1 ends here, 7 stitches')).toBeVisible();
  await done(page).click();
  await expect(page.getByText('Round 2 ends here, 14 stitches')).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'Show where the hook is' })).toBeVisible();
  });
});
