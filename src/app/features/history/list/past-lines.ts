import type { Article, PastItem } from '@core/api-client/listoAPI.schemas';
import { type CupboardLine, MOST } from '@core/shopping-list/cupboard';

export const pastLines = (items: readonly PastItem[], articles: readonly Article[]): CupboardLine[] => {
  const totals = new Map<string, { item: PastItem; quantity: number }>();
  for (const item of items) {
    const quantity = Math.min(MOST, (totals.get(item.articleId)?.quantity ?? 0) + item.quantity);
    totals.set(item.articleId, { item, quantity });
  }
  return [...totals.values()].map(({ item, quantity }) => {
    const today = articles.find(({ id }) => id === item.articleId);
    const recounted = !!today && today.unit !== item.unit;
    const { unit, packWord } = recounted ? today : item;
    const taken = recounted ? today.usualQuantity : quantity;
    return {
      articleId: item.articleId,
      name: item.name,
      aisle: item.aisle,
      unit,
      packWord,
      quantity: taken,
      ticked: true,
      needs: [{ quantity: taken }],
    };
  });
};
