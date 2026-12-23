import { vi } from 'vitest';

import type { ShoppingList } from '@core/api-client/listoAPI.schemas';
import type { KeptList } from '@core/storage/device-storage';

import { listItem, shoppingList } from '@shared/testing/list-fixtures';

import { ServerList } from './server-list';

const MILK = listItem('milk', { name: 'Lait' });

const listOf = (items: object[], revision: number): ShoppingList =>
  shoppingList(items, { id: 'la', revision }) as ShoppingList;

const create = (): { list: ServerList; finished: ReturnType<typeof vi.fn> } => {
  const finished = vi.fn();
  const list = new ServerList({
    storeId: 'a',
    listService: {} as never,
    updateHold: {} as never,
    finishedElsewhere: finished,
    changed: vi.fn(),
  });
  return { list, finished };
};

const kept = (over: Partial<KeptList> = {}): KeptList => ({
  list: listOf([MILK], 9),
  retired: [],
  aliases: [],
  merged: [],
  ...over,
});

describe('ServerList, restored from the device', () => {
  it('should take a lower revision from the server until it has been confirmed', () => {
    const { list } = create();
    list.restore(kept(), new Set());

    list.adopt(listOf([], 2));

    expect(list.kept()?.list.revision).toBe(2);
    list.adopt(listOf([MILK], 1));
    expect(list.kept()?.list.revision).toBe(2);
  });

  it('should still take a lower revision after an older event of the same list', () => {
    const { list } = create();
    list.restore(kept(), new Set());

    list.receive({ listId: 'la', revision: 3 });
    list.adopt(listOf([], 3));

    expect(list.kept()?.list.revision).toBe(3);
  });

  it('should forget the names of lines that are gone and that nothing waits for', () => {
    const { list } = create();

    list.restore(
      kept({
        aliases: [
          ['milk', 'local:milk'],
          ['old', 'local:old'],
          ['late', 'local:late'],
        ],
        merged: [
          ['local:a', 'milk'],
          ['local:b', 'old'],
          ['local:late', 'gone'],
        ],
      }),
      new Set(['local:late']),
    );

    expect(list.kept()?.aliases).toEqual([
      ['milk', 'local:milk'],
      ['late', 'local:late'],
    ]);
    expect(list.kept()?.merged).toEqual([
      ['local:a', 'milk'],
      ['local:late', 'gone'],
    ]);
  });
});
