import { expect, type Page } from '@playwright/test';

export async function startWith(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByLabel('Name of the object')).toHaveValue(name);
  await settled(page);
}

/** Waits for the pattern of the shape as it is, and for it to be saved. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('.pattern[aria-busy="false"]')).toBeAttached();
  await expect(page.locator('.findings[aria-busy="false"]')).toBeAttached();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeAttached();
}

/** Without a graphics card it can take some seconds until the first picture. */
export async function objectShown(page: Page): Promise<void> {
  const object = page.getByRole('region', { name: 'Object', exact: true });
  await expect(object.getByRole('button', { name: 'Zoom in' })).toBeVisible({ timeout: 20_000 });
}

export async function centreOf(page: Page, testId: string, part: string) {
  const box = await page.getByTestId(testId).locator(part).boundingBox();
  if (box === null) throw new Error(`${testId} is not in view`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export const pointAt = (page: Page, number: number) => centreOf(page, `point-${number}`, '.ring');

export async function dragPoint(
  page: Page,
  number: number,
  by: { readonly x: number; readonly y: number },
): Promise<void> {
  const from = await pointAt(page, number);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

export const choosePoint = (page: Page, number: number) =>
  page.getByTestId(`point-${number}`).focus();

export async function type(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByRole('textbox', { name: label, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

export const patternLines = (page: Page) => page.locator('.lines').evaluate((e) => e.textContent);
