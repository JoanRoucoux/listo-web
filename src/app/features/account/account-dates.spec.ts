import { frenchDay, frenchSince } from './account-dates';

const NOW = new Date('2026-12-22T12:00:00');

describe('account dates', () => {
  it.each([
    ['2026-11-15T10:00:00', '15 nov.'],
    ['2025-11-15T10:00:00', '15 nov. 2025'],
  ])('should write %s as %s', (date, expected) => {
    expect(frenchDay(date, NOW)).toBe(expected);
  });

  it.each([
    ['2026-12-22T00:10:00', 'aujourd’hui'],
    ['2026-12-23T00:10:00', 'aujourd’hui'],
    ['2026-12-21T23:50:00', 'hier'],
    ['2026-12-19T12:00:00', 'il y a 3 jours'],
    ['2026-11-01T12:00:00', 'le 1er nov.'],
  ])('should tell how long ago %s was: %s', (date, expected) => {
    expect(frenchSince(date, NOW)).toBe(expected);
  });
});
