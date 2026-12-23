import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';

const ELIDED = /^[aàâeéèêiîïoôuùûyh]/i;

export const groupByAisle = <Item extends { aisle?: Aisle }>(
  items: readonly Item[],
  order: readonly Aisle[],
): { aisle: Aisle; tone: ReturnType<typeof aisleTone>; name: string; items: Item[] }[] =>
  orderedAisles(order).flatMap((aisle) => {
    const found = items.filter((item) => item.aisle === aisle);
    return found.length ? [{ aisle, tone: aisleTone(aisle), name: aisleName(aisle), items: found }] : [];
  });

export const ofStore = (name: string): string => (ELIDED.test(name) ? `d’${name}` : `de ${name}`);
