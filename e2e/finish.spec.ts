import { expect, test } from './fixtures/base-test';
import { member, mockListoApi } from './fixtures/listo-api';
import { SAM, shopping } from './fixtures/listo-list';
import { checkScreen } from './fixtures/screen';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

test('finishes the shopping and carries over what is left', async ({ page }) => {
  const api = member();
  api.list = shopping();
  const taken = new Date().toISOString();
  Object.assign(api.list.items[0]!, { takenAt: taken, takenBy: SAM });
  api.list.startedAt = taken;
  await mockListoApi(page, api);
  await page.goto('/');
  await page.getByRole('button', { name: /^Lait/ }).tap();
  await expect(page.getByRole('button', { name: /Remettre Lait/ })).toBeVisible();

  await page.getByRole('button', { name: 'Terminer les courses' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toContainText('2 articles dans le caddie.');
  await expect(sheet).toContainText('Pris par Sam et vous.');
  await expect(sheet).toContainText('2 restent à prendre');
  await checkScreen(page);
  await sheet.getByRole('button', { name: /^Pain/ }).tap();
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Terminer et archiver' }).tap();

  await expect(page.getByRole('dialog', { name: 'Liste archivée' })).toContainText(
    '1 article reporté sur la nouvelle liste.',
  );
  await checkScreen(page);
  await page.getByRole('button', { name: 'Voir la nouvelle liste' }).tap();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Café 250 g/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pain/ })).toHaveCount(0);
});
