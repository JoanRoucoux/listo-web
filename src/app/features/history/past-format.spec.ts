import { vi } from 'vitest';

import { pastDay, timeLabel } from './past-format';

describe('past formats', () => {
  it.each([
    [5, '5\u00a0min'],
    [59, '59\u00a0min'],
    [60, '1\u00a0h'],
    [65, '1\u00a0h\u00a005'],
    [240, '4\u00a0h'],
  ])('should word %i minutes', (minutes, text) => {
    expect(timeLabel(minutes)).toBe(text);
  });

  it('should tell the local day in words, with the year when it is not this one', () => {
    expect(pastDay('2026-12-19T12:00:00Z', '2026-12-23')).toBe('Samedi 19 décembre');
    expect(pastDay('2025-11-01T12:00:00Z', '2026-12-23')).toBe('Samedi 1er novembre 2025');
  });

  it('should tell the local day of a list finished late in the evening', () => {
    vi.stubEnv('TZ', 'Europe/Paris');

    expect(pastDay('2026-12-19T23:30:00Z', '2026-12-23')).toBe('Dimanche 20 décembre');

    vi.unstubAllEnvs();
  });
});
