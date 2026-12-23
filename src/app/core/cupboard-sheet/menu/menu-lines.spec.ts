import { ingredient, recipe } from '@core/recipes/recipe-fixtures';

import { meal } from '../../menu/menu-fixtures';
import { menuLines, menuPortions, menuRecipes } from './menu-lines';

const RICE = ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 });
const CURRY = recipe('curry', 'Curry', { ingredients: [RICE] });
const PILAF = recipe('pilaf', 'Pilaf', { servings: 2, ingredients: [RICE] });

describe('menu lines', () => {
  const portions = menuPortions(
    [
      meal('m1', '2026-12-23', 'noon', { meals: 2 }),
      meal('m2', '2026-12-24', 'noon', { recipeId: 'pilaf' }),
      meal('m3', '2026-12-25', 'noon'),
      meal('m4', '2026-12-26', 'noon', { recipeId: 'gone' }),
    ],
    [CURRY, PILAF],
  );

  it('should sum the meals of each recipe, and leave out a removed one', () => {
    expect(portions).toEqual([
      { recipe: CURRY, meals: 3 },
      { recipe: PILAF, meals: 1 },
    ]);
  });

  it('should ask the servings of the recipe times its meals, summed across recipes', () => {
    expect(menuRecipes(portions)).toEqual([
      { recipeId: 'curry', servings: 12 },
      { recipeId: 'pilaf', servings: 2 },
    ]);
    expect(menuLines(portions, () => undefined)).toMatchObject([
      {
        articleId: 'a-Riz',
        quantity: 400,
        needs: [
          { recipeId: 'curry', quantity: 300 },
          { recipeId: 'pilaf', quantity: 100 },
        ],
      },
    ]);
  });

  it('should never ask more servings than the list takes', () => {
    const many = menuRecipes([{ recipe: recipe('big', 'Potée', { servings: 20 }), meals: 14 }]);

    expect(many).toEqual([{ recipeId: 'big', servings: 200 }]);
  });

  it('buys for no more servings than it declares', () => {
    const big = recipe('big', 'Big', {
      servings: 20,
      ingredients: [ingredient('Riz', { aisle: 'grocery', unit: 'weight', measure: 'weight', amount: 100 })],
    });
    const all = [{ recipe: big, meals: 14 }];

    expect(menuRecipes(all)).toEqual([{ recipeId: 'big', servings: 200 }]);
    expect(menuLines(all, () => undefined)[0]!.quantity).toBe(1000);
  });
});
