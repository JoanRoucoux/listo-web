import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { DeviceOwner } from '@core/storage/device-owner';

import { CurrentStore } from './current-store';
import { A, BREAD, type KeptApp, MILK, SAM, endKeptApp, keptApp } from './kept-app-harness';
import { ServerLists } from './server-lists';

describe('ShoppingListStore, kept on the device, and whose it is', () => {
  let app: KeptApp;

  beforeEach(() => {
    app = keptApp();
  });

  afterEach(() => {
    endKeptApp(app);
    vi.restoreAllMocks();
  });

  it('should keep nothing of a member under the name of the next one, even before the screen clears', async () => {
    app.online([MILK, BREAD]);
    const open = app.open();
    await app.shows(open, 'Lait', 'Pain');
    await app.later();

    TestBed.inject(DeviceOwner).claim({ member: SAM });
    open.store.take('milk', true);
    open.store.storeChanged(A);
    open.store.storeRemoved('b');

    expect([...app.disk.records.keys()]).toEqual(['session']);
  });

  it('should keep the lists of the next member even when one was looked at in between', async () => {
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    await app.later();
    const lists = TestBed.inject(ServerLists);

    lists.clear();
    lists.of('a');
    TestBed.inject(DeviceOwner).claim({ member: SAM });
    await lists.read(() => undefined);

    expect(app.disk.get('m2', 'lists')?.['a']?.list.items).toHaveLength(1);
  });

  it('should keep the stores already read over the ones restored', async () => {
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');

    TestBed.inject(CurrentStore).restore([]);

    expect(open.store.stores()).toHaveLength(2);
  });

  it('should restore the waiting writes even when another record cannot be restored', async () => {
    app.offline();
    app.disk.records.set('session', { member: { id: 'm1', firstName: 'Alex' } });
    app.disk.records.set('m1/lists', { a: null });
    app.disk.records.set('m1/queue', [{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
    localStorage.setItem('listo.store', 'a');

    const open = app.open();

    await vi.waitFor(() => expect(open.store.pending()).toBe(1));
    open.store.take('bread', true);
    expect(app.disk.get('m1', 'queue')).toHaveLength(2);
  });
});
