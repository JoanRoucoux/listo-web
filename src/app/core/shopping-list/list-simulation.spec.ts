import { vi } from 'vitest';

import { type Scenario, simulate } from './list-simulation';

const SHORT: Scenario = { loss: 0, finishing: false, steps: 14, pause: 150, rest: 2_000, size: 3 };
const WIDE: Scenario = { ...SHORT, steps: 20, size: 6 };
const ROUGH: Scenario = { loss: 0.2, finishing: true, steps: 40, pause: 700, rest: 2_000, size: 6 };
const REMOVING: Scenario = { ...ROUGH, removing: true };
const RESTARTING: Scenario = { ...ROUGH, restarting: true };
const BATCHING: Scenario = { ...ROUGH, batching: true };

describe('two members on the lists of two stores, switching at random, with late events, lost requests and lost answers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['short bursts', SHORT, [1, 2, 1206, 1710, 1961]],
    ['longer bursts', WIDE, [714, 764, 793, 1356, 1961]],
    ['a bad network and finished lists', ROUGH, [1, 2, 3, 31, 80, 110]],
    ['more finished lists on a bad network', ROUGH, [4, 5, 6, 7, 8]],
    ['stores removed by the other member', REMOVING, [1, 2, 3, 4, 5, 6, 36]],
    ['several lines changed at once and recipes changed', BATCHING, [1, 2, 3, 4, 5, 6, 7, 8, 9]],
    ['an app closed at any moment', RESTARTING, [1, 2, 3]],
    ['an app closed at other moments', RESTARTING, [4, 5, 6]],
    ['an app closed again and again', RESTARTING, [7, 8, 9, 10]],
  ])('should end with the screen of the server, each addition counted once: %s', async (_case, scenario, seeds) => {
    let removals = 0;
    let interrupted = 0;
    for (const seed of seeds) {
      const outcome = await simulate(seed, scenario);
      const { screen, server, additions, lost, applied, removed } = outcome;

      expect({ seed, screen }).toEqual({ seed, screen: server });
      expect({ seed, applied }).toEqual({ seed, applied: Array<number>(additions - lost).fill(1) });
      removals += removed;
      interrupted += outcome.interrupted;
    }
    expect(removals > 0).toBe(!!scenario.removing);
    expect(interrupted > 0).toBe(!!scenario.restarting);
  });
});
