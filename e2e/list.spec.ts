import { type Page } from '@playwright/test';

import { expectNoAccessibilityViolations } from './fixtures/accessibility';
import { expect, test } from './fixtures/base-test';

const UNREACHABLE = 'Listo ne répond pas. Réessayez dans un instant.';

test.use({ serviceWorkers: 'block' });

const collectConsoleErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('console', (message) => {
    const isMockedAnswer =
      message.text().startsWith('Failed to load resource') && message.location().url.endsWith('/api/session');
    if (message.type() === 'error' && !isMockedAnswer) {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
};

const mockSession = (page: Page, status: number): Promise<unknown> =>
  page.route('**/api/session', (route) => route.fulfill({ status, json: { status } }));

const overflows = (page: Page): Promise<boolean> =>
  page.evaluate(() =>
    [document.documentElement, document.querySelector('main')].some(
      (element) => !element || element.scrollWidth > element.clientWidth,
    ),
  );

for (const { state, status, alerts } of [
  { state: 'signed out', status: 401, alerts: 0 },
  { state: 'unreachable', status: 503, alerts: 1 },
]) {
  test(`shows the logo when ${state}`, async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await mockSession(page, status);
    const answered = page.waitForResponse('**/api/session');

    await page.goto('/');
    await answered;

    await expect(page.getByRole('heading', { level: 1, name: 'Listo' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(alerts);
    if (alerts) {
      await expect(page.getByRole('alert')).toHaveText(UNREACHABLE);
    }
    expect(await overflows(page)).toBe(false);
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await overflows(page)).toBe(false);
    await expectNoAccessibilityViolations(page);
    expect(errors).toEqual([]);
  });
}
