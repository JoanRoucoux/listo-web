import { type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { takeControl, waitForPrefetch } from './fixtures/build';
import { member } from './fixtures/listo-api';
import { shopping } from './fixtures/listo-list';
import { cookbook } from './fixtures/listo-recipes';
import { type ListoServer, serveListo } from './fixtures/listo-server';

test.skip(!process.env['E2E_BASE_URL'], 'needs the built image');

type Kept = Record<string, unknown>;

const SAM = { id: '00000000-0000-0000-0000-000000000002', firstName: 'Sam' };

let server: ListoServer;

test.beforeEach(async ({ request }) => {
  const api = member();
  Object.assign(api, { list: shopping(), recipes: cookbook() });
  server = await serveListo(request, api);
});

test.afterEach(() => server.stop());

const kept = (page: Page): Promise<Kept> =>
  page.evaluate(
    () =>
      new Promise<Kept>((resolve) => {
        const opening = indexedDB.open('listo');
        opening.onsuccess = () => {
          const database = opening.result;
          const store = database.transaction('kept').objectStore('kept');
          const keys = store.getAllKeys();
          const values = store.getAll();
          values.onsuccess = () => {
            database.close();
            resolve(Object.fromEntries(keys.result.map((key, at) => [String(key), values.result[at].value])));
          };
        };
      }),
  );

const queueOf = async (page: Page): Promise<unknown[]> =>
  Object.entries(await kept(page)).flatMap(([key, value]) => (key.endsWith('/queue') ? (value as unknown[]) : []));

const row = (page: Page, name: string): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name: new RegExp(`^${name}`) });

const round = (page: Page, name: string): ReturnType<Page['getByRole']> =>
  page.getByRole('button', { name: `Prendre ${name}` });

const sent = (route: string): string[] => server.api.requests.filter((request) => request === route);

const install = async (page: Page): Promise<void> => {
  await page.goto(server.url);
  await takeControl(page);
  await waitForPrefetch(page);
  await expect(row(page, 'Lait')).toBeVisible();
  await expect.poll(async () => Object.keys(await kept(page)).filter((key) => key.endsWith('/lists'))).toHaveLength(1);
};

const cut = (): void => {
  server.api.offline = true;
};

const reconnect = async (page: Page): Promise<void> => {
  server.api.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
};

const addButter = async (page: Page): Promise<void> => {
  await page.getByRole('link', { name: 'Ajouter un article' }).tap();
  await page.getByRole('textbox', { name: 'Ajouter un article' }).fill('beurre');
  await page.getByRole('button', { name: 'Mettre Beurre sur la liste' }).tap();
  await page.getByRole('link', { name: 'Fermer' }).tap();
};

test('keeps the list and what is written offline through a restart, and sends it once', async ({ page, context }) => {
  await install(page);
  cut();

  await addButter(page);
  await round(page, 'Bananes').tap();
  await expect.poll(() => queueOf(page)).toHaveLength(2);
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(server.url);
  await expect(row(reopened, 'Beurre')).toBeVisible();
  await expect(row(reopened, 'Lait')).toBeVisible();
  await expect(row(reopened, 'Bananes')).toHaveCount(0);
  await expect(reopened.locator('app-list-offline')).toContainText('2');
  expect(sent('POST /list/items')).toHaveLength(0);

  await reconnect(reopened);

  await expect.poll(() => queueOf(reopened), { timeout: 15_000 }).toEqual([]);
  expect(sent('POST /list/items')).toHaveLength(1);
  expect(sent('PUT /list/items/item-bananas/taken')).toHaveLength(1);
  expect(server.api.list.items.filter(({ name }) => name === 'Beurre')).toMatchObject([{ quantity: 250 }]);
  expect(server.api.list.items.find(({ name }) => name === 'Bananes')?.takenAt).toBeDefined();
});

const slowStorage = (page: Page): Promise<void> =>
  page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => {
      const request = open(name, version);
      Object.defineProperty(request, 'onsuccess', {
        set: (handle: (event: Event) => void) =>
          request.addEventListener('success', (event) => setTimeout(() => handle(event), 600)),
      });
      return request;
    };
  });

test('reads the kept recipes offline through a restart', async ({ page, context }) => {
  await install(page);
  await expect
    .poll(async () => Object.keys(await kept(page)).filter((key) => key.endsWith('/recipes')))
    .toHaveLength(1);
  cut();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(`${server.url}/recipes`);
  await reopened.getByRole('link', { name: /Curry de pois chiches/ }).tap();

  await expect(reopened.getByText('Faire revenir les oignons.')).toBeVisible();
});

test('shows the kept list while the session is still unanswered', async ({ page, context }) => {
  await install(page);
  await page.close();
  server.hanging = true;

  const reopened = await context.newPage();
  await reopened.goto(server.url);

  await expect.poll(() => server.held).toBeGreaterThan(0);
  await expect(row(reopened, 'Lait')).toBeVisible();
});

test('shows the kept list offline even when the storage is slow to answer', async ({ page, context }) => {
  await install(page);
  await page.close();
  cut();

  const reopened = await context.newPage();
  await slowStorage(reopened);
  await reopened.goto(server.url);

  await expect(row(reopened, 'Lait')).toBeVisible();
});

test('stores what is written after the connection to the storage is gone', async ({ page }) => {
  await page.addInitScript(() => {
    const connections: IDBDatabase[] = [];
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...asked) {
      connections.push(this);
      return transaction.apply(this, asked);
    };
    Object.assign(window, { closeStorage: () => connections.forEach((connection) => connection.close()) });
  });
  await install(page);
  cut();
  await round(page, 'Bananes').tap();
  await expect.poll(() => queueOf(page)).toHaveLength(1);

  await page.evaluate(() => (window as unknown as { closeStorage: () => void }).closeStorage());
  await round(page, 'Pain').press('Enter');

  await expect.poll(() => queueOf(page)).toHaveLength(2);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(row(page, 'Lait')).toBeVisible();
});

