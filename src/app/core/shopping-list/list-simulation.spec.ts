import { vi } from 'vitest';

import { type Scenario, simulate } from './list-simulation';

const SHORT: Scenario = { loss: 0, finishing: false, steps: 14, pause: 150, rest: 2_000, size: 3 };
const WIDE: Scenario = { ...SHORT, steps: 20, size: 6 };
const ROUGH: Scenario = { loss: 0.2, finishing: true, steps: 40, pause: 700, rest: 2_000, size: 6 };

describe('two members on one list, with late events, lost requests and lost answers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['short bursts', SHORT, [1, 2, 1206, 1710, 1961]],
    ['longer bursts', WIDE, [714, 764, 793, 1356, 1961]],
    ['a bad network and finished lists', ROUGH, [1, 2, 3, 31, 80, 110]],
  ])('should end with the screen of the server, each addition counted once: %s', async (_case, scenario, seeds) => {
    for (const seed of seeds) {
      const { screen, server, additions, applied } = await simulate(seed, scenario);

      expect({ seed, screen }).toEqual({ seed, screen: server });
      expect({ seed, applied }).toEqual({ seed, applied: Array<number>(additions).fill(1) });
    }
  });
});
