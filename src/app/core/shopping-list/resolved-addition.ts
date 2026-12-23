import type { Article, ArticleCreation, ListItem } from '@core/api-client/listoAPI.schemas';

import type { Addition, PendingWrite } from './pending-writes';
import type { ServerList } from './server-list';

type Resolved = { queue: readonly PendingWrite[]; lostFollowers: boolean };

export const resolvedQueue = (
  queue: readonly PendingWrite[],
  write: Addition,
  list: ServerList,
  item: ListItem | undefined,
  known: boolean,
): Resolved => {
  const follows = (other: PendingWrite): boolean => other !== write && other.itemId === write.itemId;
  if (!item) {
    return {
      queue: queue.filter((other) => !follows(other)),
      lostFollowers: queue.some((other) => follows(other) && other.kind !== 'remove'),
    };
  }
  if (!known) {
    list.alias(item.id, write.itemId);
    return { queue, lostFollowers: false };
  }
  const itemId = list.shownId(item.id);
  list.merge(write.itemId, item.id);
  return {
    queue: queue.map((other) => (follows(other) ? { ...other, itemId } : other)),
    lostFollowers: false,
  };
};

export const reusingArticle = (write: Addition, article: ArticleCreation, found: Article): Addition => {
  const quantity = found.unit === article.unit ? write.request.quantity : found.usualQuantity;
  return { ...write, request: { articleId: found.id, quantity } };
};
