import { expect, type Page } from '@playwright/test';
import {
  choosePart,
  choosePoint,
  done,
  draw,
  expectSaved,
  field,
  goOnAt,
  goTo,
  goToLastStep,
  listed,
  setStep,
  settled,
  startCrocheting,
  startWith,
  startWithWalledHat,
  test,
  toDo,
  toWhole,
  type,
} from './helpers.ts';

/** Changes of the design while the piece is crocheted. */

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The step that is shown, without what follows it. */
const shown = (page: Page) => page.locator('.crochet [aria-live]').innerText();
const made = (page: Page) => page.locator('.progress strong').innerText();
const stays = async (page: Page) => {
  const text = await page.locator('.stitch-count').innerText();
  const [stay, toCome] = text.replaceAll(',', '').match(/\d+/g)!.map(Number);
  return { stay, toCome };
};
const resize = async (page: Page, part: string, around: string) => {
  await goTo(page, 'Design');
  await choosePart(page, part);
  await type(page, 'Around its end', around);
  await settled(page);
};

test('a change is undone also after a reload, and done again', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  await goTo(page, 'Design');
  const before = await page.locator('.stitch-count').innerText();
  await resize(page, 'Rim', '30');
  const changed = await page.locator('.stitch-count').innerText();
  expect(changed).not.toBe(before);
  await goTo(page, 'Crochet');
  await done(page).click();
  await expectSaved(page);

  await page.reload();
  await goTo(page, 'Design');
  await button(page, 'Undo').click();
  await settled(page);
  // The step that was done since stays as well.
  const total = (text: string) =>
    text
      .replaceAll(',', '')
      .match(/\d+/g)!
      .map(Number)
      .reduce((sum, one) => sum + one);
  expect(total(await page.locator('.stitch-count').innerText())).toBe(total(before));
  await expect(button(page, 'Undo')).toBeDisabled();
  await expectSaved(page);

  await page.reload();
  await goTo(page, 'Design');
  await button(page, 'Redo').click();
  await settled(page);
  expect(total(await page.locator('.stitch-count').innerText())).toBe(total(changed));
});

test('a part that was added can be crocheted to its end, and its object stays', async ({
  page,
}) => {
  await startWith(page, 'Round hat');
  await button(page, 'Add a part').click();
  await settled(page);
  await startCrocheting(page);
  await page.getByRole('option').last().click();
  await button(page, 'I am here').click();
  await goTo(page, 'Design');
  await expect(page.getByText('cannot be shown')).toHaveCount(0);
  await expect(page.locator('.parts .row')).toHaveCount(4);
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('a part can be added when the end is near, and taken away again', async ({ page }) => {
  await startWith(page, 'Round hat');
  await startCrocheting(page);
  await goToLastStep(page);
  for (let i = 0; i < 2; i++) await button(page, 'Back').click();
  await goTo(page, 'Design');
  await button(page, 'Add a part').click();
  await settled(page);
  await choosePart(page, 'Part 3');
  await expect(page.getByText('Crocheted already')).toHaveCount(0);
  await type(page, 'Around its end', '70');
  await settled(page);
  await expect(page.locator('.parts')).toContainText('Part 3');
  await button(page, 'Undo').click();
  await button(page, 'Undo').click();
  await settled(page);
  await expect(page.locator('.parts')).not.toContainText('Part 3');
});

test('who crochets on where the drawing lacks the part gets it back', async ({ page }) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  await goTo(page, 'Design');
  await choosePart(page, 'Brim');
  await type(page, 'Around its end', '75');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  await toWhole(page);
  await type(page, 'Name of the object', 'For the garden');
  await page.getByRole('button', { name: /^Yarn and stitch/ }).click();
  await type(page, 'Yarn', 'Green wool');
  await choosePart(page, 'Edge');
  await button(page, 'Remove').click();
  await goTo(page, 'Crochet');
  await page.getByRole('option').last().click();
  await button(page, 'I am here').click();
  const reached = await made(page);
  await expectSaved(page);
  await page.reload();
  await expect(page.locator('.progress strong')).toHaveText(reached);
  await goTo(page, 'Design');
  await expect(page.locator('.parts')).toContainText('Edge');
  // What does not shape it is not taken back.
  await expect(field(page, 'Name of the object')).toHaveValue('For the garden');
  await toWhole(page);
  await page.getByRole('button', { name: /^Yarn and stitch/ }).click();
  await expect(field(page, 'Yarn')).toHaveValue('Green wool');
});

test('a change applies at once to what is to come, and the step that is shown stays', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 6; i++) await done(page).click();
  const own = await shown(page);
  const reached = Number(await made(page));
  const before = await listed(page);

  await resize(page, 'Rim', '30');
  const { stay, toCome } = await stays(page);
  expect(stay).toBeGreaterThan(reached);
  await goTo(page, 'Crochet');
  expect(await shown(page)).toBe(own);
  await expect(done(page)).toBeEnabled();
  const after = await listed(page);
  expect(after).not.toEqual(before);
  // The step that is shown is made by the old plan, and the count goes on from its end.
  await done(page).click();
  await expect(page.locator('.progress strong')).toHaveText(`${stay}`);
  await expect(page.locator('.progress')).toContainText((stay + toCome).toLocaleString('en'));

  await expectSaved(page);
  await page.reload();
  await expect(done(page)).toBeVisible();
  await expect.poll(() => listed(page)).toEqual(after);
  await expect(page.locator('.progress strong')).toHaveText(`${stay}`);
});

