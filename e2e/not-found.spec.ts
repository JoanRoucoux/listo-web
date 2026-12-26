import { expectNoAccessibilityViolations } from './fixtures/accessibility';
import { expect, test } from './fixtures/base-test';

test.use({ serviceWorkers: 'block' });

test('shows the French 404 on an unknown URL', async ({ page }) => {
  await page.goto('/nulle/part');

  await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/');
  await expect(page).toHaveTitle('Page introuvable | Listo');
  await expectNoAccessibilityViolations(page);
});
