import { meal } from '@core/menu/menu-fixtures';
import { recipe } from '@core/recipes/recipe-fixtures';

import { redoRecipes } from './redo-recipes';

const TODAY = '2026-12-23';
const cooked = (id: string, lastCookedAt: string): ReturnType<typeof recipe> =>
  recipe(id, id, { cookedCount: 1, lastCookedAt: `${lastCookedAt}T12:00:00Z` });
const ids = (...args: Parameters<typeof redoRecipes>): string[] => redoRecipes(...args).map(({ recipeId }) => recipeId);

describe('redoRecipes', () => {
  it('proposes from twenty eight days away, not twenty seven', () => {
    expect(ids([cooked('a', '2026-11-26'), cooked('b', '2026-11-25')], [], TODAY)).toEqual(['b']);
  });

  it('leaves out what is planned', () => {
    const planned = meal('m1', '2026-12-24', 'noon', { recipeId: 'a' });

    expect(ids([cooked('a', '2026-10-01'), cooked('b', '2026-10-02')], [planned], TODAY)).toEqual(['b']);
  });

  it('proposes three at most, the longest away first', () => {
    const recipes = ['2026-11-01', '2026-09-01', '2026-10-01', '2026-08-01'].map((day) => cooked(day, day));

    expect(ids(recipes, [], TODAY)).toEqual(['2026-08-01', '2026-09-01', '2026-10-01']);
  });

  it('leaves out what was never cooked', () => {
    expect(ids([recipe('a', 'a')], [], TODAY)).toEqual([]);
  });
});
