import { isMenuOpen } from './menu-access-guard';

describe('isMenuOpen', () => {
  it('opens the menu to a ready session only', () => {
    expect(isMenuOpen('ready')).toBe(true);
    expect(isMenuOpen('signed-out')).toBe(false);
  });
});
