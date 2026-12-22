import type { SessionStatus } from '@core/session/session-store';

import { isListHomeOpen, isListOpen } from './list-access-guard';

describe('list access', () => {
  it.each<[SessionStatus, boolean, boolean]>([
    ['ready', true, true],
    ['unreachable', true, false],
    ['signed-out', false, false],
    ['enrolling', false, false],
    ['without-household', false, false],
  ])('should let a %s session on the home: %s, further: %s', (status, home, further) => {
    expect(isListHomeOpen(status)).toBe(home);
    expect(isListOpen(status)).toBe(further);
  });
});
