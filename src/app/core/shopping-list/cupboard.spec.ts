import type { Ingredient } from '@core/api-client/listoAPI.schemas';
import { ingredient } from '@core/recipes/recipe-fixtures';

import { type CupboardLine, type Need, alreadyOn, cupboardLines, splitQuantity } from './cupboard';

const usual = (articleId: string): number | undefined => (articleId === 'a-Farine' ? 1000 : undefined);

const lineFor = (overrides: Partial<Ingredient>, from = 4, to = 4): CupboardLine =>
  cupboardLines([{ recipeId: 'r1', from, to, ingredients: [ingredient('Farine', overrides)] }], usual)[0]!;

describe('cupboardLines', () => {
  it.each([
    ['weight', 'weight', 300, 4, 4, 300, true],
    ['weight', 'weight', 301, 4, 4, 310, true],
    ['weight', 'weight', 100, 3, 4, 140, true],
    ['weight', 'weight', 2, 4, 4, 10, true],
    ['volume', 'volume', 20, 4, 4, 20, true],
    ['volume', 'volume', 20, 4, 5, 25, true],
    ['volume', 'volume', 21, 4, 4, 25, true],
    ['piece', 'piece', 1, 4, 6, 2, true],
    ['piece', 'piece', 0.5, 4, 4, 1, true],
    ['pack', 'pack', 2, 3, 3, 2, true],
    ['piece', 'piece', 0.3, 3, 10, 1, true],
    ['tablespoon', 'weight', 2, 4, 4, 30, false],
    ['teaspoon', 'weight', 1, 4, 4, 10, false],
    ['tablespoon', 'volume', 2, 4, 4, 5, false],
    ['teaspoon', 'volume', 12, 4, 4, 10, false],
    ['tablespoon', 'piece', 4, 4, 4, 1, false],
    ['teaspoon', 'pack', 4, 4, 4, 1, false],
    ['clove', 'pack', 3, 4, 4, 1, true],
    ['clove', 'pack', 10, 4, 4, 1, true],
    ['clove', 'pack', 11, 4, 4, 2, true],
    ['clove', 'piece', 12, 4, 4, 2, true],
    ['clove', 'weight', 3, 4, 4, 1000, true],
    ['pinch', 'weight', 1, 4, 4, 1000, false],
    ['pinch', 'piece', 3, 4, 4, 1, false],
    ['piece', 'weight', 3, 4, 4, 1000, true],
    ['weight', 'piece', 500, 4, 4, 1, true],
    ['volume', 'pack', 50, 4, 4, 1, true],
    ['weight', 'weight', 99999, 1, 20, 99999, true],
  ] as const)(
    'takes a %s of a %s article, %d for %d to %d servings: %d',
    (measure, unit, amount, from, to, quantity, ticked) => {
      expect(lineFor({ measure, unit, amount }, from, to)).toMatchObject({ quantity, ticked });
    },
  );

  it.each([
    ['weight', 1000],
    ['piece', 1],
    ['pack', 1],
    ['volume', 50],
  ] as const)('leaves an amount to taste of a %s article unticked, at %d', (unit, quantity) => {
    const name = unit === 'weight' ? 'Farine' : 'Autre';
    const [line] = cupboardLines(
      [
        {
          recipeId: 'r1',
          from: 4,
          to: 8,
          ingredients: [ingredient(name, { unit, measure: 'piece', amount: undefined })],
        },
      ],
      usual,
    );

    expect(line).toMatchObject({ quantity, ticked: false });
  });

  it('carries what the article is and which recipe needs it', () => {
    const [line] = cupboardLines(
      [
        {
          recipeId: 'r1',
          from: 4,
          to: 4,
          ingredients: [
            ingredient('Coriandre', { unit: 'pack', measure: 'pack', packWord: 'botte', aisle: 'fruits-vegetables' }),
          ],
        },
      ],
      usual,
    );

    expect(line).toEqual({
      articleId: 'a-Coriandre',
      name: 'Coriandre',
      aisle: 'fruits-vegetables',
      unit: 'pack',
      packWord: 'botte',
      quantity: 1,
      ticked: true,
      needs: [{ recipeId: 'r1', quantity: 1 }],
    });
  });

  it('makes one line of an article, rounding once what the recipes add up to', () => {
    const lines = cupboardLines(
      [
        {
          recipeId: 'r1',
          from: 4,
          to: 4,
          ingredients: [ingredient('Farine', { unit: 'weight', measure: 'weight', amount: 104 })],
        },
        {
          recipeId: 'r2',
          from: 2,
          to: 2,
          ingredients: [
            ingredient('Farine', { unit: 'weight', measure: 'weight', amount: 104 }),
            ingredient('Sel', { measure: 'pinch' }),
          ],
        },
      ],
      usual,
    );

    expect(lines.map(({ name, quantity, ticked }) => [name, quantity, ticked])).toEqual([
      ['Farine', 210, true],
      ['Sel', 1, false],
    ]);
    expect(lines[0]!.needs).toEqual([
      { recipeId: 'r1', quantity: 104 },
      { recipeId: 'r2', quantity: 104 },
    ]);
  });

  it('adds spoons to a weight of the same article, and leaves a pinch out of it', () => {
    const [line] = cupboardLines(
      [
        {
          recipeId: 'r1',
          from: 4,
          to: 4,
          ingredients: [
            ingredient('Farine', { unit: 'weight', measure: 'pinch' }),
            ingredient('Farine', { unit: 'weight', measure: 'weight', amount: 200 }),
            ingredient('Farine', { unit: 'weight', measure: 'tablespoon', amount: 2 }),
          ],
        },
      ],
      usual,
    );

    expect(line).toMatchObject({ quantity: 230, ticked: true, needs: [{ recipeId: 'r1', quantity: 230 }] });
  });

  it('keeps a need without quantity for a recipe that only takes a pinch of an article another measures', () => {
    const [line] = cupboardLines(
      [
        {
          recipeId: 'r1',
          from: 4,
          to: 4,
          ingredients: [ingredient('Farine', { unit: 'weight', measure: 'weight', amount: 200 })],
        },
        { recipeId: 'r2', from: 4, to: 4, ingredients: [ingredient('Farine', { unit: 'weight', measure: 'pinch' })] },
      ],
      usual,
    );

    expect(line!.needs).toEqual([
      { recipeId: 'r1', quantity: 200 },
      { recipeId: 'r2', quantity: 0 },
    ]);
  });
});

