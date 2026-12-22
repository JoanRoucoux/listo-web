import type { Article, Author, ItemAddition, ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { foldName } from '@core/catalogue/article-search';

import { upsert } from './list-rules';

export type AddRequest = Omit<ItemAddition, 'mutationId'>;

export type PendingWrite = { key: string; itemId: string } & (
  | { kind: 'add'; request: AddRequest; at: string }
  | { kind: 'change'; quantity: number }
  | { kind: 'remove' }
  | { kind: 'take'; taken: boolean; at: string }
);

export type Addition = Extract<PendingWrite, { kind: 'add' }>;

export const LOCAL = 'local:';

export const additionOf = ({ articleId, name, aisle, unit, quantity }: ListItem): AddRequest =>
  articleId.startsWith(LOCAL) ? { article: { name, aisle, unit }, quantity } : { articleId, quantity };

const MOST = 99_999;
const PACK_WORD = 'paquet';

type Projection = {
  items: ListItem[];
  member: Author;
  articles: readonly Article[];
  merged: Map<string, string>;
};

const lineOf = ({ articleId, article }: AddRequest, items: readonly ListItem[]): ListItem | undefined =>
  items.find((item) => (article ? foldName(item.name) === foldName(article.name) : item.articleId === articleId));

const newLine = ({ itemId, request, at }: Addition, { member, articles }: Projection): ListItem | undefined => {
  const { article, articleId, quantity } = request;
  const known = article
    ? { id: itemId, ...article, packWord: article.unit === 'pack' ? PACK_WORD : undefined }
    : articles.find(({ id }) => id === articleId);

  return (
    known && {
      id: itemId,
      articleId: known.id,
      name: known.name,
      aisle: known.aisle,
      unit: known.unit,
      packWord: known.packWord,
      quantity,
      addedBy: member,
      addedAt: at,
    }
  );
};

const added = (write: Addition, projection: Projection): ListItem[] => {
  const { items, member, merged } = projection;
  const line = lineOf(write.request, items);
  if (!line) {
    const created = newLine(write, projection);
    return created ? upsert(items, created) : items;
  }
  merged.set(write.itemId, line.id);
  const { quantity } = write.request;
  const next = line.takenAt
    ? { ...line, quantity, addedBy: member, addedAt: write.at, takenBy: undefined, takenAt: undefined }
    : { ...line, quantity: Math.min(MOST, line.quantity + quantity) };
  return upsert(items, next);
};

const applied = (write: PendingWrite, projection: Projection): ListItem[] => {
  if (write.kind === 'add') {
    return added(write, projection);
  }
  const { items, member, merged } = projection;
  const target = merged.get(write.itemId) ?? write.itemId;
  if (write.kind === 'remove') {
    return items.filter(({ id }) => id !== target);
  }
  return items.map((item) => {
    if (item.id !== target) {
      return item;
    }
    if (write.kind === 'change') {
      return { ...item, quantity: write.quantity };
    }
    if (write.taken === !!item.takenAt) {
      return item;
    }
    return { ...item, takenBy: write.taken ? member : undefined, takenAt: write.taken ? write.at : undefined };
  });
};

export const project = (
  list: ShoppingList,
  writes: readonly PendingWrite[],
  member: Author,
  articles: readonly Article[],
): ShoppingList => {
  const merged = new Map<string, string>();

  return writes.reduce((current, write) => {
    const items = applied(write, { items: current.items, member, articles, merged });
    const start = current.startedAt ?? (write.kind === 'take' ? write.at : undefined);
    return { ...current, items, startedAt: items.some(({ takenAt }) => takenAt) ? start : undefined };
  }, list);
};
