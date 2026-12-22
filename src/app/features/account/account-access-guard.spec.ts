import { isAccountOpen } from './account-access-guard';

describe('account access', () => {
  it('should open the account to a ready member only', () => {
    expect(isAccountOpen('ready')).toBe(true);
    expect(isAccountOpen('without-household')).toBe(false);
    expect(isAccountOpen('unreachable')).toBe(false);
  });
});
