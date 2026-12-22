import { Aisle } from '@core/api-client/listoAPI.schemas';

import { EVERY_AISLE, aisleName, aisleTone, orderedAisles } from './aisle-tones';

describe('aisles', () => {
  it('should give every aisle of the contract its colour and name', () => {
    expect(EVERY_AISLE).toEqual(Object.values(Aisle));
    expect(EVERY_AISLE.map(aisleTone)).toEqual([
      'r-fl',
      'r-frais',
      'r-epi',
      'r-surg',
      'r-hyg',
      'r-boul',
      'r-bois',
      'r-entr',
    ]);
    expect(aisleName('fruits-vegetables')).toBe('Fruits et légumes');
  });

  it('should put the aisles of the store first, the others in the order of the contract', () => {
    expect(orderedAisles(['frozen', 'fresh'])).toEqual([
      'frozen',
      'fresh',
      'fruits-vegetables',
      'grocery',
      'hygiene',
      'bakery',
      'drinks',
      'cleaning',
    ]);
  });
});
