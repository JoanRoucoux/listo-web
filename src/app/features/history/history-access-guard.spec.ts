import { isHistoryOpen } from './history-access-guard';

describe('isHistoryOpen', () => {
  it('should open to a member only', () => {
    expect(isHistoryOpen('ready')).toBe(true);
    expect(isHistoryOpen('signed-out')).toBe(false);
  });
});