test('signs out on screen with a storage that hangs, and wipes at the next launch', async ({ page, context }) => {
  await page.addInitScript(() => {
    const transaction = IDBDatabase.prototype.transaction;
    const remove = indexedDB.deleteDatabase.bind(indexedDB);
    const hung = (): boolean => !!(window as { hung?: boolean }).hung;
    IDBDatabase.prototype.transaction = function (...asked) {
      const dead = { objectStore: () => ({ clear: () => ({}), get: () => ({}), put: () => ({}) }) };
      return hung() ? (dead as unknown as IDBTransaction) : transaction.apply(this, asked);
    };
    indexedDB.deleteDatabase = (name) => (hung() ? ({} as IDBOpenDBRequest) : remove(name));
  });
  await install(page);
  await page.goto(`${server.url}/account`);
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { hung: true }));

  await page.getByRole('button', { name: 'Se déconnecter' }).tap();

  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 15_000 });
  await page.close();
  cut();
  const reopened = await context.newPage();
  await reopened.goto(server.url);
  await expect(reopened.getByRole('alert')).toBeVisible();
  await expect(row(reopened, 'Lait')).toHaveCount(0);
  await expect.poll(() => kept(reopened)).toEqual({});
});

test('keeps the invitation of a phone whose session has expired and answers late', async ({ page }) => {
  await install(page);
  server.api.state = 'signed-out';
  server.late = 400;

  await page.goto(`${server.url}/i#token`);

  await expect.poll(() => sent('POST /enrolments/preview')).toHaveLength(1);
  await expect(page).toHaveURL(/\/i#token$/);
});

test('leaves the articles once a session that answers late turns out to be closed', async ({ page }) => {
  await install(page);
  server.api.state = 'signed-out';
  server.late = 400;

  await page.goto(`${server.url}/articles`);

  await expect(page).toHaveURL(/\/sign-in$/);
});

test('says on the account screen what it cannot show offline', async ({ page }) => {
  await install(page);
  cut();

  await page.goto(`${server.url}/account`);
  await expect(page.getByRole('alert')).toBeVisible();
  server.api.offline = false;
  await page.getByRole('button', { name: 'Réessayer' }).tap();

  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('vous', { exact: true })).toBeVisible();
});

test('keeps no answer of the API in the cache of the service worker', async ({ page }) => {
  await install(page);

  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map(({ url }) => new URL(url).pathname);
  });

  expect(cached).toContain('/index.html');
  expect(cached.filter((path) => path.startsWith('/api'))).toEqual([]);
});

test('keeps the member signed in when signing out cannot reach Listo, and wipes once it does', async ({
  page,
  context,
}) => {
  await install(page);
  await page.goto(`${server.url}/account`);
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  cut();
  await page.getByRole('button', { name: 'Se déconnecter' }).tap();
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeEnabled();
  expect(Object.keys(await kept(page))).toContain('session');
  await reconnect(page);

  await page.getByRole('button', { name: 'Se déconnecter' }).tap();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect.poll(() => kept(page)).toEqual({});
  cut();
  const reopened = await context.newPage();
  await reopened.goto(server.url);

  await expect(reopened.getByRole('alert')).toBeVisible();
  await expect(row(reopened, 'Lait')).toHaveCount(0);
});

test('wipes what is kept when the session is refused', async ({ page, context }) => {
  await install(page);
  await page.close();
  server.api.state = 'signed-out';

  const reopened = await context.newPage();
  await reopened.goto(server.url);

  await expect(reopened).toHaveURL(/\/sign-in$/);
  await expect.poll(() => kept(reopened)).toEqual({});
});

test('sends nothing of a member once another one is signed in', async ({ page, context }) => {
  await install(page);
  cut();
  const failed = page.waitForResponse((response) => response.url().endsWith('/taken') && response.status() === 504);
  await round(page, 'Bananes').tap();
  await expect.poll(() => queueOf(page)).toHaveLength(1);
  await failed;
  await page.close();
  server.other = SAM;
  server.api.offline = false;

  const reopened = await context.newPage();
  await reopened.goto(server.url);
  await expect(row(reopened, 'Lait')).toBeVisible();

  await expect.poll(async () => (await kept(reopened))['session']).toMatchObject({ member: SAM });
  expect(await queueOf(reopened)).toEqual([]);
  expect(sent('PUT /list/items/item-bananas/taken')).toHaveLength(0);
});

test('leaves the kept writes to the tab that holds them', async ({ page, context }) => {
  await install(page);
  const second = await context.newPage();
  await second.goto(server.url);
  await expect(row(second, 'Lait')).toBeVisible();
  cut();

  await round(second, 'Pain').tap();
  await round(page, 'Bananes').tap();

  await expect.poll(() => queueOf(page)).toMatchObject([{ kind: 'take', itemId: 'item-bananas' }]);
  await expect(second.locator('app-list-offline')).toContainText('1');
  expect(await queueOf(page)).toHaveLength(1);
});

test('works as without storage when the browser refuses it', async ({ page }) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException('refused', 'SecurityError');
    };
  });
  await page.goto(server.url);

  await round(page, 'Bananes').tap();

  await expect.poll(() => server.api.list.items.find(({ name }) => name === 'Bananes')?.takenAt).toBeDefined();
});
