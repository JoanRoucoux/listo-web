import type { Article, Author, ItemAddition, ListEvent, ListItem } from '@core/api-client/listoAPI.schemas';
import { foldName } from '@core/catalogue/article-search';

export const ALEX: Author = { id: 'm1', firstName: 'Alex' };
export const SAM: Author = { id: 'm2', firstName: 'Sam' };

export type Answer = { status: number; body: unknown };

export type Draw = { next: () => number; int: (most: number) => number; pick: <T>(values: readonly T[]) => T };

export const drawOf = (seed: number): Draw => {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const int = (most: number): number => Math.floor(next() * most);

  return { next, int, pick: (values) => values[int(values.length)]! };
};

const NAMES = ['Lait', 'Pain', 'Riz', 'Oeufs', 'Beurre', 'Pommes'];

const articleOf = (name: string, index: number): Article => ({
  id: `art${index}`,
  name,
  aisle: 'fresh',
  unit: 'piece',
  usualQuantity: 1,
  uses: 0,
});

export const STORE_IDS = ['s1', 's2'] as const;

export type Household = {
  add: (author: Author, addition: ItemAddition, storeId: string) => Answer;
  take: (author: Author, id: string, taken: boolean) => Answer;
  change: (author: Author, id: string, quantity: number) => Answer;
  remove: (author: Author, id: string) => Answer;
  finish: (author: Author, listId: string, forgotten: readonly string[]) => Answer;
  snapshot: (storeId: string) => Answer;
  stores: () => Answer;
  applied: ReadonlyMap<string, number>;
  refused: ReadonlySet<string>;
  addSeveral: (author: Author, storeId: string, articleIds: readonly string[]) => void;
  recipesChanged: (author: Author) => void;
  removeStore: (author: Author, storeId: string) => void;
  live: () => string[];
  listeners: ((event: ListEvent) => void)[];
  items: (storeId: string) => ListItem[];
  listId: (storeId: string) => string;
  articles: () => Article[];
};

type List = {
  id: string;
  revision: number;
  first: boolean;
  items: ListItem[];
  startedAt: string | undefined;
};

