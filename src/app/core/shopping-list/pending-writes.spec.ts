import type { Article, ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';

import { type PendingWrite, additionOf, project, withoutDependents } from './pending-writes';

const ME = { id: 'm1', firstName: 'Alex' };
const SAM = { id: 'm2', firstName: 'Sam' };
const AT = '2026-12-22T10:00:00Z';

const item = (id: string, overrides: Partial<ListItem> = {}): ListItem => ({
  id,
  articleId: `a-${id}`,
  name: id,
  aisle: 'fresh',
  unit: 'piece',
  quantity: 2,
  addedBy: SAM,
  addedAt: '2026-12-22T08:00:00Z',
  ...overrides,
});

const TAKEN = { takenBy: SAM, takenAt: '2026-12-22T09:00:00Z' };

const list = (items: ListItem[], overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: 'l1',
  revision: 3,
  first: false,
  items,
  ...overrides,
});

const ARTICLES: Article[] = [
  { id: 'a-milk', name: 'Lait', aisle: 'fresh', unit: 'volume', usualQuantity: 100, uses: 1 },
  { id: 'a-mint', name: 'Menthe', aisle: 'fresh', unit: 'pack', packWord: 'botte', usualQuantity: 1, uses: 0 },
];

const add = (key: string, articleId: string, quantity = 1): PendingWrite => ({
  kind: 'add',
  key,
  itemId: `local:${key}`,
  request: { articleId, quantity },
  at: AT,
});
const create = (key: string, name: string, unit: 'piece' | 'pack' = 'piece'): PendingWrite => ({
  kind: 'add',
  key,
  itemId: `local:${key}`,
  request: { article: { name, aisle: 'grocery', unit }, quantity: 1 },
  at: AT,
});
const change = (itemId: string, quantity: number): PendingWrite => ({ kind: 'change', key: 'c', itemId, quantity });
const remove = (itemId: string): PendingWrite => ({ kind: 'remove', key: 'r', itemId });
const take = (itemId: string, taken = true): PendingWrite => ({ kind: 'take', key: 't', itemId, taken, at: AT });

const shown = (base: ShoppingList, ...writes: PendingWrite[]): ShoppingList => project(base, writes, ME, ARTICLES);

