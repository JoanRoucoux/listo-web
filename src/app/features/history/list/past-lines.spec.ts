import type { Article, PastItem } from '@core/api-client/listoAPI.schemas';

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
    expect(pastLines([item('cans', 3, { unit: 'pack', packWord: 'boîte' })], [])).toEqual([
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
    const lines = pastLines([item('rice', 200), item('milk', 1), item('rice', 99_900)], []);

    expect(lines.map(({ articleId, quantity }) => [articleId, quantity])).toEqual([
      ['rice', 99_999],
      ['milk', 1],
    ]);
  });

  const today = (id: string, overrides: Partial<Article>): Article => ({
    id,
    name: id,
    aisle: 'grocery',
    unit: 'piece',
    usualQuantity: 4,
    uses: 1,
    ...overrides,
  });

  it('should take back the quantity of that day while the unit is still the one of the article', () => {
    const [line] = pastLines(
      [item('cans', 3, { unit: 'pack', packWord: 'boîte' })],
      [today('cans', { unit: 'pack', packWord: 'sachet' })],
    );

    expect(line).toMatchObject({ unit: 'pack', packWord: 'boîte', quantity: 3, needs: [{ quantity: 3 }] });
  });

  it('should take the usual quantity of an article counted another way today', () => {
    const [line] = pastLines([item('rice', 2)], [today('rice', { unit: 'weight', usualQuantity: 500 })]);

    expect(line).toMatchObject({ unit: 'weight', packWord: undefined, quantity: 500, needs: [{ quantity: 500 }] });
  });
});
