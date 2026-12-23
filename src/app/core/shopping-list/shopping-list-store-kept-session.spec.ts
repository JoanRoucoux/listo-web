import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import {
  ALEX,
  ARTICLES,
  BREAD,
  type KeptApp,
  LIST_A,
  MILK,
  SAM,
  SESSION,
  TAKE,
  endKeptApp,
  keptApp,
  signedIn,
} from './kept-app-harness';

describe('ShoppingListStore, kept on the device, and the session', () => {
  let app: KeptApp;

  const visit = async (items: object[] = [MILK]): Promise<void> => {
    app.online(items);
    const first = app.open();
    await vi.waitFor(() => expect(app.disk.get('m1', 'lists')?.['a']?.list.items).toHaveLength(items.length));
    await app.later();
    expect(first.store.pending()).toBe(0);
    app.close();
    app.offline();
    app.api.calls.length = 0;
  };

  beforeEach(() => {
    app = keptApp();
  });

  afterEach(() => {
    endKeptApp(app);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should send, read and hear nothing until the session is confirmed', async () => {
    await visit();
    const streams = app.streams.all.length;
    app.disk.records.set('m1/queue', [{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
    app.online();
    app.api.hold(SESSION);
    const open = app.open();

    await app.shows(open);
    open.store.add({ articleId: 'a-eggs', quantity: 1 });
    await open.store.load();
    await expect(open.store.refreshStores()).resolves.toBe(false);
    await app.later();

    expect(app.api.routes()).toEqual([SESSION]);
    expect(app.streams.all).toHaveLength(streams);
    expect(open.store.offline()).toBe(true);
    expect(app.disk.get('m1', 'queue')).toHaveLength(2);
  });

  it('should show, send and leave nothing of a member once another one is signed in', async () => {
    await visit();
    app.disk.records.set('m1/queue', [{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
    app.online([BREAD]);
    const release = app.api.hold(SESSION);
    const open = app.open();
    await app.shows(open);

    release(signedIn(SAM));

    await app.shows(open, 'Pain');
    expect(open.store.pending()).toBe(0);
    expect(app.writes()).toEqual([]);
    expect(app.disk.session()?.member).toEqual(SAM);
    expect(app.disk.records.has('m1/queue')).toBe(false);
  });

  it.each([
    ['refused', { status: 401 }],
    ['without a household', { body: { state: 'without-household', member: ALEX } }],
  ])('should show and leave nothing once the session is %s', async (_case, reply) => {
    await visit();
    app.disk.records.set('m1/queue', [{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
    const release = app.api.hold(SESSION);
    const open = app.open();
    await app.shows(open);

    release(reply);

    await vi.waitFor(() => expect(open.store.list()).toBeUndefined());
    await app.later();
    expect(open.store.pending()).toBe(0);
    expect(app.disk.records.size).toBe(0);
    expect(app.writes()).toEqual([]);
  });

  it('should keep nothing written after the session ended', async () => {
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    await app.later();
    app.api.on(TAKE, 'offline');
    open.store.take('milk', true);
    app.api.on(SESSION, { status: 401 });

    await open.session.refresh();
    TestBed.tick();
    await app.later();

    expect(app.disk.records.size).toBe(0);
  });

  it.each([
    ['nonsense', { 'm1/stores': 'x', 'm1/lists': 7, 'm1/catalogue': {}, 'm1/queue': 'x' }],
    ['lists and writes of another shape', { 'm1/lists': { a: {} }, 'm1/queue': [null, 3, {}] }],
    ['a list that breaks the restore', { 'm1/lists': { a: null } }],
  ])('should work as without storage on %s', async (_case, records) => {
    app.online();
    app.disk.records.set('session', { member: ALEX });
    Object.entries(records).forEach(([key, value]) => app.disk.records.set(key, value));

    const open = app.open();

    await app.shows(open, 'Lait');
    expect(open.store.pending()).toBe(0);
    expect(app.api.routes()).toContain(ARTICLES);
    expect(app.api.routes()).toContain(LIST_A);
  });
});
