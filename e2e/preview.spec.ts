import { expect, test } from './fixtures/base-test';

test.use({ javaScriptEnabled: false, serviceWorkers: 'block' });

const DESCRIPTION = 'La liste de courses du foyer, partagée en direct.';

const TAGS = {
  'meta[name="description"]': DESCRIPTION,
  'meta[property="og:title"]': 'Listo',
  'meta[property="og:description"]': DESCRIPTION,
  'meta[property="og:type"]': 'website',
  'meta[property="og:locale"]': 'fr_FR',
  'meta[property="og:site_name"]': 'Listo',
  'meta[property="og:image"]': 'https://listo.joanroucoux.fr/social.png',
  'meta[property="og:image:width"]': '1200',
  'meta[property="og:image:height"]': '630',
  'meta[property="og:image:alt"]': `Listo. ${DESCRIPTION}`,
  'meta[name="twitter:card"]': 'summary_large_image',
};

test('shows a preview of the link without running the app', async ({ page }) => {
  await page.goto('/i');

  for (const [selector, content] of Object.entries(TAGS)) {
    await expect(page.locator(selector)).toHaveAttribute('content', content);
  }
});

test('serves the picture of the preview at the size it declares', async ({ request }) => {
  const response = await request.get('/social.png');
  const picture = await response.body();

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([1200, 630]);
});