test('undo takes a change back, also once more is made', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  const before = await listed(page);
  await resize(page, 'Rim', '30');
  await button(page, 'Undo').click();
  await settled(page);
  await goTo(page, 'Crochet');
  expect(await listed(page)).toEqual(before);

  await goTo(page, 'Design');
  await button(page, 'Redo').click();
  await settled(page);
  await goTo(page, 'Crochet');
  for (let i = 0; i < 3; i++) await done(page).click();
  const own = [await shown(page), await made(page)];
  await goTo(page, 'Design');
  const wide = (await stays(page)).toCome;
  await button(page, 'Undo').click();
  await settled(page);
  expect((await stays(page)).toCome).toBeLessThan(wide);
  await goTo(page, 'Crochet');
  expect([await shown(page), await made(page)]).toEqual(own);
});

test('while a shape cannot be crocheted one goes on by the pattern before, which also a reload keeps', async ({
  page,
}) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  await resize(page, 'Brim', '68');
  await goTo(page, 'Crochet');
  const [own, pattern] = [await toDo(page), await listed(page)];
  await resize(page, 'Brim', '75');
  await goTo(page, 'Crochet');
  const why = page.getByRole('status').filter({ hasText: 'cannot be crocheted' });
  await expect(why).toBeVisible();
  expect(await toDo(page)).toBe(own);
  expect(await listed(page)).toEqual(pattern);
  await page.reload();
  await expect(why).toBeVisible();
  expect(await toDo(page)).toBe(own);
  await expect.poll(() => listed(page)).toEqual(pattern);
  await done(page).click();
  const next = await toDo(page);
  expect(next).not.toBe(own);

  await button(page, 'Go to Brim').click();
  await expect(field(page, 'Around its end')).toHaveValue('75');
  await type(page, 'Around its end', '70');
  await settled(page);
  await goTo(page, 'Crochet');
  await expect(why).toHaveCount(0);
  await expect(done(page)).toBeEnabled();
  expect((await toDo(page)).split(' Then')[0]).toBe(next.split(' Then')[0]);
  expect(await listed(page)).not.toEqual(pattern);
});

test('a part that is begun by the pattern before is as it is crocheted, whatever was drawn', async ({
  page,
}) => {
  await startWithWalledHat(page);
  const size = async () => {
    await goTo(page, 'Design');
    await choosePart(page, 'Brim');
    return field(page, 'Around its end').inputValue();
  };
  const drawn = await size();
  await startCrocheting(page);
  await done(page).click();
  await resize(page, 'Brim', '75');
  await goTo(page, 'Crochet');
  const brim = page.locator('.lines [role="group"]').filter({ hasText: 'Brim' });
  await brim.getByRole('option').nth(1).click();
  await button(page, 'I am here').click();
  await expect(page.getByText('cannot be crocheted')).toHaveCount(0);
  expect(await size()).toBe(drawn);
  await expect(field(page, 'Around its end')).toBeDisabled();
});

