import { type Page, expect } from '@playwright/test';

import { expectNoAccessibilityViolations } from './accessibility';

const overflows = (page: Page): Promise<boolean> =>
  page.evaluate(() =>
    [document.documentElement, document.querySelector('main'), document.querySelector('[role="dialog"]')].some(
      (element) => !!element && element.scrollWidth > element.clientWidth,
    ),
  );

export const checkScreen = async (page: Page): Promise<void> => {
  for (const size of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    expect(await overflows(page)).toBe(false);
  }
  await expectNoAccessibilityViolations(page);
};
