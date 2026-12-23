import type { Unit } from '@core/api-client/listoAPI.schemas';

export type QuantityScreen = 'add' | 'edit';
export type QuantityRange = { min: number; max: number; step: number };

const SMALL_PACKS = [1, 2, 3];
const PIECES = [1, 2, 6, 12];

const PRESETS: Record<QuantityScreen, Record<Unit, number[]>> = {
  add: { piece: PIECES, weight: [100, 250, 500, 1000], volume: [20, 50, 100, 150], pack: SMALL_PACKS },
  edit: { piece: PIECES, weight: [250, 500, 1000], volume: [50, 100, 150], pack: SMALL_PACKS },
};

const DEFAULTS: Record<Unit, number> = { piece: 1, weight: 250, volume: 50, pack: 1 };

const RANGES: Record<Unit, (value: number) => QuantityRange> = {
  piece: () => ({ min: 1, max: 99, step: 1 }),
  pack: () => ({ min: 1, max: 99, step: 1 }),
  weight: (value) => ({ min: 50, max: 5000, step: value < 1000 ? 50 : 250 }),
  volume: (value) => ({ min: 10, max: 1000, step: value < 100 ? 10 : 50 }),
};

const decimal = (value: number): string => String(value).replace('.', ',');

const FORMATS: Record<Unit, (quantity: number, packWord: string) => string> = {
  piece: (quantity) => `×${quantity}`,
  weight: (quantity) => (quantity >= 1000 ? `${decimal(quantity / 1000)} kg` : `${quantity} g`),
  volume: (quantity) => (quantity >= 100 ? `${decimal(quantity / 100)} L` : `${quantity} cl`),
  pack: (quantity, packWord) => `${quantity} ${packWord}${quantity >= 2 ? 's' : ''}`,
};

export const formatQuantity = (quantity: number, unit: Unit, packWord = 'paquet'): string =>
  FORMATS[unit](quantity, packWord);

export const quantityRange = (unit: Unit, value: number): QuantityRange => {
  const range = RANGES[unit](value);
  return { ...range, max: Math.max(range.max, value) };
};

export const quantityPresets = (unit: Unit, screen: QuantityScreen): number[] => PRESETS[screen][unit];

export const defaultQuantity = (unit: Unit): number => DEFAULTS[unit];

export const boughtRange = (unit: Unit, value: number): Omit<QuantityRange, 'max'> => {
  if (unit === 'weight') {
    return { min: 10, step: value <= 100 ? 10 : value < 1000 ? 50 : 250 };
  }
  if (unit === 'volume') {
    return { min: 5, step: value <= 100 ? 5 : 50 };
  }
  return { min: 1, step: 1 };
};
