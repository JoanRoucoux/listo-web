import { type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { expect, test } from './fixtures/base-test';
import { type Served, copyBuild, takeControl, waitForPrefetch } from './fixtures/build';

const UNREACHABLE = 'Listo ne répond pas. Réessayez dans un instant.';
const NEXT_TITLE = 'Listo, next version';
test.skip(!process.env['E2E_BASE_URL'], 'needs the built image');

const publishNextVersion = (files: Map<string, Served>): void => {
  const index = files.get('/index.html') as Served;
  const manifest = files.get('/ngsw.json') as Served;
  const body = Buffer.from(index.body.toString().replace('<title>Listo</title>', `<title>${NEXT_TITLE}</title>`));
  const next = JSON.parse(manifest.body.toString());
  next.hashTable['/index.html'] = createHash('sha1').update(body).digest('hex');
  next.timestamp += 1;
  files.set('/index.html', { ...index, body });
  files.set('/ngsw.json', { ...manifest, body: Buffer.from(JSON.stringify(next)) });
};

const serve = async (files: Map<string, Served>): Promise<{ server: Server; url: string }> => {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === '/api/session') {
      response.writeHead(401, { 'content-type': 'application/problem+json' }).end('{"status":401}');
      return;
    }
    const file = files.get(pathname) ?? (files.get('/index.html') as Served);
    response.writeHead(200, file.headers).end(file.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://localhost:${(server.address() as AddressInfo).port}` };
};

const stop = (server: Server): void => {
  server.closeAllConnections();
  server.close();
};

const returnToApp = (page: Page): Promise<void> =>
  page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

test('controls the page after a reload', async ({ page }) => {
  await page.goto('/');

  await takeControl(page);
});

test('keeps the picture of the link preview out of its cache', async ({ request }) => {
  const { hashTable } = await (await request.get('/ngsw.json')).json();

  expect(Object.keys(hashTable)).toContain('/apple-touch-icon.png');
  expect(Object.keys(hashTable)).not.toContain('/social.png');
});

test('leaves the API to the server', async ({ page, request }) => {
  const { server, url } = await serve(await copyBuild(request));

  try {
    await page.goto(url);
    await takeControl(page);

    const root = await page.goto(url);
    expect(root?.fromServiceWorker()).toBe(true);

    const api = await page.goto(`${url}/api/session`);
    expect(api?.status()).toBe(401);
    expect(await api?.text()).toBe('{"status":401}');
  } finally {
    stop(server);
  }
});

test('opens offline and says that Listo does not answer', async ({ page, context }) => {
  await page.goto('/');
  await takeControl(page);
  await waitForPrefetch(page);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole('heading', { level: 1, name: 'Listo' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(UNREACHABLE);
  expect(await page.evaluate(async () => (await fetch('/api/session')).status)).toBe(504);
});

test('opens a link through the shell while offline, without telling the token', async ({ page, context }) => {
  const messages: string[] = [];
  page.on('console', (message) => messages.push(message.text()));
  await page.goto('/');
  await takeControl(page);
  await waitForPrefetch(page);

  await context.setOffline(true);
  const shell = await page.goto('/i#secret-token');

  expect(shell?.fromServiceWorker()).toBe(true);
  await expect(page.getByRole('alert')).toHaveText(UNREACHABLE);
  await expect(page).toHaveURL(/\/i#secret-token$/);
  expect(messages.join('\n')).not.toContain('secret-token');
});

test('takes a new version on return, never while it is visible', async ({ page, request }) => {
  const files = await copyBuild(request);
  const { server, url } = await serve(files);
  await page.addInitScript(() => {
    const state = window as unknown as { servedTitle?: string; versionReady?: boolean };
    new MutationObserver(() => {
      state.servedTitle ??= document.querySelector('title')?.textContent ?? undefined;
    }).observe(document, { childList: true, subtree: true });
    navigator.serviceWorker.addEventListener('message', ({ data }) => {
      state.versionReady ||= data?.type === 'VERSION_READY';
    });
  });
  const servedTitle = (): Promise<string | undefined> =>
    page.evaluate(() => (window as unknown as { servedTitle?: string }).servedTitle).catch(() => undefined);

  try {
    await page.goto(url);
    await takeControl(page);
    await waitForPrefetch(page);
    await page.evaluate(() => Object.assign(window, { marker: true }));

    publishNextVersion(files);
    await returnToApp(page);
    await expect.poll(() => page.evaluate(() => 'versionReady' in window && window.versionReady)).toBe(true);

    await page.waitForTimeout(1_000);
    expect(await page.evaluate(() => 'marker' in window)).toBe(true);
    expect(await servedTitle()).toBe('Listo');

    await returnToApp(page);
    await expect.poll(servedTitle).toBe(NEXT_TITLE);
    expect(await page.evaluate(() => 'marker' in window)).toBe(false);
  } finally {
    stop(server);
  }
});
