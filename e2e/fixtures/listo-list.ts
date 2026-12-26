import { type Route } from '@playwright/test';

type Author = { id: string; firstName: string };

export type Article = {
  id: string;
  name: string;
  aisle: string;
  unit: 'piece' | 'weight' | 'volume' | 'pack';
  packWord?: string;
  usualQuantity: number;
  uses: number;
};

export type Item = Pick<Article, 'name' | 'aisle' | 'unit' | 'packWord'> & {
  id: string;
  articleId: string;
  quantity: number;
  addedBy: Author;
  addedAt: string;
  takenBy?: Author;
  takenAt?: string;
  recipeIds?: string[];
};

export type ShoppingList = {
  id: string;
  revision: number;
  first: boolean;
  startedAt?: string;
  items: Item[];
  recipes?: { recipeId: string; name: string; servings: number }[];
};

type PastLines = { items: Pick<Item, 'articleId' | 'unit' | 'packWord'>[] };

export type ListState = {
  articles: Article[];
  list: ShoppingList;
  mutations: Set<string>;
  sequence: number;
  bought: Set<string>;
  shares?: Map<string, number>;
  past?: PastLines[];
  recaps?: Record<string, PastLines>;
};

export const ME: Author = { id: '00000000-0000-0000-0000-000000000001', firstName: 'Alex' };
export const SAM: Author = { id: '00000000-0000-0000-0000-000000000002', firstName: 'Sam' };

const article = (
  id: string,
  name: string,
  aisle: string,
  unit: Article['unit'],
  usualQuantity: number,
  uses: number,
  packWord?: string,
): Article => ({ id, name, aisle, unit, usualQuantity, uses, packWord });

export const catalogue = (): Article[] => [
  article('milk', 'Lait', 'fresh', 'volume', 100, 1),
  article('bread', 'Pain', 'bakery', 'piece', 1, 1),
  article('eggs', 'Œufs', 'fresh', 'piece', 6, 1),
  article('bananas', 'Bananes', 'fruits-vegetables', 'piece', 6, 1),
  article('coffee', 'Café', 'grocery', 'weight', 250, 1),
  article('butter', 'Beurre', 'fresh', 'weight', 250, 1),
  article('pasta', 'Pâtes', 'grocery', 'weight', 500, 1),
  article('yoghurts', 'Yaourts', 'fresh', 'piece', 8, 1),
  article('paper', 'Papier toilette', 'hygiene', 'piece', 12, 1),
  article('soap', 'Liquide vaisselle', 'cleaning', 'piece', 1, 1),
  article('cream', 'Crème entière', 'fresh', 'volume', 40, 0),
  article('sourcream', 'Crème fraîche épaisse', 'fresh', 'volume', 20, 0),
  article('coriander', 'Coriandre', 'fruits-vegetables', 'pack', 1, 0, 'botte'),
];

export const emptyList = (overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id: 'list-1',
  revision: 0,
  first: true,
  items: [],
  ...overrides,
});

export const itemOf = (from: Article, quantity: number, addedBy: Author = ME): Item => ({
  id: `item-${from.id}`,
  articleId: from.id,
  name: from.name,
  aisle: from.aisle,
  unit: from.unit,
  packWord: from.packWord,
  quantity,
  addedBy,
  addedAt: new Date().toISOString(),
});

export const listState = (): ListState => ({
  articles: catalogue(),
  list: emptyList(),
  mutations: new Set(),
  sequence: 0,
  bought: new Set(),
});

export const shopping = (): ShoppingList => {
  const [milk, bread, , bananas, coffee] = catalogue();
  return emptyList({
    first: false,
    revision: 4,
    items: [itemOf(bananas!, 6, SAM), itemOf(milk!, 150), itemOf(coffee!, 250), itemOf(bread!, 1)],
  });
};

const plain = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const change = (route: Route, list: ShoppingList, item?: Item): Promise<void> =>
  route.fulfill({ json: { listId: list.id, revision: list.revision, startedAt: list.startedAt, item } });

const touch = (list: ShoppingList): void => {
  list.revision += 1;
  const taken = list.items.flatMap(({ takenAt }) => (takenAt ? [takenAt] : [])).sort();
  list.startedAt = taken[0];
};

type Body = ReturnType<ReturnType<Route['request']>['postDataJSON']>;

export type Shelf = { list: ShoppingList; tag?: string };

const addItem = (state: ListState, shelf: Shelf, route: Route, body: Body): Promise<void> => {
  const known = body.article
    ? {
        ...body.article,
        id: `new-${(state.sequence += 1)}`,
        packWord: body.article.unit === 'pack' ? (body.article.packWord ?? 'paquet') : undefined,
        usualQuantity: body.quantity,
        uses: 0,
      }
    : state.articles.find(({ id }) => id === body.articleId)!;
  if (body.article) {
    state.articles.push(known);
  }
  const existing = shelf.list.items.find(({ articleId }) => articleId === known.id);
  if (state.mutations.has(body.mutationId)) {
    return change(route, shelf.list, existing);
  }
  state.mutations.add(body.mutationId);
  const item = existing ?? itemOf(known, 0);
  if (!existing && shelf.tag) {
    item.id = `${item.id}-${shelf.tag}`;
  }
  Object.assign(item, { quantity: existing?.takenAt ? body.quantity : item.quantity + body.quantity });
  if (item.takenAt) {
    Object.assign(item, { addedBy: ME, addedAt: new Date().toISOString() });
  }
  delete item.takenAt;
  delete item.takenBy;
  if (!existing) {
    shelf.list.items.push(item);
  }
  touch(shelf.list);
  return change(route, shelf.list, item);
};