describe('splitQuantity', () => {
  const needs = (...quantities: number[]): Need[] =>
    quantities.map((quantity, index) => ({ recipeId: `r${index}`, quantity }));
  const split = (quantity: number, ...shares: number[]): (string | number | undefined)[][] =>
    splitQuantity(quantity, needs(...shares)).map((need) => [need.recipeId, need.quantity]);

  it.each([
    [
      300,
      [100, 200],
      [
        ['r0', 100],
        ['r1', 200],
      ],
    ],
    [
      100,
      [1, 1, 1],
      [
        ['r0', 34],
        ['r1', 33],
        ['r2', 33],
      ],
    ],
    [
      10,
      [1, 2],
      [
        ['r0', 3],
        ['r1', 7],
      ],
    ],
    [
      2,
      [100, 1],
      [
        ['r0', 1],
        ['r1', 1],
      ],
    ],
    [
      200,
      [200, 0],
      [
        ['r0', 199],
        ['r1', 1],
      ],
    ],
    [1, [1, 3], [['r1', 1]]],
    [
      5,
      [0, 0],
      [
        ['r0', 3],
        ['r1', 2],
      ],
    ],
    [7, [3], [['r0', 7]]],
  ])('splits %d between needs of %j', (quantity, shares, expected) => {
    expect(split(quantity, ...shares)).toEqual(expected);
  });

  it('always adds up to the quantity, without a share of nothing', () => {
    for (let quantity = 1; quantity <= 60; quantity += 1) {
      for (const shares of [
        [1, 1],
        [7, 3, 1],
        [0.5, 0.25, 9],
        [1000, 1, 1, 1],
      ]) {
        const parts = splitQuantity(quantity, needs(...shares));

        expect(parts.reduce((sum, part) => sum + part.quantity, 0)).toBe(quantity);
        expect(parts.every((part) => part.quantity > 0)).toBe(true);
      }
    }
  });
});

describe('alreadyOn', () => {
  const items = [
    { articleId: 'a1', quantity: 200 },
    { articleId: 'a2', quantity: 3, recipeIds: ['r1'] },
    { articleId: 'a3', quantity: 1, takenAt: '2026-12-22T09:00:00Z' },
  ];

  it.each([
    ['a1', ['r1'], { quantity: 200, replaced: false, taken: false }],
    ['a2', ['r1'], { quantity: 3, replaced: true, taken: false }],
    ['a2', ['r2'], { quantity: 3, replaced: false, taken: false }],
    ['a2', [], { quantity: 3, replaced: false, taken: false }],
    ['a3', ['r1'], { quantity: 1, replaced: false, taken: true }],
    ['a4', ['r1'], undefined],
  ])('tells what the list has of %s when %j are added', (articleId, recipeIds, expected) => {
    expect(alreadyOn(items, articleId, recipeIds)).toEqual(expected);
  });
});
