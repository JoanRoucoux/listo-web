import { listedRecipes, recipeNames, takenBack } from './listed-recipes';

const item = (id: string, recipeIds?: string[], takenAt?: string): object => ({ id, name: id, recipeIds, takenAt });

const list = {
  recipes: [
    { recipeId: 'curry', name: 'Curry', servings: 6 },
    { recipeId: 'gratin', name: 'Gratin', servings: 2 },
    { recipeId: 'soup', name: 'Soupe', servings: 4 },
  ],
  items: [item('rice', ['curry']), item('cream', ['curry', 'gratin'], '2026-12-22T09:00:00Z'), item('milk')],
};

describe('listedRecipes', () => {
  it('counts what each recipe on the list has left, and drops one with no item', () => {
    expect(listedRecipes(list as never)).toEqual([
      { recipeId: 'curry', name: 'Curry', servings: 6, total: 2, missing: ['rice'] },
      { recipeId: 'gratin', name: 'Gratin', servings: 2, total: 1, missing: [] },
    ]);
  });

  it('has nothing to say without a list or recipes', () => {
    expect(listedRecipes(undefined)).toEqual([]);
    expect(listedRecipes({ items: [] } as never)).toEqual([]);
  });

  it('names the recipes of an item', () => {
    const names = recipeNames(list as never);

    expect(names(['gratin', 'curry', 'unknown'])).toBe('Gratin, Curry');
    expect(names(['unknown'])).toBeUndefined();
    expect(names(undefined)).toBeUndefined();
  });
});

describe('takenBack', () => {
  const kept = { id: 'oil', articleId: 'a-oil', quantity: 2 };
  const before = { recipes: list.recipes, items: [{ ...kept, recipeIds: ['curry'] }] };

  it('has nothing to give back when no quantity left the list', () => {
    expect(takenBack('s1', before as never, { items: [kept] } as never, 'curry')).toBeUndefined();
  });

  it('gives back nothing for a recipe the list did not name', () => {
    expect(takenBack('s1', before as never, { items: [] } as never, 'unknown')).toBeUndefined();
  });
});
