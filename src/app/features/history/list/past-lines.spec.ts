import type { PastItem } from '@core/api-client/listoAPI.schemas';

import { pastLines } from './past-lines';

const item = (articleId: string, quantity: number, overrides: Partial<PastItem> = {}): PastItem => ({
  articleId,
  name: articleId,
  aisle: 'grocery',
  unit: 'piece',
  quantity,
  ...overrides,
});

describe('pastLines', () => {
  it('should tick every article with the quantity of that day and no recipe', () => {
    expect(pastLines([item('cans', 3, { unit: 'pack', packWord: 'boîte' })])).toEqual([
      {
        articleId: 'cans',
        name: 'cans',
        aisle: 'grocery',
        unit: 'pack',
        packWord: 'boîte',
        quantity: 3,
        ticked: true,
        needs: [{ quantity: 3 }],
      },
    ]);
  });

  it('should make one line of an article taken twice, within what a quantity can hold', () => {
    const lines = pastLines([item('rice', 200), item('milk', 1), item('rice', 99_900)]);

    expect(lines.map(({ articleId, quantity }) => [articleId, quantity])).toEqual([
      ['rice', 99_999],
      ['milk', 1],
    ]);
  });
});
