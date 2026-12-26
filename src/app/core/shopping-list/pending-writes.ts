import type {
  Article,
  Author,
  ItemAddition,
  ListItem,
  PackWord,
  ShoppingList,
} from '@core/api-client/listoAPI.schemas';
import { foldName } from '@core/catalogue/article-search';

import { upsert } from './list-rules';

export type AddRequest = Omit<ItemAddition, 'mutationId'>;

export type PendingWrite = { key: string; itemId: string; storeId?: string } & (
  | { kind: 'add'; request: AddRequest; at: string; from?: ListItem }
  | { kind: 'change'; quantity: number }
  | { kind: 'remove' }
  | { kind: 'take'; taken: boolean; at: string }
);

export type Addition = Extract<PendingWrite, { kind: 'add' }>;

export const LOCAL = 'local:';

export const additionOf = ({ articleId, name, aisle, unit, packWord, quantity }: ListItem): AddRequest =>
  articleId.startsWith(LOCAL)
    ? { article: { name, aisle, unit, ...(packWord && { packWord: packWord as PackWord }) }, quantity }
    : { articleId, quantity };

const articleKey = ({ article, articleId }: AddRequest): string =>
  article ? `name:${foldName(article.name)}` : `id:${articleId}`;

export const withoutDependents = (queue: readonly PendingWrite[], write: PendingWrite): readonly PendingWrite[] => {
  if (write.kind !== 'add') {
    return queue;
  }
  const heir = queue.find(
    (other) =>
      other !== write &&
      other.storeId === write.storeId &&
      other.kind === 'add' &&
      articleKey(other.request) === articleKey(write.request),
  );
  return queue.flatMap((other) => {
    if (other === write || other.itemId !== write.itemId) {
      return [other];
    }
    return heir ? [{ ...other, itemId: heir.itemId }] : [];
  });
};

const REMEMBERED_MS = 29 * 86_400_000;

const isWrite = (write: unknown): write is PendingWrite => {
  const { kind, key, itemId } = (write ?? {}) as Partial<PendingWrite>;
  return !!kind && typeof key === 'string' && typeof itemId === 'string';
};

export const restorable = (kept: unknown, now: number): readonly PendingWrite[] => {
  const queue = Array.isArray(kept) ? kept.filter(isWrite) : [];
  return queue
    .filter((write) => write.kind === 'add' && now - Date.parse(write.at) > REMEMBERED_MS)
    .reduce((left, old) => withoutDependents(left, old).filter(({ key }) => key !== old.key), queue);
};

const MOST = 99_999;
const PACK_WORD = 'paquet';

type Projection = {
  items: ListItem[];
  member: Author;
  articles: readonly Article[];
  merged: Map<string, string>;
};

const lineOf = ({ request, from }: Addition, { items, articles }: Projection): ListItem | undefined => {
  const { article, articleId } = request;
  const name = (article ?? articles.find(({ id }) => id === articleId) ?? from)?.name;
  return items.find((item) => item.articleId === articleId || (!!name && foldName(item.name) === foldName(name)));
};

const newLine = ({ itemId, request, at, from }: Addition, { member, articles }: Projection): ListItem | undefined => {
  const { article, articleId, quantity } = request;
  const known = article
    ? { id: itemId, ...article, packWord: article.unit === 'pack' ? (article.packWord ?? PACK_WORD) : undefined }
    : (articles.find(({ id }) => id === articleId) ?? (from && { ...from, id: from.articleId }));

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
  const line = lineOf(write, projection);
  if (!line) {
    const created = newLine(write, projection);
    return created ? upsert(items, created) : items;
  }
  merged.set(write.itemId, line.id);
  const { quantity } = write.request;
  const next = line.takenAt
    ? {
        ...line,
        quantity,
        addedBy: member,
        addedAt: write.at,
        takenBy: undefined,
        takenAt: undefined,
        recipeIds: undefined,
      }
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
