import {
  NEW_UNIT_CHOICES,
  UNIT_CHOICES,
  boughtRange,
  defaultQuantity,
  formatQuantity,
  quantityPresets,
  quantityRange,
  unitAnswerOf,
  unitChoiceOf,
  unitLabel,
} from './quantity-format';

describe('formatQuantity', () => {
  it.each([
    [6, 'piece', undefined, '×6'],
    [250, 'weight', undefined, '250 g'],
    [1000, 'weight', undefined, '1 kg'],
    [1200, 'weight', undefined, '1,2 kg'],
    [40, 'volume', undefined, '40 cl'],
    [100, 'volume', undefined, '1 L'],
    [150, 'volume', undefined, '1,5 L'],
    [1, 'pack', 'botte', '1 botte'],
    [2, 'pack', 'botte', '2 bottes'],
    [2, 'pack', undefined, '2 paquets'],
    [2, 'pack', 'tête', '2 têtes'],
    [3, 'pack', 'barquette', '3 barquettes'],
  ] as const)('should write %i %s as %s', (quantity, unit, packWord, text) => {
    expect(formatQuantity(quantity, unit, packWord)).toBe(text);
  });
});

describe('quantityRange', () => {
  it.each([
    ['piece', 6, { min: 1, max: 99, step: 1 }],
    ['pack', 1, { min: 1, max: 99, step: 1 }],
    ['weight', 950, { min: 50, max: 5000, step: 50 }],
    ['weight', 1000, { min: 50, max: 5000, step: 250 }],
    ['volume', 90, { min: 10, max: 1000, step: 10 }],
    ['volume', 100, { min: 10, max: 1000, step: 50 }],
  ] as const)('should bound a %s at %i', (unit, value, range) => {
    expect(quantityRange(unit, value)).toEqual(range);
  });

  it('should raise the maximum to a quantity above it', () => {
    expect(quantityRange('piece', 140).max).toBe(140);
  });
});

describe('quantity suggestions', () => {
  it.each([
    ['piece', [1, 2, 6, 12], 1],
    ['weight', [100, 250, 500, 1000], 250],
    ['volume', [20, 50, 100, 150], 50],
    ['pack', [1, 2, 3], 1],
  ] as const)('should offer the values of a %s', (unit, values, usual) => {
    expect(quantityPresets(unit)).toEqual(values);
    expect(defaultQuantity(unit)).toBe(usual);
  });
});

describe('unit choices', () => {
  const PACKS = ['Paquet', 'Boîte', 'Sachet', 'Pot', 'Bouteille', 'Barquette', 'Filet', 'Botte', 'Tête'];

  it('should list the three ways to count and the nine words', () => {
    expect(UNIT_CHOICES.map(({ label }) => label)).toEqual(['À la pièce', 'Au poids', 'Au volume', ...PACKS]);
    expect(NEW_UNIT_CHOICES.map(({ label }) => label)).toEqual(['À la pièce', ...PACKS, 'Au poids', 'Au volume']);
  });

  it.each([
    ['piece', undefined, 'piece', { unit: 'piece' }, 'à la pièce'],
    ['weight', undefined, 'weight', { unit: 'weight' }, 'au poids'],
    ['volume', undefined, 'volume', { unit: 'volume' }, 'au volume'],
    ['pack', 'botte', 'botte', { unit: 'pack', packWord: 'botte' }, 'botte'],
    ['pack', undefined, 'paquet', { unit: 'pack', packWord: 'paquet' }, 'paquet'],
  ] as const)('should read %s %s as one choice', (unit, packWord, chosen, answer, label) => {
    expect(unitChoiceOf(unit, packWord)).toBe(chosen);
    expect(unitAnswerOf(chosen)).toEqual(answer);
    expect(unitLabel(unit, packWord)).toBe(label);
  });
});

describe('boughtRange', () => {
  it.each([
    ['weight', 90, { min: 10, step: 10 }],
    ['weight', 500, { min: 10, step: 50 }],
    ['weight', 2000, { min: 10, step: 250 }],
    ['volume', 80, { min: 5, step: 5 }],
    ['volume', 150, { min: 5, step: 50 }],
    ['piece', 2, { min: 1, step: 1 }],
    ['pack', 2, { min: 1, step: 1 }],
  ] as const)('should step a %s of %i', (unit, value, range) => {
    expect(boughtRange(unit, value)).toEqual(range);
  });
});
