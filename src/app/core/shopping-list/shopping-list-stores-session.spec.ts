import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { listItem } from '@shared/testing/list-fixtures';

import { STORE_KEY } from './current-store';
import {
  A,
  ADD_A,
  B,
  BREAD,
  LIST_A,
  STORES,
  type TwoStores,
  endTwoStores,
  listA,
  twoStores,
} from './two-stores-harness';

describe('ShoppingListStore, the stores and the session', () => {
  let status: TwoStores['status'];
  let api: TwoStores['api'];
  let store: TwoStores['store'];
  let settled: TwoStores['settled'];
  let later: TwoStores['later'];
  let shows: TwoStores['shows'];
  let start: TwoStores['start'];
  let ready: TwoStores['ready'];

  beforeEach(() => {
    ({ status, api, store, settled, later, shows, start, ready } = twoStores());
  });

  afterEach(endTwoStores);

  it('should keep the chosen store while the session is unknown, and drop it with the session', async () => {
    localStorage.setItem(STORE_KEY, 'b');
    status.set('loading');
    start();
    expect(localStorage.getItem(STORE_KEY)).toBe('b');
    status.set('ready');
    TestBed.tick();
    await shows('Pain');

    status.set('signed-out');
    TestBed.tick();

    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    expect(store().stores()).toEqual([]);
    expect(store().list()).toBeUndefined();
  });

  it('should drop counts that the session outlived', async () => {
    await ready();
    const release = api.hold(STORES);
    const asked = store().refreshStores();
    status.set('signed-out');
    TestBed.tick();

    release({ body: [A] });
    await asked;

    expect(store().stores()).toEqual([]);
  });

  it('should keep a write made before any store is known until there is one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    api.on(STORES, 'offline', { body: [A, B] });
    api.on(ADD_A, { body: { listId: 'la', revision: 2, item: listItem('eggs', { name: 'Œufs' }) } });
    store();

    store().add({ articleId: 'a-eggs', quantity: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(store().offline()).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();

    await settled();
    expect(api.routes()).toContain(ADD_A);
  });

  it.each([
    ['answer', listA(5, [BREAD])],
    ['failure', 'offline' as const],
  ])('should drop the %s of a list asked before the session ended', async (_case, reply) => {
    localStorage.setItem(STORE_KEY, 'a');
    const release = api.hold(LIST_A);
    start();
    await vi.waitFor(() => expect(store().stores()).toHaveLength(2));

    status.set('signed-out');
    TestBed.tick();
    release(reply);
    await later();

    expect(store().list()).toBeUndefined();
    expect(store().failure()).toBe(false);
  });

  it('should send a write once the read it waited behind has told the store', async () => {
    api.on(ADD_A, { body: { listId: 'la', revision: 2, item: listItem('eggs', { name: 'Œufs' }) } });
    const release = api.hold(STORES);
    start();

    store().add({ articleId: 'a-eggs', quantity: 1 });
    release({ body: [A, B] });

    await settled();
    expect(api.routes()).toContain(ADD_A);
  });

  it.each([
    ['come', { body: [A, B] }],
    ['do not come', 'offline' as const],
  ])('should drop a write without a store when the session ends and the stores %s', async (_case, reply) => {
    const release = api.hold(STORES);
    store();
    store().add({ articleId: 'a-eggs', quantity: 1 });
    await later();

    status.set('signed-out');
    TestBed.tick();
    release(reply);
    await later();

    expect(store().pending()).toBe(0);
    expect(api.routes()).not.toContain(ADD_A);
  });
});
