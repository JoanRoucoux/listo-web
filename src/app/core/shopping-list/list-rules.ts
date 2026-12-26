import type { Aisle, ListChange, ListItem, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { orderedAisles } from '@core/catalogue/aisle-tones';

export type ListSection = { aisle: Aisle; items: ListItem[] };
export type ChangeVerdict = 'ignore' | 'apply' | 'reload';

const sameLine = (held: ListItem, line: ListItem): boolean =>
  held.name === line.name &&
  held.aisle === line.aisle &&
  held.unit === line.unit &&
  held.packWord === line.packWord &&
  held.quantity === line.quantity &&
  held.addedAt === line.addedAt &&
  held.addedBy.id === line.addedBy.id &&
  held.takenAt === line.takenAt &&
  held.takenBy?.id === line.takenBy?.id;

const changesNothing = (items: readonly ListItem[], line?: ListItem, removedId?: string): boolean => {
  const held = items.find(({ id }) => id === (line?.id ?? removedId));
  return line ? !!held && sameLine(held, line) : !held;
};

export const judgeChange = (list: ShoppingList, change: ListChange, removedId?: string): ChangeVerdict => {
  if (change.listId !== list.id) {
    return 'reload';
  }
  if (change.revision <= list.revision) {
    return 'ignore';
  }
  const applies = change.revision === list.revision + 1 && (change.item || removedId);
  return applies && !changesNothing(list.items, change.item, removedId) ? 'apply' : 'reload';
};

const byAddition = (left: ListItem, right: ListItem): number =>
  Date.parse(left.addedAt) - Date.parse(right.addedAt) || (left.id < right.id ? -1 : 1);

export const upsert = (items: ListItem[], item: ListItem): ListItem[] =>
  [...items.filter(({ id }) => id !== item.id), item].sort(byAddition);

export const applyChange = (list: ShoppingList, change: ListChange, removedId?: string): ShoppingList => ({
  ...list,
  revision: change.revision,
  startedAt: change.startedAt,
  items: change.item ? upsert(list.items, change.item) : list.items.filter(({ id }) => id !== removedId),
});

export const sectionsOf = (items: readonly ListItem[], order: readonly Aisle[]): ListSection[] =>
  orderedAisles(order)
    .map((aisle) => ({ aisle, items: items.filter((item) => item.aisle === aisle && !item.takenAt) }))
    .filter((section) => section.items.length > 0);

export const trolleyOf = (items: readonly ListItem[]): ListItem[] =>
  items.filter((item) => item.takenAt).sort((left, right) => Date.parse(right.takenAt!) - Date.parse(left.takenAt!));
