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

export type Household = {
  add: (author: Author, addition: ItemAddition) => Answer;
  take: (author: Author, id: string, taken: boolean) => Answer;
  change: (author: Author, id: string, quantity: number) => Answer;
  remove: (author: Author, id: string) => Answer;
  finish: (author: Author, listId: string, forgotten: readonly string[]) => Answer;
  snapshot: () => Answer;
  applied: ReadonlyMap<string, number>;
  listeners: ((event: ListEvent) => void)[];
  items: () => ListItem[];
  listId: () => string;
  articles: () => Article[];
};

export const fakeHousehold = (size: number): Household => {
  let articles = NAMES.slice(0, size).map(articleOf);
  let list = {
    id: 'l0',
    revision: 0,
    first: true,
    items: [] as ListItem[],
    startedAt: undefined as string | undefined,
  };
  let lines = 0;
  let lists = 0;
  const mutations = new Map<string, string>();
  const applied = new Map<string, number>();
  const listeners: ((event: ListEvent) => void)[] = [];

  const now = (): string => new Date().toISOString();
  const line = (id: string): ListItem | undefined => list.items.find((item) => item.id === id);
  const problem = (status: number, code: string): Answer => ({ status, body: { code, status } });
  const answer = (item?: ListItem): Answer => ({
    status: 200,
    body: structuredClone({ listId: list.id, revision: list.revision, startedAt: list.startedAt, item }),
  });
  const snapshot = (): Answer => ({ status: 200, body: structuredClone(list) });

  const announce = (type: ListEvent['type'], author: Author, extra: Partial<ListEvent> = {}): void => {
    const { id: listId, revision, startedAt } = list;
    const event = structuredClone({ type, listId, revision, startedAt, author, ...extra });
    listeners.forEach((hear) => hear(event));
  };
  const changed = (type: ListEvent['type'], author: Author, extra: Partial<ListEvent>): void => {
    list.revision += 1;
    list.startedAt = list.items.some(({ takenAt }) => takenAt) ? (list.startedAt ?? now()) : undefined;
    announce(type, author, extra);
  };

  const add = (author: Author, { mutationId, articleId, article, quantity }: ItemAddition): Answer => {
    const known = mutations.get(mutationId);
    if (known) {
      return answer(list.items.find((item) => item.articleId === known));
    }
    if (article && articles.some(({ name }) => foldName(name) === foldName(article.name))) {
      return problem(409, 'article-exists');
    }
    const found = article
      ? { ...articleOf(article.name, articles.length), aisle: article.aisle, unit: article.unit }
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
      const { id, name, aisle, unit } = found;
      lines += 1;
      item = { id: `it${lines}`, articleId: id, name, aisle, unit, quantity, addedBy: author, addedAt: now() };
      list.items.push(item);
    } else if (item.takenAt) {
      Object.assign(item, { quantity, addedBy: author, addedAt: now(), takenAt: undefined, takenBy: undefined });
    } else {
      item.quantity += quantity;
    }
    changed('item-added', author, { item, mutationId });
    return answer(item);
  };

  const take = (author: Author, id: string, taken: boolean): Answer => {
    const item = line(id);
    if (!item) {
      return problem(404, 'item-not-found');
    }
    if (taken !== !!item.takenAt) {
      Object.assign(item, { takenAt: taken ? now() : undefined, takenBy: taken ? author : undefined });
      changed(taken ? 'item-taken' : 'item-changed', author, { item });
    }
    return answer(item);
  };

  const change = (author: Author, id: string, quantity: number): Answer => {
    const item = line(id);
    if (!item) {
      return problem(404, 'item-not-found');
    }
    if (item.quantity !== quantity) {
      item.quantity = quantity;
      changed('item-changed', author, { item });
    }
    return answer(item);
  };

  const remove = (author: Author, id: string): Answer => {
    if (line(id)) {
      list.items = list.items.filter((item) => item.id !== id);
      changed('item-removed', author, { itemId: id });
    }
    return answer();
  };

  const finish = (author: Author, listId: string, forgotten: readonly string[]): Answer => {
    if (listId === list.id) {
      list.revision += 1;
      announce('list-finished', author);
      lists += 1;
      const items = list.items.filter(({ id, takenAt }) => !takenAt && !forgotten.includes(id));
      list = { id: `l${lists}`, revision: 0, first: false, items, startedAt: undefined };
    }
    return snapshot();
  };

  return {
    add,
    take,
    change,
    remove,
    finish,
    snapshot,
    applied,
    listeners,
    items: (): ListItem[] => list.items,
    listId: (): string => list.id,
    articles: (): Article[] => structuredClone(articles),
  };
};
