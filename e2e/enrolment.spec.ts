import { type Page } from '@playwright/test';

import { addVirtualAuthenticator } from './fixtures/authenticator';
import { expect, test } from './fixtures/base-test';
import { listoApi, member, mockListoApi } from './fixtures/listo-api';
import { checkScreen } from './fixtures/screen';
import { slideAnd } from './fixtures/slide';
import { IPHONE } from './fixtures/user-agents';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const heading = (page: Page, name: string): ReturnType<Page['getByRole']> => page.getByRole('heading', { name });

const createPasskey = async (page: Page, firstName: string): Promise<void> => {
  await page.getByRole('textbox', { name: 'Votre prénom' }).fill(firstName);
  await page.getByRole('button', { name: 'Créer ma clé d’accès' }).click();
};

test('takes the founder from the link to a household', async ({ page }) => {
  await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, listoApi());

  await page.goto('/i#founder-token');
  await expect(heading(page, 'Créez votre foyer')).toBeVisible();
  await expect(page).toHaveTitle('Bienvenue | Listo');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Qu’est-ce qu’une clé d’accès ?' }).click();
  await expect(page.getByRole('dialog', { name: 'Une clé d’accès' })).toBeVisible();
  await checkScreen(page);
  await page.keyboard.press('Escape');

  await createPasskey(page, 'Alex');
  await expect(heading(page, 'Votre code de secours')).toBeVisible();
  await expect(page.locator('code')).toHaveText('4F7K-2QMD-9XHT');
  expect(api.passkeys.map(({ label }) => label)).toEqual(['Ordinateur d’Alex']);
  await checkScreen(page);
  await page.getByRole('button', { name: 'C’est noté' }).click();

  await expect(page).toHaveURL('/welcome');
  await expect(heading(page, 'Votre foyer')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await page.getByRole('button', { name: 'Lidl' }).click();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(heading(page, 'Vos rayons')).toBeVisible();
  await page.getByRole('button', { name: /^Déplacer Frais/ }).click();
  await page.getByRole('button', { name: 'Monter Frais' }).click();
  await expect(page.getByRole('button', { name: 'Descendre Frais' })).toBeFocused();
  await expect(page.getByText('Frais, position 1 sur 5')).toBeAttached();
  await checkScreen(page);
  await slideAnd(page, 'Hygiène', 'Retirer');
  await expect(page.getByRole('button', { name: /^Déplacer Surgelés/ })).toBeFocused();
  await page.getByRole('button', { name: 'Hygiène' }).click();
  await expect(page.getByRole('button', { name: /^Déplacer Hygiène/ })).toBeFocused();
  await page.getByRole('button', { name: 'Continuer 5 rayons' }).click();

  await expect(heading(page, 'Inviter le foyer')).toBeVisible();
  await expect(page.getByText('/i#invitation-token')).toBeVisible();
  expect(api.store.aisles).toEqual(['fresh', 'fruits-vegetables', 'grocery', 'frozen', 'hygiene']);
  await checkScreen(page);
  await page.getByRole('button', { name: 'Plus tard' }).click();

  await expect(page.getByText('C’est prêt')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Continuer' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Compte' })).toBeVisible();
  await checkScreen(page);
});

test('leaves the aisles for later and remembers it on the device', async ({ page }) => {
  const api = member();
  Object.assign(api, { state: 'without-household', household: undefined });
  await mockListoApi(page, api);
  await page.goto('/welcome');

  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Lidl' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(heading(page, 'Vos rayons')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await expect(heading(page, 'Inviter le foyer')).toBeVisible();
  await page.getByRole('button', { name: 'Plus tard' }).click();

  await expect(page.getByText(/Listo vous proposera de ranger les rayons/)).toBeVisible();
  await checkScreen(page);
  expect(await page.evaluate(() => localStorage.getItem('listo.aisles-later'))).toBe(api.store.id);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });

  test('lets a second person join by invitation and shows how to install', async ({ page }) => {
    await addVirtualAuthenticator(page);
    const api = await mockListoApi(page, listoApi({ links: { 'a-token': { kind: 'invitation', used: false } } }));

    await page.goto('/i#a-token');
    await expect(heading(page, 'Alex vous invite dans le foyer Maison')).toBeVisible();
    await checkScreen(page);
    await createPasskey(page, 'Sam');
    await page.getByRole('button', { name: 'C’est noté' }).click();

    await expect(page).toHaveURL('/install');
    await expect(heading(page, 'Gardez Listo sous la main')).toBeVisible();
    expect(api.passkeys.map(({ label }) => label)).toEqual(['iPhone de Sam']);
    await checkScreen(page);
    await page.getByRole('link', { name: 'Continuer dans Safari' }).click();
    await expect(page).toHaveURL('/');
  });
});

const watchCancellation = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const create = navigator.credentials.create.bind(navigator.credentials);
    navigator.credentials.create = (options) =>
      create(options).catch((error: DOMException) => {
        document.documentElement.dataset['cancelled'] = error.name;
        throw error;
      });
  });

const cancelPasskey = async (page: Page, firstName: string): Promise<void> => {
  await watchCancellation(page);
  const options = page.waitForResponse('**/api/webauthn/register/options');
  await createPasskey(page, firstName);
  await options;
  await expect(page.locator('html')).toHaveAttribute('data-cancelled', 'NotAllowedError');
};

