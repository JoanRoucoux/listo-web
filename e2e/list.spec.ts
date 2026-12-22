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
  page.route('**/api/session', (route) => route.fulfill({ status, json: status === 200 ? READY : { status } }));

const rendered = (page: Page): Promise<unknown> =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

const expectCentredLogo = async (page: Page): Promise<void> => {
  const viewport = page.viewportSize() as { width: number; height: number };
  await expect
    .poll(async () => {
      const box = await page.getByRole('heading', { level: 1 }).locator('span').boundingBox();
      if (!box) {
        return undefined;
      }
      return {
        horizontally: Math.abs(box.x + box.width / 2 - viewport.width / 2) <= 2,
        vertically: Math.abs(box.y + box.height / 2 - viewport.height / 2) <= 2,
      };
    })
    .toEqual({ horizontally: true, vertically: true });
};

const expectAlertBelowLogo = async (page: Page): Promise<void> => {
  const logo = await page.getByRole('heading', { level: 1 }).boundingBox();
  const alert = await page.getByRole('alert').boundingBox();
  const viewport = page.viewportSize() as { width: number; height: number };

  expect(alert?.y).toBeGreaterThan((logo?.y ?? Infinity) + (logo?.height ?? 0));
  expect((alert?.y ?? Infinity) + (alert?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
};

const returnToApp = (page: Page): Promise<void> =>
  page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

const overflows = (page: Page): Promise<boolean> =>
  page.evaluate(() =>
    [document.documentElement, document.querySelector('main')].some(
      (element) => !element || element.scrollWidth > element.clientWidth,
    ),
  );

const READY = { state: 'ready', member: { id: 'm1', firstName: 'Alex' }, household: { id: 'h1', name: 'Maison' } };

for (const { state, status, alerts } of [
  { state: 'ready', status: 200, alerts: 0 },
  { state: 'unreachable', status: 503, alerts: 1 },
]) {
  test(`shows the logo when ${state}`, async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await mockSession(page, status);
    const answered = page.waitForResponse('**/api/session');

    await page.goto('/');
    await (await answered).finished();
    await rendered(page);

    await expect(page.getByRole('heading', { level: 1, name: 'Listo' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(alerts);
    if (alerts) {
      await expect(page.getByRole('alert')).toHaveText(UNREACHABLE);
    }
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(size);
      expect(await overflows(page)).toBe(false);
      await expectCentredLogo(page);
      if (alerts) {
        await expectAlertBelowLogo(page);
      }
    }
    await expectNoAccessibilityViolations(page);
    expect(errors).toEqual([]);
  });
}

test('leaves the unreachable state when the app comes back', async ({ page }) => {
  let status = 503;
  await page.route('**/api/session', (route) => route.fulfill({ status, json: { status } }));
  await page.goto('/');
  await expect(page.getByRole('alert')).toHaveText(UNREACHABLE);

  status = 401;
  await returnToApp(page);

  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL('/sign-in');
});

test('sends a signed-out visitor to the sign-in screen', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await mockSession(page, 401);

  await page.goto('/');

  await expect(page).toHaveURL('/sign-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Listo' })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  expect(errors).toEqual([]);
});
