import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { expect, vi } from 'vitest';

import type { StoreOverview } from '@core/api-client/listoAPI.schemas';
import { Logger } from '@core/logger/logger';
import { SessionStore } from '@core/session/session-store';
import { DeviceStorage } from '@core/storage/device-storage';
import { type Disk, memoryDisk } from '@core/storage/memory-storage-harness';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { type FakeStreams, fakeEventSource } from '@shared/testing/fake-events';
import { ALEX, SAM, article, listItem, shoppingList, storeOverview } from '@shared/testing/list-fixtures';

import { ShoppingListStore } from './shopping-list-store';

export const SESSION = 'GET /api/session';
export const STORES = 'GET /api/stores';
export const LIST_A = 'GET /api/list?storeId=a';
export const LIST_B = 'GET /api/list?storeId=b';
export const ARTICLES = 'GET /api/articles';
export const ADD = 'POST /api/list/items?storeId=a';
export const TAKE = 'PUT /api/list/items/milk/taken';

export const HOUSEHOLD = { id: 'h1', name: 'Maison' };
export const A = storeOverview('a', 'Lidl') as StoreOverview;
export const B = storeOverview('b', 'Marché') as StoreOverview;
export const MILK = listItem('milk', { name: 'Lait' });
export const BREAD = listItem('bread', { name: 'Pain' });
export const EGGS = listItem('eggs', { articleId: 'a-eggs', name: 'Œufs', addedAt: '2026-12-22T09:00:00Z' });

export const signedIn = (member: object = ALEX): { body: object } => ({
  body: { state: 'ready', member, household: HOUSEHOLD },
});

export const listOf = (items: object[], revision = 1, id = 'la'): { body: object } => ({
  body: shoppingList(items, { id, revision }),
});

export type App = {
  store: ShoppingListStore;
  session: SessionStore;
};

export type KeptApp = {
  disk: Disk;
  api: FakeApi;
  streams: FakeStreams;
  open: (delay?: () => Promise<void>) => App;
  close: () => void;
  offline: () => void;
  online: (items?: object[]) => void;
  shows: (app: App, ...expected: string[]) => Promise<void>;
  settled: (app: App) => Promise<void>;
  later: () => Promise<void>;
  writes: () => string[];
  bodies: (route: string) => unknown[];
};

export const keptApp = (kind: 'memory' | 'device' = 'memory'): KeptApp => {
  const disk = memoryDisk();
  const api = fakeApi();
  const streams = fakeEventSource();
  let kill: (() => void) | undefined;

  const online = (items: object[] = [MILK]): void => {
    api.on(SESSION, signedIn());
    api.on(STORES, { body: [A, B] });
    api.on(LIST_A, listOf(items));
    api.on(LIST_B, listOf([BREAD], 1, 'lb'));
    api.on(ARTICLES, { body: [article('a-eggs', 'Œufs')] });
    window.dispatchEvent(new Event('online'));
  };
  const close = (): void => {
    kill?.();
    kill = undefined;
    TestBed.resetTestingModule();
  };

  return {
    disk,
    api,
    streams,
    online,
    close,
    open: (delay) => {
      close();
      const life = disk.open(delay);
      kill = life.kill;
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          ...(kind === 'memory' ? [{ provide: DeviceStorage, useValue: life.storage }] : []),
          { provide: Logger, useValue: { warn: vi.fn(), error: vi.fn(), debug: vi.fn() } },
        ],
      });
      const app = { store: TestBed.inject(ShoppingListStore), session: TestBed.inject(SessionStore) };
      TestBed.tick();
      return app;
    },
    offline: () => {
      for (const route of [SESSION, STORES, LIST_A, LIST_B, ARTICLES, ADD, TAKE]) {
        api.on(route, 'offline');
      }
    },
    shows: (app, ...expected) =>
      vi.waitFor(() => expect(app.store.list()?.items.map(({ name }) => name)).toEqual(expected)),
    settled: ({ store }) => vi.waitFor(() => expect(store.pending()).toBe(0)),
    later: () => new Promise((resolve) => setTimeout(resolve, 30)),
    writes: () => api.routes().filter((route) => !route.startsWith('GET')),
    bodies: (route) => api.calls.filter((call) => call.route === route).map(({ body }) => body),
  };
};

export const endKeptApp = (app: KeptApp): void => {
  app.close();
  localStorage.clear();
  vi.unstubAllGlobals();
};

export { ALEX, SAM };
