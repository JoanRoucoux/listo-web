import type { Locator, Page } from '@playwright/test';

export const slidingRow = (page: Page, name: string): Locator =>
  page.locator('ui-swipe-row').filter({ hasText: name }).first();

export const slide = async (page: Page, name: string): Promise<void> => {
  const front = slidingRow(page, name).locator('[data-swipe-front]').first();
  await front.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const { x, y, width } = (await front.boundingBox())!;
  const from = { x: x + width * 0.6, y: y + 14 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(from.x - 17 * step, from.y);
  }
  await page.mouse.up();
};

export const slideAnd = async (page: Page, name: string, action: string): Promise<void> => {
  await slide(page, name);
  await slidingRow(page, name)
    .locator('[data-swipe-actions]')
    .getByRole('button', { name: new RegExp(`^${action}`) })
    .click();
};
