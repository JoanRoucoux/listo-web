import { mealsToShop } from './meals-to-shop';
import { meal } from './menu-fixtures';

const TODAY = '2026-12-24';
const NOTHING = { today: TODAY, cooked: () => false, listed: new Set<string>() };

describe('mealsToShop', () => {
  it('should keep the meals from today on whose shopping is still to do', () => {
    const today = meal('m1', TODAY, 'noon');
    const later = meal('m2', '2026-12-26', 'evening');

    expect(mealsToShop([meal('m0', '2026-12-23', 'evening'), today, later], NOTHING)).toEqual([today, later]);
  });

  it('should leave out a meal that is on a list or already bought', () => {
    const listed = meal('m1', TODAY, 'noon', { shopping: 'listed' });
    const bought = meal('m2', TODAY, 'evening', { shopping: 'bought' });

    expect(mealsToShop([listed, bought], NOTHING)).toEqual([]);
  });

  it('should leave out a meal cooked, or whose recipe the list on screen already holds', () => {
    const cooked = meal('m1', TODAY, 'noon', { recipeId: 'soup' });
    const held = meal('m2', TODAY, 'evening', { recipeId: 'dahl' });

    expect(
      mealsToShop([cooked, held], { today: TODAY, cooked: ({ id }) => id === 'm1', listed: new Set(['dahl']) }),
    ).toEqual([]);
  });
});
