import { Measure, Unit } from '@core/api-client/listoAPI.schemas';

import {
  MEASURES,
  agoLabel,
  amountLabel,
  defaultAmount,
  ingredientCount,
  measureOfUnit,
  minutesLabel,
  parseAmount,
  portionLabel,
  scaledAmount,
  servingCount,
  stepAmount,
  stepCount,
  stepMinutes,
  unitOfMeasure,
} from './measure-format';

describe('measure format', () => {
  it.each<[Measure, number | undefined, string | undefined, string]>([
    ['piece', 1, undefined, '×1'],
    ['piece', 0.25, undefined, '×¼'],
    ['piece', 0.5, undefined, '×½'],
    ['piece', 1.75, undefined, '×1¾'],
    ['piece', 1.33, undefined, '×1,33'],
    ['weight', 200, undefined, '200 g'],
    ['weight', 2.5, undefined, '2,5 g'],
    ['weight', 1000, undefined, '1 kg'],
    ['weight', 1250, undefined, '1,25 kg'],
    ['volume', 40, undefined, '40 cl'],
    ['volume', 100, undefined, '1 L'],
    ['volume', 150, undefined, '1,5 L'],
    ['pack', 1, undefined, '1 paquet'],
    ['pack', 2, 'boîte', '2 boîtes'],
    ['pack', 1.5, 'botte', '1½ botte'],
    ['pack', 0.5, 'tête', '½ tête'],
    ['tablespoon', 2, undefined, '2 c. à soupe'],
    ['teaspoon', 0.5, undefined, '½ c. à café'],
    ['clove', 1, undefined, '1 gousse'],
    ['clove', 3, undefined, '3 gousses'],
    ['pinch', 1, undefined, '1 pincée'],
    ['pinch', 2, undefined, '2 pincées'],
    ['piece', undefined, undefined, 'à votre goût'],
    ['pinch', undefined, undefined, 'à votre goût'],
  ])('should word %s %s', (measure, amount, packWord, label) => {
    expect(amountLabel(measure, amount, packWord)).toBe(label);
  });

  it.each<[Measure, number, number, number, number]>([
    ['piece', 1.33, 4, 4, 1.33],
    ['piece', 2, 4, 2, 1],
    ['piece', 1, 4, 2, 0.25 * 2],
    ['piece', 1, 4, 5, 1.25],
    ['piece', 1, 20, 1, 0.25],
    ['pack', 2, 4, 3, 1.5],
    ['weight', 300, 4, 6, 450],
    ['weight', 200, 3, 4, 270],
    ['weight', 40, 4, 3, 30],
    ['weight', 100, 4, 3, 75],
    ['weight', 10, 4, 3, 7.5],
    ['weight', 1, 4, 1, 0.5],
    ['volume', 40, 4, 6, 60],
    ['volume', 20, 4, 3, 15],
    ['volume', 10, 4, 3, 7.5],
    ['volume', 1, 20, 1, 0.5],
    ['tablespoon', 2, 4, 3, 1.5],
    ['teaspoon', 1, 4, 1, 0.25],
    ['teaspoon', 1, 20, 1, 0.25],
    ['clove', 2, 4, 3, 2],
    ['pinch', 1, 4, 2, 1],
  ])('should scale %s %s from %i to %i portions', (measure, amount, from, to, expected) => {
    expect(scaledAmount(measure, amount, from, to)).toBe(expected);
  });

  it('should word an ingredient for the chosen portions', () => {
    expect(portionLabel({ measure: 'weight', amount: 300 }, 4, 6)).toBe('450 g');
    expect(portionLabel({ measure: 'pack', amount: 2, packWord: 'boîte' }, 4, 2)).toBe('1 boîte');
    expect(portionLabel({ measure: 'piece' }, 4, 8)).toBe('à votre goût');
  });

  it.each<[number, string]>([
    [15, '15 min'],
    [60, '1 h'],
    [65, '1 h 05'],
    [90, '1 h 30'],
  ])('should word %i minutes', (minutes, label) => {
    expect(minutesLabel(minutes)).toBe(label);
  });

  it.each<[number, string]>([
    [-1, 'aujourd’hui'],
    [0, 'aujourd’hui'],
    [1, 'hier'],
    [2, 'il y a 2 jours'],
    [13, 'il y a 13 jours'],
    [14, 'il y a 2 semaines'],
    [59, 'il y a 8 semaines'],
    [60, 'il y a 2 mois'],
    [400, 'il y a 13 mois'],
  ])('should word a day %i days ago', (days, words) => {
    expect(agoLabel(days)).toBe(words);
  });

  it('should agree the counted words', () => {
    expect([ingredientCount(1), ingredientCount(9)]).toEqual(['1 ingrédient', '9 ingrédients']);
    expect([stepCount(0), stepCount(1), stepCount(5)]).toEqual(['0 étape', '1 étape', '5 étapes']);
    expect([servingCount(1), servingCount(4)]).toEqual(['1 portion', '4 portions']);
  });

  it.each<[string, number | undefined]>([
    ['200', 200],
    [' 2,5 ', 2.5],
    ['2.5', 2.5],
    ['0,01', 0.01],
    ['99999', 99999],
    ['', undefined],
    ['0', undefined],
    ['-1', undefined],
    ['1,234', undefined],
    ['100000', undefined],
    ['1e3', undefined],
    ['deux', undefined],
  ])('should read the amount typed as %j', (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it.each<[number, number, number]>([
    [1, 2, 2],
    [1, 0, 0.75],
    [0.25, 1.25, 0.5],
    [0.75, 1.75, 1],
    [0.5, -0.5, 0.25],
    [1.5, 2.5, 2],
    [1.5, 0.5, 1],
    [3, 2, 2],
    [2, 1, 1],
  ])('should step from %f toward %f', (current, asked, next) => {
    expect(stepAmount(current, asked)).toBe(next);
  });

  it.each<[number, number, number]>([
    [0, 1, 5],
    [7, 8, 10],
    [7, 6, 5],
    [5, 4, 0],
    [40, 41, 45],
    [1440, 1441, 1440],
  ])('should step the minutes from %i toward %i', (current, asked, next) => {
    expect(stepMinutes(current, asked)).toBe(next);
  });

  it('should propose a measure for each unit and count each measure in a unit', () => {
    expect(Object.values(Unit).map(measureOfUnit)).toEqual(['piece', 'weight', 'volume', 'pack']);
    expect(MEASURES.map(unitOfMeasure)).toEqual([
      'piece',
      'weight',
      'volume',
      'pack',
      'piece',
      'piece',
      'pack',
      'piece',
    ]);
    expect(MEASURES.map(defaultAmount)).toEqual([1, 100, 10, 1, 1, 1, 1, 1]);
  });
});
