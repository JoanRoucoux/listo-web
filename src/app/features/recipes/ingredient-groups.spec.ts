import type { Aisle } from '@core/api-client/listoAPI.schemas';

import { groupByAisle, ofStore } from './ingredient-groups';

describe('ingredient groups', () => {
  it('should follow the aisles of the store, the others after, and leave out what has none', () => {
    const items = [{ aisle: 'drinks' as Aisle }, { aisle: 'fresh' as Aisle }, {}, { aisle: 'fresh' as Aisle }];

    const groups = groupByAisle(items, ['fresh']);

    expect(groups.map(({ name, items: found }) => [name, found.length])).toEqual([
      ['Frais', 2],
      ['Boissons', 1],
    ]);
    expect(groups[0]).toMatchObject({ aisle: 'fresh', tone: 'r-frais' });
  });

  it.each([
    ['Auchan', 'd’Auchan'],
    ['Épicerie du coin', 'd’Épicerie du coin'],
    ['Lidl', 'de Lidl'],
  ])('should name the aisles of %s', (store, words) => {
    expect(ofStore(store)).toBe(words);
  });
});
