import { Measure, Unit } from '@core/api-client/listoAPI.schemas';

export type Portion = { measure: Measure; amount?: number; packWord?: string };

export const MEASURES: readonly Measure[] = Object.values(Measure);

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
const AMOUNT = /^\d{1,5}(\.\d{1,2})?$/;
const LARGEST_AMOUNT = 99_999;
const LONGEST_MINUTES = 1_440;
const MINUTE_STEP = 5;

const rounded = (value: number): number => Math.round(value * 100) / 100;

const decimal = (value: number): string => String(rounded(value)).replace('.', ',');

const fraction = (value: number): string => {
  const whole = Math.floor(value);
  const glyph = FRACTIONS[String(rounded(value - whole))];
  return glyph ? `${whole || ''}${glyph}` : decimal(value);
};

const counted = (value: number, word: string): string => `${fraction(value)} ${word}${value >= 2 ? 's' : ''}`;

const LABELS: Record<Measure, (amount: number, packWord: string) => string> = {
  piece: (amount) => `×${fraction(amount)}`,
  weight: (amount) => (amount >= 1000 ? `${decimal(amount / 1000)} kg` : `${decimal(amount)} g`),
  volume: (amount) => (amount >= 100 ? `${decimal(amount / 100)} L` : `${decimal(amount)} cl`),
  pack: (amount, packWord) => counted(amount, packWord),
  tablespoon: (amount) => `${fraction(amount)} c. à soupe`,
  teaspoon: (amount) => `${fraction(amount)} c. à café`,
  clove: (amount) => counted(amount, 'gousse'),
  pinch: (amount) => counted(amount, 'pincée'),
};

const nearest = (value: number, step: number): number => Math.max(step, Math.round(value / step) * step);

const quarter = (value: number): number => nearest(value, 0.25);

const ROUNDINGS: Record<Measure, (value: number) => number> = {
  piece: quarter,
  weight: (value) => nearest(value, value < 10 ? 0.5 : value < 100 ? 5 : 10),
  volume: (value) => nearest(value, value < 10 ? 0.5 : 5),
  pack: quarter,
  tablespoon: quarter,
  teaspoon: quarter,
  clove: Math.ceil,
  pinch: Math.ceil,
};

const UNITS: Record<Measure, Unit> = {
  piece: 'piece',
  weight: 'weight',
  volume: 'volume',
  pack: 'pack',
  tablespoon: 'piece',
  teaspoon: 'piece',
  clove: 'pack',
  pinch: 'piece',
};

export const amountLabel = (measure: Measure, amount: number | undefined, packWord = 'paquet'): string =>
  amount === undefined ? 'à votre goût' : LABELS[measure](amount, packWord);

export const scaledAmount = (measure: Measure, amount: number, from: number, to: number): number =>
  from === to ? amount : ROUNDINGS[measure]((amount * to) / from);

export const portionLabel = ({ measure, amount, packWord }: Portion, from: number, to: number): string =>
  amountLabel(measure, amount === undefined ? undefined : scaledAmount(measure, amount, from, to), packWord);

export const minutesLabel = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) {
    return `${rest} min`;
  }
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
};

const plural = (count: number, word: string): string => `${count} ${word}${count >= 2 ? 's' : ''}`;

export const ingredientCount = (count: number): string => plural(count, 'ingrédient');

export const stepCount = (count: number): string => plural(count, 'étape');

export const servingCount = (count: number): string => plural(count, 'portion');

export const parseAmount = (typed: string): number | undefined => {
  const text = typed.trim().replace(',', '.');
  const amount = AMOUNT.test(text) ? Number(text) : 0;
  return amount > 0 && amount <= LARGEST_AMOUNT ? amount : undefined;
};

export const stepAmount = (current: number, asked: number): number => {
  if (asked > current) {
    return current < 1 ? rounded(Math.min(1, current + 0.25)) : Math.floor(current) + 1;
  }
  return current <= 1 ? Math.max(0.25, rounded(current - 0.25)) : Math.ceil(current) - 1;
};

export const stepMinutes = (current: number, asked: number): number => {
  const steps = current / MINUTE_STEP;
  const next = asked > current ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return Math.min(LONGEST_MINUTES, Math.max(0, next * MINUTE_STEP));
};

export const measureOfUnit = (unit: Unit): Measure => unit;

export const unitOfMeasure = (measure: Measure): Unit => UNITS[measure];

export const defaultAmount = (measure: Measure): number => (measure === 'weight' ? 100 : measure === 'volume' ? 10 : 1);

export const agoLabel = (days: number): string => {
  if (days < 1) {
    return 'aujourd’hui';
  }
  if (days === 1) {
    return 'hier';
  }
  if (days < 14) {
    return `il y a ${days} jours`;
  }
  return days < 60 ? `il y a ${Math.floor(days / 7)} semaines` : `il y a ${Math.floor(days / 30)} mois`;
};