test('what is shown counts as made for what can still be changed, and nothing does before the start', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await goTo(page, 'Design');
  await choosePart(page, 'Bottom');
  await expect(page.getByText('Crocheted already')).toBeVisible();
  expect((await stays(page)).stay).toBe(7);
  await goTo(page, 'Crochet');
  await button(page, 'Back').click();
  await expect(page.getByRole('region', { name: 'Start crocheting' })).toBeFocused();
  await goTo(page, 'Design');
  await choosePart(page, 'Bottom');
  await expect(page.getByText('Crocheted already')).toHaveCount(0);
  await expect(page.locator('.stitch-count')).not.toContainText('stay');
});

test('in the last step nothing is left to change', async ({ page }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  await goToLastStep(page);
  const own = await toDo(page);
  await goTo(page, 'Design');
  await toWhole(page);
  for (const way of ['Where needed', 'Even rounds']) {
    await expect(page.getByRole('radio', { name: way })).toBeDisabled();
  }
  await expect(button(page, 'Add a part')).toBeDisabled();
  expect((await stays(page)).toCome).toBe(0);
  await goTo(page, 'Crochet');
  expect(await toDo(page)).toBe(own);
});

test('steps of another size begin where the work is, and going back is the way that was come', async ({
  page,
}) => {
  await startWith(page, 'Mushroom hat');
  await startCrocheting(page);
  await goOnAt(page, '161\u00a0HDC');
  await done(page).click();
  const there = Number((await made(page)).replace(',', ''));
  await expect(page.locator('.step')).toContainText('51–100 of 161');
  await setStep(page, '20 st');
  await expect(page.locator('.step')).toContainText('51–70 of 161');
  await expect(page.locator('.progress strong')).toHaveText(there.toLocaleString('en'));
  await done(page).click();
  await setStep(page, 'One round');
  await expect(page.locator('.crochet h2')).toContainText(/Part of round \d+/);
  await expect(page.locator('.progress strong')).toHaveText((there + 20).toLocaleString('en'));
  await done(page).click();
  await expect(page.locator('.crochet h2')).toContainText(/^Round \d+/);
  for (const before of [there + 20, there, there - 50]) {
    await button(page, 'Back').click();
    await expect(page.locator('.progress strong')).toHaveText(before.toLocaleString('en'));
  }
});

test('with a round as a step, a change leaves that round as it is', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await setStep(page, 'One round');
  await startCrocheting(page);
  await page.locator('.lines [role="group"]').nth(2).getByRole('option').nth(3).click();
  await button(page, 'I am here').click();
  const own = await shown(page);
  expect(own).toMatch(/^Round \d+/);
  await resize(page, 'Brim', '90');
  await goTo(page, 'Crochet');
  expect(await shown(page)).toBe(own);
  await done(page).click();
  await expect(page.locator('.crochet h2')).toContainText(/^Round \d+/);
});

test('nothing that is begun can be removed', async ({ page }) => {
  await startWithWalledHat(page);
  await startCrocheting(page);
  for (let i = 0; i < 4; i++) await done(page).click();
  await goTo(page, 'Design');
  const parts = page.locator('.parts li');
  const count = await parts.count();
  const remove = button(page, 'Remove');
  await choosePart(page, 'Antenna');
  await page.keyboard.press('Delete');
  await expect(remove).toBeDisabled();
  await draw(page);
  for (const point of [1, 2]) {
    await choosePoint(page, point);
    await page.keyboard.press('Delete');
    await expect(remove).toBeDisabled();
  }
  await choosePart(page, 'Antenna');
  await page.keyboard.press('Delete');
  await expect(remove).toBeDisabled();
  await expect(parts).toHaveCount(count);
  await choosePart(page, 'Edge');
  await page.keyboard.press('Delete');
  await expect(parts).toHaveCount(count - 1);
});