describe('project', () => {
  it('should keep the recipes of a line added to, and drop them when it comes back from the trolley', () => {
    const waiting = shown(list([item('i1', { recipeIds: ['curry'] })]), add('k1', 'a-i1', 1));
    const back = shown(list([item('i1', { ...TAKEN, recipeIds: ['curry'] })]), add('k1', 'a-i1', 1));
    const changed = shown(list([item('i1', { quantity: 3, recipeIds: ['curry'] })]), change('i1', 2));

    expect(waiting.items[0]!.recipeIds).toEqual(['curry']);
    expect(back.items[0]!.recipeIds).toBeUndefined();
    expect(changed.items[0]!.recipeIds).toEqual(['curry']);
  });

  it('should show the server list when nothing waits', () => {
    const base = list([item('i1')]);

    expect(shown(base)).toEqual(base);
  });

  it('should add a line for an article that is not on the list', () => {
    const result = shown(list([item('i1')]), add('k1', 'a-milk', 150));

    expect(result.items).toEqual([
      item('i1'),
      {
        id: 'local:k1',
        articleId: 'a-milk',
        name: 'Lait',
        aisle: 'fresh',
        unit: 'volume',
        packWord: undefined,
        quantity: 150,
        addedBy: ME,
        addedAt: AT,
      },
    ]);
    expect(result.startedAt).toBeUndefined();
  });

  it('should ask again for a local article with its word, when it has one', () => {
    const local = { articleId: 'local:k1', name: 'Ail', aisle: 'fresh', unit: 'pack', quantity: 2 } as ListItem;

    expect(additionOf({ ...local, packWord: 'tête' })).toEqual({
      article: { name: 'Ail', aisle: 'fresh', unit: 'pack', packWord: 'tête' },
      quantity: 2,
    });
    expect(additionOf(local)).toEqual({ article: { name: 'Ail', aisle: 'fresh', unit: 'pack' }, quantity: 2 });
  });

  it('should carry the pack word of the article, and give a new pack article its usual one', () => {
    const words = shown(list([]), add('k1', 'a-mint'), create('k2', 'Riz', 'pack'), create('k3', 'Sel')).items.map(
      ({ packWord }) => packWord,
    );

    expect(words).toEqual(['botte', 'paquet', undefined]);
  });

  it('should ignore an addition of an article it does not know', () => {
    expect(shown(list([]), add('k1', 'a-unknown')).items).toEqual([]);
  });

  it('should sum an addition with the line of the article, and cap it', () => {
    const base = list([item('i1')]);

    expect(shown(base, add('k1', 'a-i1', 3)).items).toEqual([item('i1', { quantity: 5 })]);
    expect(shown(base, add('k1', 'a-i1', 99_999)).items[0]?.quantity).toBe(99_999);
  });

  it('should find the line of a new article by its folded name', () => {
    const result = shown(list([item('i1', { name: 'Crème' })]), create('k1', 'creme'));

    expect(result.items).toEqual([item('i1', { name: 'Crème', quantity: 3 })]);
  });

  it('should sum two additions of an article that was not there', () => {
    const result = shown(list([]), add('k1', 'a-milk', 100), add('k2', 'a-milk', 50));

    expect(result.items.map(({ id, quantity }) => [id, quantity])).toEqual([['local:k1', 150]]);
  });

  it('should bring a line back from the trolley with the new quantity only, and end the shopping', () => {
    const base = list([item('i1', TAKEN)], { startedAt: TAKEN.takenAt });

    const result = shown(base, add('k1', 'a-i1', 1));

    expect(result.items).toEqual([item('i1', { quantity: 1, addedBy: ME, addedAt: AT })]);
    expect(result.startedAt).toBeUndefined();
  });

  it('should change a quantity and remove a line', () => {
    const base = list([item('i1'), item('i2')]);

    expect(shown(base, change('i1', 7)).items[0]?.quantity).toBe(7);
    expect(shown(base, remove('i1')).items).toEqual([item('i2')]);
  });

  it('should start the shopping at the first take', () => {
    const result = shown(list([item('i1'), item('i2')]), take('i1'));

    expect(result.items[0]).toEqual(item('i1', { takenBy: ME, takenAt: AT }));
    expect(result.startedAt).toBe(AT);
  });

  it('should keep the start of a shopping already going, and what the server says of a line already taken', () => {
    const base = list([item('i1', TAKEN), item('i2')], { startedAt: TAKEN.takenAt });

    expect(shown(base, take('i2')).startedAt).toBe(TAKEN.takenAt);
    expect(shown(base, take('i1')).items[0]).toEqual(item('i1', TAKEN));
  });

  it('should end the shopping when the last line is put back or removed', () => {
    const base = list([item('i1', TAKEN)], { startedAt: TAKEN.takenAt });

    expect(shown(base, take('i1', false))).toEqual(list([item('i1')], { startedAt: undefined }));
    expect(shown(base, remove('i1')).startedAt).toBeUndefined();
  });

  it('should apply a take and a change to a line that only the phone has', () => {
    const result = shown(list([]), add('k1', 'a-milk', 100), take('local:k1'), change('local:k1', 50));

    expect(result.items[0]).toMatchObject({ id: 'local:k1', quantity: 50, takenBy: ME, takenAt: AT });
  });

  it('should undo a removal with a new line', () => {
    const result = shown(list([item('i1', { articleId: 'a-milk' })]), remove('i1'), add('k1', 'a-milk', 2));

    expect(result.items.map(({ id }) => id)).toEqual(['local:k1']);
  });

  it('should put back a line taken then put back', () => {
    const base = list([item('i1')]);

    expect(shown(base, take('i1'), take('i1', false))).toEqual({ ...base, startedAt: undefined });
  });

  it('should keep the writes on a local line once the article reaches the server list otherwise', () => {
    const base = list([item('i1', { articleId: 'a-milk', quantity: 100 })]);

    const result = shown(base, add('k1', 'a-milk', 50), change('local:k1', 30));

    expect(result.items.map(({ id, quantity }) => [id, quantity])).toEqual([['i1', 30]]);
  });

  it('should ignore a write on a line that is gone', () => {
    const base = list([item('i1')]);

    expect(shown(base, change('gone', 2), take('gone'), remove('gone'))).toEqual({ ...base, startedAt: undefined });
  });
});

describe('project, lines the catalogue does not tell apart', () => {
  it('should count once an article added by name then by id', () => {
    const { items } = project(list([]), [create('k1', 'Lait'), add('k2', 'a-milk', 2)], ME, ARTICLES);

    expect(items.map(({ name, quantity }) => [name, quantity])).toEqual([['Lait', 3]]);
  });

  it('should show a line put back whose article the catalogue does not know', () => {
    const from = item('x', { articleId: 'a-new', name: 'Riz' });
    const write: PendingWrite = {
      kind: 'add',
      key: 'k',
      itemId: 'local:k',
      request: { articleId: 'a-new', quantity: 3 },
      at: AT,
      from,
    };

    const { items } = project(list([]), [write], ME, ARTICLES);

    expect(items).toMatchObject([{ articleId: 'a-new', name: 'Riz', quantity: 3 }]);
  });
});

describe('withoutDependents, with two stores', () => {
  const addition = (key: string, storeId: string): PendingWrite => ({
    kind: 'add',
    key,
    itemId: `local:${key}`,
    storeId,
    request: { articleId: 'milk', quantity: 1 },
    at: AT,
  });
  const tick: PendingWrite = { kind: 'take', key: 't', itemId: 'local:one', storeId: 'a', taken: true, at: AT };

  it('should not give the dependents of a dropped addition to the same article of another store', () => {
    const first = addition('one', 'a');
    const elsewhere = addition('two', 'b');

    expect(withoutDependents([first, tick, elsewhere], first)).toEqual([first, elsewhere]);
  });
});
