import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { afterEach, beforeEach, vi } from 'vitest';

import type { ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import type { PendingWrite } from './pending-writes';
import type { ServerList } from './server-list';
import { ServerLists } from './server-lists';
import { WriteLane } from './write-lane';

export const LIST = 'GET /api/list?storeId=s1';
export const ADD = 'POST /api/list/items?storeId=s1';
export const TAKE = 'PUT /api/list/items/i1/taken';
export const TAKE_2 = 'PUT /api/list/items/i2/taken';
export const CHANGE = 'PATCH /api/list/items/i1';
export const REMOVE = 'DELETE /api/list/items/i1';

export const ME = { id: 'm1', firstName: 'Alex' };
export const AT = '2026-12-22T10:00:00Z';

export const item = (id: string, overrides: Partial<ListItem> = {}): ListItem => ({
  id,
  articleId: `a-${id}`,
  name: id,
  aisle: 'fresh',
  unit: 'piece',
  quantity: 1,
  addedBy: ME,
  addedAt: '2026-12-22T08:00:00Z',
  ...overrides,
});

export const list = (revision: number, items: ListItem[], id = 'l1'): ShoppingList => ({
  id,
  revision,
  first: false,
  items,
});

export const change = (revision: number, line?: ListItem, listId = 'l1'): { body: object } => ({
  body: { listId, revision, item: line },
});

export const take = (key: string, itemId = 'i1'): PendingWrite => ({
  kind: 'take',
  key,
  itemId,
  storeId: 's1',
  taken: true,
  at: AT,
});
export const add = (key: string, articleId = 'a-i3', quantity = 2): PendingWrite => ({
  kind: 'add',
  key,
  itemId: `local:${key}`,
  storeId: 's1',
  request: { articleId, quantity },
  at: AT,
});
export const create = (key: string, name: string): PendingWrite => ({
  kind: 'add',
  key,
  itemId: `local:${key}`,
  storeId: 's1',
  request: { article: { name, aisle: 'fresh', unit: 'piece' }, quantity: 3 },
  at: AT,
});

const realTimeout = globalThis.setTimeout;

export const settled = async (): Promise<void> => {
  for (let step = 0; step < 20; step += 1) {
    await new Promise((resolve) => realTimeout(resolve));
  }
};

export type LaneHarness = {
  api: FakeApi;
  lane: WriteLane;
  lists: ServerLists;
  server: ServerList;
  pass: (milliseconds: number) => Promise<void>;
  run: (...writes: PendingWrite[]) => Promise<void>;
  sent: () => string[];
  writes: () => string[];
  bodyOf: (route: string) => unknown[];
  ids: () => string[];
  goOnline: (online: boolean) => void;
};

export const laneHarness = (): LaneHarness => {
  const harness = {} as LaneHarness;
  harness.pass = async (milliseconds: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(milliseconds);
    await settled();
  };
  harness.run = async (...writes: PendingWrite[]): Promise<void> => {
    writes.forEach((write) => harness.lane.enqueue(write));
    await settled();
  };
  harness.sent = (): string[] => harness.api.routes().filter((route) => route !== 'GET /api/articles');
  harness.writes = (): string[] => harness.sent().filter((route) => !route.startsWith('GET'));
  harness.bodyOf = (route: string): unknown[] =>
    harness.api.calls.filter((call) => call.route === route).map(({ body }) => body);
  harness.ids = (): string[] => harness.server.list()!.items.map(({ id }) => id);
  harness.goOnline = (online: boolean): void => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    harness.api = fakeApi();
    harness.api.on(LIST, { body: list(3, [item('i1'), item('i2')]) });
    harness.api.on('GET /api/stores', { body: [{ id: 's1', name: 'Lidl', aisles: ['fresh'] }] });
    harness.api.on('GET /api/articles', { body: [] });
    harness.api.on(TAKE, change(4, item('i1', { takenAt: AT, takenBy: ME })));
    harness.api.on(TAKE_2, change(5, item('i2', { takenAt: AT, takenBy: ME })));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: SessionStore, useValue: { status: signal('ready') } }],
    });
    harness.lane = TestBed.inject(WriteLane);
    harness.lists = TestBed.inject(ServerLists);
    harness.server = harness.lists.of('s1');
    void harness.lane.load();
    await settled();
    TestBed.tick();
    await settled();
    harness.api.calls.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  return harness;
};
