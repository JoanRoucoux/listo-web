import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { IPHONE } from './fixtures/user-agents';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const DEVICES = [
  {
    device: 'an iPhone',
    use: { userAgent: IPHONE },
    signIn: 'Se connecter avec Face ID',
    back: 'Revenir à Face ID',
    current: 'Ce téléphone, clé créée le 15 nov.',
  },
  {
    device: 'any other device',
    use: {},
    signIn: 'Se connecter avec ma clé d’accès',
    back: 'Revenir à la clé d’accès',
    current: 'Cet appareil, clé créée le 15 nov.',
  },
];

for (const { device, use, signIn, back, current } of DEVICES) {
  test.describe(`on ${device}`, () => {
    test.use(use);

    test('words the passkey after the device', async ({ page }) => {
      const api = await mockListoApi(page, member());
      await page.goto('/account');
      await expect(page.getByText(current)).toBeVisible();

      api.state = 'signed-out';
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: signIn })).toBeVisible();
      await page.getByRole('link', { name: 'Utiliser le code de secours' }).click();
      await expect(page.getByRole('link', { name: back })).toBeVisible();
    });
  });
}
