import { vi } from 'vitest';

import { fakeIndexedDb } from '@shared/testing/fake-indexed-db';

import { BREAD, type KeptApp, MILK, TAKE, endKeptApp, keptApp } from './kept-app-harness';

describe('ShoppingListStore, when the device closes its storage', () => {
  let app: KeptApp;
  let db: ReturnType<typeof fakeIndexedDb>;

  const queue = (): unknown[] => (db.records.get('m1/queue') as { value: unknown[] } | undefined)?.value ?? [];

  const visit = async (): Promise<void> => {
    app.online([MILK, BREAD]);
    const first = app.open();
    await app.shows(first, 'Lait', 'Pain');
    await vi.waitFor(() => expect(db.records.has('m1/lists')).toBe(true));
    app.close();
    app.offline();
  };

  beforeEach(() => {
    db = fakeIndexedDb();
    vi.stubGlobal('indexedDB', db.factory);
    app = keptApp('device');
  });

  afterEach(() => {
    endKeptApp(app);
    vi.restoreAllMocks();
  });

  it('should lose no write of an app that was closed to the network', async () => {
    await visit();
    const open = app.open();
    await app.shows(open, 'Lait', 'Pain');
    open.store.take('milk', true);
    await vi.waitFor(() => expect(queue()).toHaveLength(1));

    db.interrupt('close');
    document.dispatchEvent(new Event('visibilitychange'));
    await app.later();
    await app.later();

    expect(open.store.pending()).toBe(1);
    expect(open.store.list()?.items).toHaveLength(2);
    expect(queue()).toHaveLength(1);
  });

  it('should send again at the next launch nothing that was already sent', async () => {
    await visit();
    const open = app.open();
    await app.shows(open, 'Lait', 'Pain');
    open.store.take('milk', true);
    await vi.waitFor(() => expect(queue()).toHaveLength(1));

    db.interrupt('close');
    app.online([MILK, BREAD]);
    app.api.on(TAKE, { body: { listId: 'la', revision: 2, item: { ...MILK, takenAt: '2026-12-23T10:00:00Z' } } });
    await app.settled(open);

    await vi.waitFor(() => expect(queue()).toEqual([]));
  });
});