test('keeps the screen and the link after Face ID is cancelled and the page reloaded', async ({ page }) => {
  const authenticator = await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, listoApi());
  await authenticator.verify(false);
  await page.goto('/i#founder-token');

  await cancelPasskey(page, 'Alex');
  await expect(page.getByRole('button', { name: 'Créer ma clé d’accès' })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();

  await expect(heading(page, 'Créez votre foyer')).toBeVisible();
  await authenticator.verify(true);
  await createPasskey(page, 'Alex');
  await expect(heading(page, 'Votre code de secours')).toBeVisible();
  expect(api.requests.filter((request) => request === 'POST /enrolments')).toHaveLength(2);
});

test('resumes an enrolment reopened without its link', async ({ page }) => {
  const authenticator = await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, listoApi());
  await authenticator.verify(false);
  await page.goto('/i#founder-token');
  await cancelPasskey(page, 'Alex');

  await page.goto('/');

  await expect(page).toHaveURL('/i');
  await expect(heading(page, 'Reprenez votre inscription')).toBeFocused();
  await expect(heading(page, 'Reprenez votre inscription')).toHaveCSS('outline-style', 'none');
  await expect(page.getByRole('textbox', { name: 'Votre prénom' })).toHaveValue('Alex');
  await checkScreen(page);
  await authenticator.verify(true);
  await page.getByRole('button', { name: 'Créer ma clé d’accès' }).click();
  await expect(page.locator('code')).toBeVisible();
  expect(api.requests.filter((request) => request === 'POST /enrolments')).toHaveLength(1);
});

test('keeps the link while Listo does not answer', async ({ page }) => {
  const api = await mockListoApi(page, listoApi());
  api.failing.add('GET /session');

  await page.goto('/i#founder-token');
  await expect(page.getByRole('alert')).toHaveText('Listo ne répond pas. Réessayez dans un instant.');
  await expect(page).toHaveURL('/i#founder-token');
  expect(api.requests).toEqual(['GET /session']);
  await checkScreen(page);
  await page.getByRole('button', { name: 'Réessayer' }).click();

  await expect(heading(page, 'Créez votre foyer')).toBeVisible();
});

test('finishes an enrolment cut after the passkey as soon as Listo reopens', async ({ page }) => {
  await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, listoApi());
  api.failing.add('POST /enrolments/completion');
  await page.goto('/i#founder-token');
  await createPasskey(page, 'Alex');
  await expect(page.getByRole('alert')).toHaveText('Listo ne répond pas. Réessayez dans un instant.');

  await page.goto('/');

  await expect(page).toHaveURL('/i');
  await expect(page.locator('code')).toHaveText('4F7K-2QMD-9XHT');
});

test('says that a used link no longer works', async ({ page }) => {
  await mockListoApi(page, listoApi({ links: { 'old-token': { kind: 'invitation', used: true } } }));

  await page.goto('/i#old-token');

  await expect(heading(page, 'Ce lien ne sert plus')).toBeVisible();
  await checkScreen(page);
});

test('signs a member back in with their passkey', async ({ page }) => {
  await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, listoApi());
  await page.goto('/i#founder-token');
  await createPasskey(page, 'Alex');
  await expect(page.locator('code')).toBeVisible();
  api.state = 'signed-out';

  await page.goto('/account');
  await expect(page).toHaveURL('/sign-in');
  await expect(page).toHaveTitle('Connexion | Listo');
  await checkScreen(page);
  await page.getByRole('button', { name: 'Se connecter avec ma clé d’accès' }).click();

  await expect(page).toHaveURL('/welcome');
});

test('says when Face ID did not open Listo', async ({ page }) => {
  await addVirtualAuthenticator(page);
  await mockListoApi(page, listoApi());
  await page.goto('/sign-in');
  await page.evaluate(() =>
    navigator.credentials.create({
      publicKey: {
        challenge: Uint8Array.from([1]),
        rp: { id: 'localhost', name: 'Listo' },
        user: { id: Uint8Array.from([2]), name: 'sam', displayName: 'Sam' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      },
    }),
  );

  await page.getByRole('button', { name: 'Se connecter avec ma clé d’accès' }).click();

  await expect(page.getByRole('alert')).toContainText('La connexion n’a pas fonctionné.');
  await expect(page.getByRole('button', { name: 'Réessayer avec ma clé d’accès' })).toBeEnabled();
  await checkScreen(page);
});

test('recovers an account with the recovery code on a new phone', async ({ page }) => {
  await addVirtualAuthenticator(page);
  const api = await mockListoApi(page, member());
  api.state = 'signed-out';
  api.passkeys = [{ id: 'b2xk', label: 'iPhone d’Alex', createdAt: '2026-11-15T10:00:00Z', current: false }];

  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Utiliser le code de secours' }).click();
  await expect(page).toHaveURL('/recovery');
  await checkScreen(page);
  await page.getByRole('textbox', { name: 'Code de secours' }).fill('AAAA-AAAA-AAAA');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('alert')).toContainText('Ce code ne fonctionne pas.');
  await checkScreen(page);

  await page.getByRole('textbox', { name: 'Code de secours' }).fill('4f7k 2qmd9xht');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(heading(page, 'Créez une nouvelle clé d’accès')).toBeVisible();
  await checkScreen(page);
  await page.reload();
  await page.getByRole('button', { name: 'Créer ma clé d’accès' }).click();
  await expect(page.locator('code')).toBeVisible();
  await page.getByRole('button', { name: 'C’est noté' }).click();

  await expect(page).toHaveURL('/');
});
