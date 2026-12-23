import type { Sticker } from '@core/api-client/listoAPI.schemas';

import { earnedDay, earnedShortDay, freshAt, knownStickers } from './stickers';

const sticker = (code: string, earnedAt?: string): Sticker =>
  ({ code, earnedAt, progress: earnedAt ? 1 : 0, goal: 1 }) as Sticker;

describe('stickers', () => {
  it('should skip a code this version does not know and keep the order of the server', () => {
    const shown = knownStickers([sticker('express'), sticker('from-the-future'), sticker('first-list')]);

    expect(shown.map(({ code }) => code)).toEqual(['express', 'first-list']);
  });

  it('should keep as fresh the stickers earned at that very instant, however it is written', () => {
    const earned = [
      sticker('first-list', '2026-12-23T10:00:00.123456Z'),
      sticker('express', '2026-12-23T11:00:00.123456+01:00'),
      sticker('together', '2026-12-20T10:00:00Z'),
      sticker('well-ordered'),
    ];

    expect(freshAt(earned, '2026-12-23T10:00:00.123456Z').map(({ code }) => code)).toEqual(['first-list', 'express']);
    expect(freshAt(earned, '2026-12-23T10:00:01Z')).toEqual([]);
    expect(freshAt(earned, undefined)).toEqual([]);
  });

  it('should tell the local day in words, with the year when it is not this one', () => {
    expect(earnedDay('2026-12-01T12:00:00Z', '2026-12-23')).toBe('1er décembre');
    expect(earnedDay('2025-11-15T12:00:00Z', '2026-12-23')).toBe('15 novembre 2025');
    expect(earnedShortDay('2026-11-15T12:00:00Z', '2026-12-23')).toBe('15 nov.');
    expect(earnedShortDay('2025-12-01T12:00:00Z', '2026-12-23')).toBe('1er déc. 2025');
  });
});
