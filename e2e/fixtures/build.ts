import { type APIRequestContext, type Page, expect } from '@playwright/test';

export type Served = { body: Buffer; headers: Record<string, string> };

const FORWARDED_HEADERS = ['content-type', 'content-security-policy', 'cache-control'];

export const takeControl = async (page: Page): Promise<void> => {
  await expect
    .poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), {
      timeout: 15_000,
    })
    .toBe(true);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? ''))
    .toContain('/ngsw-worker.js');
};

export const waitForPrefetch = async (page: Page): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { hashTable } = await (await fetch('/ngsw.json?ngsw-bypass')).json();
        const cached = await Promise.all(Object.keys(hashTable).map((url) => caches.match(url)));
        return cached.every(Boolean);
      }),
    )
    .toBe(true);
};

export const copyBuild = async (request: APIRequestContext): Promise<Map<string, Served>> => {
  const files = new Map<string, Served>();
  const copy = async (path: string): Promise<void> => {
    const response = await request.get(path);
    const headers = Object.entries(response.headers()).filter(([name]) => FORWARDED_HEADERS.includes(name));
    files.set(path, { body: await response.body(), headers: Object.fromEntries(headers) });
  };
  await copy('/ngsw.json');
  await copy('/ngsw-worker.js');
  const manifest = JSON.parse(files.get('/ngsw.json')?.body.toString() ?? '{}');
  await Promise.all(Object.keys(manifest.hashTable).map(copy));
  return files;
};