export const fakeHousehold = (size: number): Household => {
  let articles = NAMES.slice(0, size).map(articleOf);
  const lists = new Map<string, List>();
  const homes = new Map<string, string>();
  let live: string[] = [];
  let opened = 0;
  const open = (storeId: string, first: boolean): void => {
    opened += 1;
    live = [...live, storeId];
    lists.set(storeId, { id: `${storeId}-l0`, revision: 0, first, items: [], startedAt: undefined });
    homes.set(`${storeId}-l0`, storeId);
  };
  STORE_IDS.forEach((storeId) => open(storeId, true));
  const refused = new Set<string>();
  let lines = 0;
  let finished = 0;
  const mutations = new Map<string, string>();
  const applied = new Map<string, number>();
  const listeners: ((event: ListEvent) => void)[] = [];

  const now = (): string => new Date().toISOString();
  const problem = (status: number, code: string): Answer => ({ status, body: { code, status } });
  const listOf = (storeId: string): List => lists.get(storeId)!;
  const answer = (storeId: string, item?: ListItem): Answer => {
    const { id: listId, revision, startedAt } = listOf(storeId);
    return { status: 200, body: structuredClone({ listId, revision, startedAt, item }) };
  };
  const snapshot = (storeId: string): Answer =>
    live.includes(storeId) ? { status: 200, body: structuredClone(listOf(storeId)) } : problem(404, 'store-not-found');
  const stores = (): Answer => ({
    status: 200,
    body: live.map((id) => ({
      id,
      name: id,
      aisles: ['fresh'],
      left: listOf(id).items.filter(({ takenAt }) => !takenAt).length,
    })),
  });

  const announce = (type: ListEvent['type'], storeId: string, author: Author, extra: Partial<ListEvent>): void => {
    const { id: listId, revision, startedAt } = listOf(storeId);
    const event = structuredClone({ type, storeId, listId, revision, startedAt, author, ...extra });
    listeners.forEach((hear) => hear(event));
  };
  const changed = (type: ListEvent['type'], storeId: string, author: Author, extra: Partial<ListEvent>): void => {
    const list = listOf(storeId);
    list.revision += 1;
    list.startedAt = list.items.some(({ takenAt }) => takenAt) ? (list.startedAt ?? now()) : undefined;
    announce(type, storeId, author, extra);
  };

  const add = (author: Author, { mutationId, articleId, article, quantity }: ItemAddition, storeId: string): Answer => {
    if (!live.includes(storeId)) {
      refused.add(mutationId);
      return problem(404, 'store-not-found');
    }
    const list = listOf(storeId);
    const known = mutations.get(mutationId);
    if (known) {
      return answer(
        storeId,
        list.items.find((item) => item.articleId === known),
      );
    }
    if (article && articles.some(({ name }) => foldName(name) === foldName(article.name))) {
      return problem(409, 'article-exists');
    }
    const found = article
      ? {
          ...articleOf(article.name, articles.length),
          aisle: article.aisle,
          unit: article.unit,
          ...(article.unit === 'pack' && { packWord: article.packWord ?? 'paquet' }),
        }
      : articles.find(({ id }) => id === articleId)!;
    if (article) {
      articles = [...articles, found];
    }
    mutations.set(mutationId, found.id);
    if (author === ALEX) {
      applied.set(mutationId, (applied.get(mutationId) ?? 0) + 1);
    }
    let item = list.items.find((other) => other.articleId === found.id);
    if (!item) {
      const { id, name, aisle, unit, packWord } = found;
      lines += 1;
      item = { id: `it${lines}`, articleId: id, name, aisle, unit, quantity, addedBy: author, addedAt: now() };
      Object.assign(item, packWord && { packWord });
      list.items.push(item);
      homes.set(item.id, storeId);
    } else if (item.takenAt) {
      Object.assign(item, { quantity, addedBy: author, addedAt: now(), takenAt: undefined, takenBy: undefined });
    } else {
      item.quantity += quantity;
    }
    changed('item-added', storeId, author, { item, mutationId });
    return answer(storeId, item);
  };

  const addSeveral = (author: Author, storeId: string, articleIds: readonly string[]): void => {
    const list = listOf(storeId);
    for (const articleId of articleIds) {
      let item = list.items.find((other) => other.articleId === articleId);
      if (!item) {
        const { id, name, aisle, unit } = articles.find((article) => article.id === articleId)!;
        lines += 1;
        item = { id: `it${lines}`, articleId: id, name, aisle, unit, quantity: 1, addedBy: author, addedAt: now() };
        list.items.push(item);
        homes.set(item.id, storeId);
      } else if (item.takenAt) {
        Object.assign(item, { quantity: 1, addedBy: author, addedAt: now(), takenAt: undefined, takenBy: undefined });
      } else {
        item.quantity += 1;
      }
    }
    changed('list-changed', storeId, author, {});
  };

  const recipesChanged = (author: Author): void => {
    listeners.forEach((hear) => hear({ type: 'recipes-changed', author }));
  };

  const onLine = (id: string, act: (storeId: string, item: ListItem) => void): Answer => {
    const storeId = homes.get(id)!;
    const item = listOf(storeId).items.find((other) => other.id === id);
    if (!item || !live.includes(storeId)) {
      return problem(404, 'item-not-found');
    }
    act(storeId, item);
    return answer(storeId, item);
  };

  const take = (author: Author, id: string, taken: boolean): Answer =>
    onLine(id, (storeId, item) => {
      if (taken !== !!item.takenAt) {
        Object.assign(item, { takenAt: taken ? now() : undefined, takenBy: taken ? author : undefined });
        changed(taken ? 'item-taken' : 'item-changed', storeId, author, { item });
      }
    });

  const change = (author: Author, id: string, quantity: number): Answer =>
    onLine(id, (storeId, item) => {
      if (item.quantity !== quantity) {
        item.quantity = quantity;
        changed('item-changed', storeId, author, { item });
      }
    });

  const remove = (author: Author, id: string): Answer => {
    const storeId = homes.get(id)!;
    if (!live.includes(storeId)) {
      return answer(live[0]!);
    }
    const list = listOf(storeId);
    if (list.items.some((item) => item.id === id)) {
      list.items = list.items.filter((item) => item.id !== id);
      changed('item-removed', storeId, author, { itemId: id });
    }
    return answer(storeId);
  };

  const finish = (author: Author, listId: string, forgotten: readonly string[]): Answer => {
    const storeId = homes.get(listId)!;
    const list = listOf(storeId);
    if (live.includes(storeId) && listId === list.id) {
      list.revision += 1;
      announce('list-finished', storeId, author, {});
      finished += 1;
      const id = `${storeId}-l${finished}`;
      const items = list.items.filter((item) => !item.takenAt && !forgotten.includes(item.id));
      lists.set(storeId, { id, revision: 0, first: false, items, startedAt: undefined });
      homes.set(id, storeId);
    }
    return snapshot(storeId);
  };

  const removeStore = (author: Author, storeId: string): void => {
    live = live.filter((id) => id !== storeId);
    const next = `s${opened + 1}`;
    open(next, false);
    announce('store-changed', storeId, author, {});
    announce('store-changed', next, author, {});
  };

  return {
    addSeveral,
    recipesChanged,
    removeStore,
    refused,
    live: (): string[] => live,
    add,
    take,
    change,
    remove,
    finish,
    snapshot,
    stores,
    applied,
    listeners,
    items: (storeId): ListItem[] => listOf(storeId).items,
    listId: (storeId): string => listOf(storeId).id,
    articles: (): Article[] => structuredClone(articles),
  };
};