const finish = (state: ListState, shelf: Shelf, route: Route, body: Body): Promise<void> => {
  if (body.listId === shelf.list.id) {
    for (const { takenAt, recipeIds } of shelf.list.items) {
      if (takenAt) {
        recipeIds?.forEach((recipeId) => state.bought.add(recipeId));
      }
    }
    const items = shelf.list.items.filter(({ id, takenAt }) => !takenAt && !body.forgottenItemIds.includes(id));
    shelf.list = emptyList({ id: `list-${(state.sequence += 1) + 1}`, first: false, items });
  }
  return route.fulfill({ json: shelf.list });
};

const changeItem = (shelf: Shelf, route: Route, method: string, id: string, body: Body): Promise<void> => {
  const item = shelf.list.items.find((other) => other.id === id);
  if (method === 'DELETE') {
    if (item) {
      shelf.list.items = shelf.list.items.filter((other) => other !== item);
      touch(shelf.list);
    }
    return change(route, shelf.list);
  }
  if (!item) {
    return route.fulfill({
      status: 404,
      contentType: 'application/problem+json',
      body: JSON.stringify({ status: 404, code: 'item-not-found' }),
    });
  }
  const same = method === 'PATCH' ? body.quantity === item.quantity : !!body.taken === !!item.takenAt;
  if (same) {
    return change(route, shelf.list, item);
  }
  if (method === 'PATCH') {
    item.quantity = body.quantity;
  } else {
    Object.assign(item, {
      takenAt: body.taken ? new Date().toISOString() : undefined,
      takenBy: body.taken ? ME : undefined,
    });
  }
  touch(shelf.list);
  return change(route, shelf.list, item);
};

const DEFAULT_QUANTITY: Record<Article['unit'], number> = { piece: 1, pack: 1, weight: 250, volume: 50 };

const COUNTED: Article['unit'][] = ['piece', 'pack'];

const converted = (quantity: number, from: Article['unit'], to: Article['unit']): number =>
  COUNTED.includes(from) && COUNTED.includes(to) ? quantity : DEFAULT_QUANTITY[to];

const linesOf = (shelves: Shelf[], articleId: string): { list: ShoppingList; item: Item }[] =>
  shelves.flatMap(({ list }) =>
    list.items.filter((item) => item.articleId === articleId).map((item) => ({ list, item })),
  );

const correct = (state: ListState, shelves: Shelf[], held: Article, body: Body): void => {
  const before = { ...held };
  const unit: Article['unit'] = body.unit ?? held.unit;
  const packWord = unit === 'pack' ? (body.packWord ?? held.packWord ?? 'paquet') : undefined;
  const recounted = unit !== before.unit;
  Object.assign(held, body, { unit, packWord });
  if (recounted) {
    held.usualQuantity = converted(before.usualQuantity, before.unit, unit);
  } else if (packWord !== before.packWord) {
    for (const { items } of [...(state.past ?? []), ...Object.values(state.recaps ?? {})]) {
      items
        .filter((line) => line.articleId === held.id && line.unit === 'pack')
        .forEach((line) => (line.packWord = packWord));
    }
  }
  const { name, aisle } = held;
  const shown = recounted || packWord !== before.packWord || name !== before.name || aisle !== before.aisle;
  if (!shown) {
    return;
  }
  const touched = new Set<ShoppingList>();
  for (const { list, item } of linesOf(shelves, held.id)) {
    if (recounted) {
      item.quantity = converted(item.quantity, before.unit, unit);
      item.recipeIds?.forEach((recipeId) => state.shares?.delete(`${item.id} ${recipeId}`));
    }
    Object.assign(item, { name, aisle, unit, packWord });
    touched.add(list);
  }
  touched.forEach(touch);
};

const changeArticle = (
  state: ListState,
  shelves: Shelf[],
  route: Route,
  method: string,
  id: string,
  body: Body,
): Promise<void> => {
  const held = state.articles.find((other) => other.id === id);
  if (method === 'DELETE') {
    state.articles = state.articles.filter((other) => other !== held);
    return route.fulfill({ status: 204 });
  }
  const refused = (status: number, code?: string): Promise<void> =>
    route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ status, code }) });
  if (!held) {
    return refused(404, 'article-not-found');
  }
  if (body.name && state.articles.some((other) => other !== held && plain(other.name) === plain(body.name))) {
    return refused(422, 'article-exists');
  }
  if (body.packWord && (body.unit ?? held.unit) !== 'pack') {
    return refused(400);
  }
  correct(state, shelves, held, body);
  return route.fulfill({ json: held });
};

export const answerList = (
  state: ListState,
  shelves: Shelf[],
  asked: Shelf,
  route: Route,
  key: string,
  body: Body,
): Promise<void> | undefined => {
  const item = /^(DELETE|PATCH|PUT) \/list\/items\/([^/]+)(\/taken)?$/.exec(key);
  if (item) {
    const holder = shelves.find(({ list }) => list.items.some(({ id }) => id === item[2]));
    return changeItem(holder ?? asked, route, item[1]!, item[2]!, body);
  }
  const corrected = /^(DELETE|PATCH) \/articles\/([^/]+)$/.exec(key);
  if (corrected) {
    return changeArticle(state, shelves, route, corrected[1]!, corrected[2]!, body);
  }
  switch (key) {
    case 'GET /list':
      return route.fulfill({ json: asked.list });
    case 'GET /articles':
      return route.fulfill({ json: [...state.articles].sort((left, right) => right.uses - left.uses) });
    case 'POST /list/items':
      return addItem(state, asked, route, body);
    case 'POST /list/completion':
      return finish(state, shelves.find(({ list }) => list.id === body.listId) ?? asked, route, body);
    default:
      return undefined;
  }
};
