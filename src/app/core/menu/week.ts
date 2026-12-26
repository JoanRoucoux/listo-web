import type { Meal } from '@core/api-client/listoAPI.schemas';

export type Slot = { meal: Meal; offset: number } | undefined;

export type StretchRefusal = 'taken' | 'sunday';

export const SLOTS_A_WEEK = 14;
export const MOST_MEALS = 3;
const AFTERNOON_HOUR = 15;

const WEEK_PARAM = /^\d{4}-\d{2}-\d{2}$/;
const FIRST_YEAR = 2000;
const LAST_YEAR = 2999;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const two = (value: number): string => String(value).padStart(2, '0');

const dateOf = (day: string): Date => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date, 12);
};

export const localDay = (date: Date): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export const addDays = (day: string, count: number): string => {
  const date = dateOf(day);
  date.setDate(date.getDate() + count);
  return localDay(date);
};

export const weekdayOf = (day: string): number => (dateOf(day).getDay() + 6) % 7;

export const mondayOf = (day: string): string => addDays(day, -weekdayOf(day));

export const daysBetween = (from: string, to: string): number =>
  Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / DAY_MS);

export const untilNextDay = (now: Date): number =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();

export const untilNextTurn = (now: Date): number =>
  isAfternoon(now)
    ? untilNextDay(now)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate(), AFTERNOON_HOUR).getTime() - now.getTime();

export const isAfternoon = (now: Date): boolean => now.getHours() >= AFTERNOON_HOUR;

export const coveredSlots = (first: Pick<Meal, 'day' | 'slot'>, meals: number): Pick<Meal, 'day' | 'slot'>[] => {
  const start = first.slot === 'evening' ? 1 : 0;
  return Array.from({ length: meals }, (_, offset) => ({
    day: addDays(first.day, Math.floor((start + offset) / 2)),
    slot: (start + offset) % 2 ? 'evening' : 'noon',
  }));
};

export const parseWeek = (asked: string | null, today: string): string => {
  const year = Number(asked?.slice(0, 4));
  const usable =
    !!asked &&
    WEEK_PARAM.test(asked) &&
    year >= FIRST_YEAR &&
    year <= LAST_YEAR &&
    localDay(dateOf(asked)) === asked &&
    mondayOf(asked) === asked;
  return usable ? asked : mondayOf(today);
};

export const weekdayName = (day: string): string => WEEKDAYS[weekdayOf(day)]!;

export const dayLabel = (day: string): string => {
  const date = dateOf(day);
  return `${date.getDate() === 1 ? '1er' : date.getDate()} ${MONTHS[date.getMonth()]}`;
};

export const weekLabel = (week: string, today: string): string => {
  const year = week.slice(0, 4);
  return `semaine du ${dayLabel(week)}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
};

const NEAR_WEEKS: Readonly<Record<number, string>> = {
  '-7': 'Semaine dernière',
  0: 'Cette semaine',
  7: 'Semaine prochaine',
};

export const weekTitle = (week: string, today: string): string => weekLabel(week, today).replace(/^s/, 'S');

export const weekName = (week: string, today: string): string =>
  NEAR_WEEKS[daysBetween(mondayOf(today), week)] ?? weekTitle(week, today);

export const weekSpan = (week: string, today: string): string => {
  const sunday = addDays(week, 6);
  const from = week.slice(0, 7) === sunday.slice(0, 7) ? dayLabel(week).split(' ')[0] : dayLabel(week);
  const year = sunday.slice(0, 4) === today.slice(0, 4) ? '' : ` ${sunday.slice(0, 4)}`;
  return `Du ${from} au ${dayLabel(sunday)}${year}`;
};

export const slotIndex = (week: string, { day, slot }: Pick<Meal, 'day' | 'slot'>): number =>
  daysBetween(week, day) * 2 + (slot === 'evening' ? 1 : 0);

export const weekSlots = (week: string, meals: readonly Meal[]): Slot[] => {
  const slots: Slot[] = Array(SLOTS_A_WEEK).fill(undefined);
  for (const meal of meals) {
    const first = slotIndex(week, meal);
    for (let offset = 0; offset < meal.meals && first + offset < SLOTS_A_WEEK; offset += 1) {
      slots[first + offset] = { meal, offset };
    }
  }
  return slots;
};

export const stretchRefusal = (
  slots: readonly Slot[],
  week: string,
  meal: Meal,
  count: number,
): StretchRefusal | undefined => {
  const first = slotIndex(week, meal);
  for (let index = first; index < first + count; index += 1) {
    if (index >= SLOTS_A_WEEK) {
      return 'sunday';
    }
    const other = slots[index];
    if (other && other.meal.id !== meal.id) {
      return 'taken';
    }
  }
  return undefined;
};
