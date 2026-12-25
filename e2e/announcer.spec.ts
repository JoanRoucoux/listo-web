import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('announces each screen', async ({ page }) => {
  const api = member();
  api.list = shopping();
  await mockListoApi(page, api);
  await page.goto('/');
  const announcer = page.getByTestId('route-announcer');

  await expect(announcer).toHaveText('Liste');
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await expect(announcer).toHaveText('Articles');
  await page.getByRole('link', { name: 'Fermer' }).tap();
  await expect(announcer).toHaveText('Liste');
});

test('shows the logo only when the first answer is slow, then leaves it', async ({ page }) => {
  await mockListoApi(page, member());
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/session', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/');
  const splash = page.getByTestId('splash');

  await expect(splash).toHaveCSS('animation-delay', '0.4s');
  await expect(splash).toHaveCSS('opacity', '1');
  answer();
  await expect(splash).toHaveCount(0);
  await expect(page.getByTestId('route-announcer')).toHaveText('Liste');
});
