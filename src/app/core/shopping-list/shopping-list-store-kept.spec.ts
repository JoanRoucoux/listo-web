import { vi } from 'vitest';

import { takenBy } from '@shared/testing/list-fixtures';

import {
  ADD,
  ALEX,
  BREAD,
  EGGS,
  type KeptApp,
  LIST_A,
  MILK,
  STORES,
  TAKE,
  endKeptApp,
  keptApp,
  listOf,
} from './kept-app-harness';

const added = { body: { listId: 'la', revision: 2, item: EGGS } };
const taken = { body: { listId: 'la', revision: 2, item: { ...MILK, ...takenBy(ALEX) } } };
const NOT_FOUND = { status: 404, body: { code: 'item-not-found' } };

describe('ShoppingListStore, kept on the device', () => {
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

  it('should keep the stores, the lists and the catalogue of the member', async () => {
    await visit();

    expect(app.disk.get('m1', 'stores')).toHaveLength(2);
    expect(app.disk.get('m1', 'catalogue')).toHaveLength(1);
    expect(app.disk.get('m1', 'queue')).toEqual([]);
  });

  it('should open without network on the last known list', async () => {
    await visit();

    const offline = app.open();

    await app.shows(offline, 'Lait');
    expect(offline.store.store()?.name).toBe('Lidl');
    expect(offline.store.offline()).toBe(true);
  });

  it('should keep what is written offline through a restart, and send it once, in order', async () => {
    await visit();
    let offline = app.open();
    await app.shows(offline, 'Lait');
    offline.store.add({ articleId: 'a-eggs', quantity: 1 });
    offline.store.take('milk', true);
    await app.shows(offline, 'Lait', 'Œufs');
    const [first] = app.disk.get('m1', 'queue')!;

    offline = app.open();
    await app.shows(offline, 'Lait', 'Œufs');
    expect(offline.store.pending()).toBe(2);
    expect(app.writes()).toEqual([]);

    app.online();
    app.api.on(ADD, added);
    app.api.on(TAKE, { body: { listId: 'la', revision: 3, item: { ...MILK, ...takenBy(ALEX) } } });

    await app.settled(offline);
    expect(app.writes()).toEqual([ADD, TAKE]);
    expect(app.bodies(ADD)).toEqual([{ articleId: 'a-eggs', quantity: 1, mutationId: first!.key }]);
    expect(app.disk.get('m1', 'queue')).toEqual([]);
  });

  it('should store a write before it is sent', async () => {
    app.online();
    let release!: () => void;
    let holding = false;
    const open = app.open(() => (holding ? new Promise((resolve) => (release = resolve)) : Promise.resolve()));
    await app.shows(open, 'Lait');
    await app.later();
    app.api.on(TAKE, taken);

    holding = true;
    open.store.take('milk', true);
    await app.later();
    expect(app.disk.get('m1', 'queue')).toHaveLength(1);
    expect(app.writes()).toEqual([]);

    holding = false;
    release();
    await app.settled(open);
    expect(app.writes()).toEqual([TAKE]);
  });

  it('should not send a write dropped while it was being stored', async () => {
    app.online();
    let release!: () => void;
    let holding = false;
    const open = app.open(() => (holding ? new Promise((resolve) => (release = resolve)) : Promise.resolve()));
    await app.shows(open, 'Lait');
    await app.later();

    holding = true;
    open.store.take('milk', true);
    await app.later();
    const resume = release;
    holding = false;
    open.store.storeRemoved('a');
    resume();
    await app.later();

    expect(app.writes()).toEqual([]);
  });

  it.each([
    ['refused', { status: 500 }],
    ['about an article that is gone', NOT_FOUND],
  ])('should take out of storage a write %s', async (_case, reply) => {
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    app.api.on(TAKE, reply);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    open.store.take('milk', true);
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();

    await app.settled(open);
    expect(app.disk.get('m1', 'queue')).toEqual([]);
  });

  it('should leave the stored queue to the tab that holds the writes', async () => {
    await visit();
    app.disk.records.set('m1/queue', [{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
    vi.spyOn(window, 'navigator', 'get').mockReturnValue({
      onLine: true,
      locks: {
        request: (_name: string, _options: object, grant: (lock: null) => unknown) => Promise.resolve(grant(null)),
      },
    } as unknown as Navigator);
    const other = app.open();
    await app.shows(other, 'Lait');

    other.store.take('milk', true);
    await app.later();

    expect(other.store.pending()).toBe(1);
    expect(app.disk.get('m1', 'queue')).toEqual([{ kind: 'remove', key: 'k', itemId: 'milk', storeId: 'a' }]);
  });

  it('should drop the additions older than what the API remembers, and what followed them', async () => {
    await visit();
    const old = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const recent = new Date(Date.now() - 28 * 86_400_000).toISOString();
    const addition = (key: string, at: string): object => ({
      kind: 'add',
      key,
      itemId: `local:${key}`,
      storeId: 'a',
      request: { article: { name: key, aisle: 'fresh', unit: 'piece' }, quantity: 1 },
      at,
    });
    app.disk.records.set('m1/queue', [
      addition('old', old),
      { kind: 'change', key: 'c', itemId: 'local:old', storeId: 'a', quantity: 3 },
      addition('recent', recent),
      { kind: 'take', key: 't', itemId: 'milk', storeId: 'a', taken: true, at: old },
    ]);

    const offline = app.open();

    await app.shows(offline, 'recent', 'Lait');
    await vi.waitFor(() => expect(app.disk.get('m1', 'queue')!.map(({ key }) => key)).toEqual(['recent', 't']));
  });

  it('should say nothing about a list finished while the app was closed', async () => {
    await visit();
    const offline = app.open();
    await app.shows(offline, 'Lait');

    app.online();
    app.api.on(LIST_A, listOf([BREAD], 0, 'la2'));
    offline.store.load();

    await app.shows(offline, 'Pain');
    expect(offline.store.notice()).toBeUndefined();
  });

  it('should still say that a list was finished while the app is open', async () => {
    await visit();
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    await app.later();

    app.api.on(LIST_A, listOf([BREAD], 0, 'la2'));
    open.store.load();

    await app.shows(open, 'Pain');
    expect(open.store.notice()).toBe('finished');
  });

  it('should say so when the list finished while closed drops a waiting write', async () => {
    await visit();
    const offline = app.open();
    await app.shows(offline, 'Lait');
    offline.store.take('milk', true);
    await app.later();
    const reopened = app.open();
    await app.shows(reopened, 'Lait');

    app.online();
    app.api.on(TAKE, NOT_FOUND);
    app.api.on(LIST_A, listOf([BREAD], 0, 'la2'));

    await app.settled(reopened);
    await app.shows(reopened, 'Pain');
    expect(reopened.store.notice()).toBe('finished');
  });

  it('should not bring the old list back once the new one is there', async () => {
    await visit();
    app.online([MILK, BREAD]);
    app.api.on(LIST_A, listOf([MILK, BREAD], 7));
    const open = app.open();

    await app.shows(open, 'Lait', 'Pain');
    await app.later();

    expect(app.disk.get('m1', 'lists')!['a']!.list.revision).toBe(7);
    expect(open.store.notice()).toBeUndefined();
  });

  it('should still know the line it added after a restart between the addition and its change', async () => {
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    await app.later();
    app.api.on(ADD, added);
    app.api.on('PATCH /api/list/items/eggs', 'offline');
    const release = app.api.hold(ADD);
    open.store.add({ articleId: 'a-eggs', quantity: 1 });
    await app.shows(open, 'Lait', 'Œufs');
    const shownId = open.store.list()!.items.at(-1)!.id;
    open.store.change(shownId, 4);
    release(added);
    await vi.waitFor(() => expect(app.disk.get('m1', 'queue')!.map(({ kind }) => kind)).toEqual(['change']));
    app.close();
    app.offline();
    app.api.calls.length = 0;

    const reopened = app.open();
    await app.shows(reopened, 'Lait', 'Œufs');
    expect(reopened.store.list()!.items.at(-1)).toMatchObject({ id: shownId, quantity: 4 });
    app.online([MILK, EGGS]);
    app.api.on('PATCH /api/list/items/eggs', {
      body: { listId: 'la', revision: 3, item: { ...EGGS, quantity: 4 } },
    });

    await app.settled(reopened);
    expect(app.writes()).toEqual(['PATCH /api/list/items/eggs']);
  });

  it('should send an addition made before the stores were known after a restart', async () => {
    app.online();
    app.api.on(STORES, 'offline');
    app.api.on(ADD, 'offline');
    const open = app.open();
    await app.later();
    open.store.add({ articleId: 'a-eggs', quantity: 1 });
    await vi.waitFor(() => expect(app.disk.get('m1', 'queue')).toHaveLength(1));

    const reopened = app.open();
    app.online();
    app.api.on(ADD, added);
    reopened.store.load();

    await app.settled(reopened);
    await vi.waitFor(() => expect(app.writes()).toContain(ADD));
  });

  it('should keep the stored list of a store never shown since the restart', async () => {
    await visit();
    app.online();
    const open = app.open();
    await app.shows(open, 'Lait');
    open.store.select('b');
    await app.shows(open, 'Pain');
    app.close();
    app.offline();

    const offline = app.open();
    await app.shows(offline, 'Pain');
    offline.store.select('a');

    await app.shows(offline, 'Lait');
  });
});
