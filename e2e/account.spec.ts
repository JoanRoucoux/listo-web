import { addVirtualAuthenticator } from './fixtures/authenticator';
import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { checkScreen } from './fixtures/screen';
import { slideAnd, slidingRow } from './fixtures/slide';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('shows the account and manages the passkeys and the recovery code', async ({ page }) => {
  await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, member());
  await page.goto('/');
  await page.getByRole('link', { name: 'Compte' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Compte' })).toBeVisible();
  await expect(page.getByText('a rejoint le 16 nov.')).toBeVisible();
  await expect(page.getByText('Cet appareil, clé créée le 15 nov.')).toBeVisible();
  await checkScreen(page);

  await expect(slidingRow(page, 'iPhone d’Alex')).toHaveCount(0);
  await slideAnd(page, 'iPad d’Alex', 'Supprimer');
  await expect(page.getByRole('dialog', { name: /^Supprimer iPad d’Alex\s\?$/ })).toBeVisible();
  await checkScreen(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: /^iPad d’Alex/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByText('iPad d’Alex')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ajouter une clé d’accès' })).toBeFocused();

  await page.getByRole('button', { name: 'Ajouter une clé d’accès' }).click();
  await expect(page.getByRole('button', { name: /^Ordinateur d’Alex/ })).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une clé d’accès' }).click();
  await expect(page.getByRole('alert')).toHaveText('Cet appareil a déjà une clé d’accès.');
  expect(api.passkeys).toHaveLength(2);

  await page.getByRole('button', { name: 'Générer un nouveau code' }).click();
  await expect(page.locator('code')).toHaveText('7HJK-3MNP-5RST');
  await checkScreen(page);
});

test('invites someone from the account', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/account');

  await page.getByRole('button', { name: 'Inviter quelqu’un' }).click();

  await expect(page.getByRole('dialog', { name: 'Inviter quelqu’un' })).toContainText('/i#invitation-token');
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Inviter quelqu’un' })).toBeFocused();
});

test('keeps the chosen appearance on the device, from the first paint', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/account');
  const scheme = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

  await page.getByRole('radio', { name: 'Sombre' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await scheme();
  await page.getByRole('radio', { name: 'Clair' }).click();
  expect(await scheme()).not.toBe(dark);
  await page.getByRole('radio', { name: 'Sombre' }).click();

  await page.route(/\/main[^/]*\.js$/, (route) => route.abort());
  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await scheme()).toBe(dark);
});

test('goes to the sign-in screen when the session is over', async ({ page }) => {
  const api = await mockListoApi(page, member());
  await page.goto('/account');
  await expect(page.getByText('a rejoint le 16 nov.')).toBeVisible();
  api.state = 'signed-out';
  await page.route('**/api/recovery-code', (route) => route.fulfill({ status: 401 }));

  await page.getByRole('button', { name: 'Générer un nouveau code' }).click();

  await expect(page).toHaveURL('/sign-in');
});

test('signs out', async ({ page }) => {
  await mockListoApi(page, member());
  await page.goto('/account');

  await page.getByRole('button', { name: 'Se déconnecter' }).click();

  await expect(page).toHaveURL('/sign-in');
});
