import type { Aisle, Article, ListItem, Unit } from '@core/api-client/listoAPI.schemas';
import { defaultQuantity } from '@core/catalogue/quantity-format';

export type Draft = { name: string; aisle: Aisle };

const counted = (unit: Unit): boolean => unit === 'piece' || unit === 'pack';

export const sameMeasure = (one: Unit, other: Unit): boolean => one === other || (counted(one) && counted(other));

export const quantityIn = (held: { unit: Unit; quantity: number }, unit: Unit): number =>
  sameMeasure(held.unit, unit) ? held.quantity : defaultQuantity(unit);

export const followed = (live: Article, previous: { source: Article; value: Draft } | undefined): Draft => {
  const typed = (field: keyof Draft): boolean => !!previous && previous.value[field] !== previous.source[field];
  return {
    name: typed('name') ? previous!.value.name : live.name,
    aisle: typed('aisle') ? previous!.value.aisle : live.aisle,
  };
};

export const articleOfLine = ({ articleId, name, aisle, unit, packWord, quantity }: ListItem): Article => ({
  id: articleId,
  name,
  aisle,
  unit,
  packWord,
  usualQuantity: quantity,
  uses: 0,
});
