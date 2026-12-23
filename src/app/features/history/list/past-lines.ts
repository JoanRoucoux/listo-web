import type { PastItem } from '@core/api-client/listoAPI.schemas';
import { type CupboardLine, MOST } from '@core/shopping-list/cupboard';

export const pastLines = (items: readonly PastItem[]): CupboardLine[] => {
  const totals = new Map<string, { item: PastItem; quantity: number }>();
  for (const item of items) {
    const quantity = Math.min(MOST, (totals.get(item.articleId)?.quantity ?? 0) + item.quantity);
    totals.set(item.articleId, { item, quantity });
  }
  return [...totals.values()].map(({ item: { articleId, name, aisle, unit, packWord }, quantity }) => ({
    articleId,
    name,
    aisle,
    unit,
    packWord,
    quantity,
    ticked: true,
    needs: [{ quantity }],
  }));
};
