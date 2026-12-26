import { vi } from 'vitest';

import type { Meal } from '@core/api-client/listoAPI.schemas';

import {
  addDays,
  dayLabel,
  daysBetween,
  localDay,
  mondayOf,
  parseWeek,
  stretchRefusal,
  untilNextDay,
  weekLabel,
  weekName,
  weekSlots,
  weekSpan,
  weekdayName,
} from './week';

const WEEK = '2026-12-21';

const meal = (id: string, day: string, slot: Meal['slot'], meals = 1): Meal => ({
  id,
  recipeId: id,
  name: id,
  servings: 4,
  day,
  slot,
  meals,
});

describe.each(['Europe/Paris', 'America/Los_Angeles', 'Pacific/Auckland'])('week in %s', (zone) => {
  beforeEach(() => void vi.stubEnv('TZ', zone));
  afterEach(() => void vi.unstubAllEnvs());

  it('should name the day of the phone, never the day of UTC', () => {
    expect(localDay(new Date(2026, 11, 27, 23, 59, 59))).toBe('2026-12-27');
    expect(localDay(new Date(2026, 11, 28, 0, 0))).toBe('2026-12-28');
  });

  it('should find the Monday across a year and a change of clock', () => {
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    expect(mondayOf('2026-03-29')).toBe('2026-03-23');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
    expect(addDays('2026-04-04', 1)).toBe('2026-04-05');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(daysBetween('2026-03-27', '2026-04-24')).toBe(28);
  });

  it('should wait until the next local midnight', () => {
    expect(untilNextDay(new Date(2026, 11, 27, 23, 59, 30))).toBe(30_000);
  });
});

describe('week', () => {
  it('should keep the asked week only when it is a Monday it can ask for', () => {
    const today = '2026-12-23';

    expect(parseWeek('2027-01-04', today)).toBe('2027-01-04');
    expect(parseWeek('2000-01-03', today)).toBe('2000-01-03');
    for (const asked of [null, '', 'x', '2026-12-23', '2026-02-30', '2026-13-07', '1999-12-27', '3000-01-06']) {
      expect(parseWeek(asked, today)).toBe(WEEK);
    }
  });

  it('should word days and weeks, with the year only when it is another one', () => {
    expect(weekdayName('2026-12-21')).toBe('lundi');
    expect(weekdayName('2026-12-27')).toBe('dimanche');
    expect(dayLabel('2027-01-01')).toBe('1er janvier');
    expect(dayLabel('2026-12-21')).toBe('21 décembre');
    expect(weekLabel(WEEK, '2026-12-23')).toBe('semaine du 21 décembre');
    expect(weekLabel(WEEK, '2027-01-02')).toBe('semaine du 21 décembre 2026');
  });

  it('should spread the meals and their leftovers over the slots of the week', () => {
    const slots = weekSlots(WEEK, [meal('curry', '2026-12-21', 'evening', 3), meal('soup', '2026-12-27', 'noon')]);

    expect(slots).toHaveLength(14);
    expect(slots.map((slot) => slot && `${slot.meal.id} ${slot.offset}`)).toEqual([
      undefined,
      'curry 0',
      'curry 1',
      'curry 2',
      ...Array(8).fill(undefined),
      'soup 0',
      undefined,
    ]);
  });

  it('should say why the server would refuse a longer meal', () => {
    const curry = meal('curry', '2026-12-21', 'evening', 2);
    const last = meal('last', '2026-12-27', 'evening');
    const slots = weekSlots(WEEK, [curry, meal('soup', '2026-12-22', 'evening'), last]);

    expect(stretchRefusal(slots, WEEK, curry, 3)).toBe('taken');
    expect(stretchRefusal(slots, WEEK, curry, 1)).toBeUndefined();
    expect(stretchRefusal(slots, WEEK, last, 2)).toBe('sunday');
    expect(stretchRefusal(weekSlots(WEEK, [curry]), WEEK, curry, 3)).toBeUndefined();
  });

  it.each([
    ['2026-12-21', 'Cette semaine', 'Du 21 au 27 décembre'],
    ['2026-12-14', 'Semaine dernière', 'Du 14 au 20 décembre'],
    ['2026-12-28', 'Semaine prochaine', 'Du 28 décembre au 3 janvier 2027'],
    ['2026-11-30', 'Semaine du 30 novembre', 'Du 30 novembre au 6 décembre'],
    ['2025-12-01', 'Semaine du 1er décembre 2025', 'Du 1er au 7 décembre 2025'],
  ])('should name and span the week of %s', (week, name, span) => {
    expect(weekName(week, '2026-12-23')).toBe(name);
    expect(weekSpan(week, '2026-12-23')).toBe(span);
  });
});
