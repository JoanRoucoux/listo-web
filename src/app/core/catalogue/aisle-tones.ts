import { AISLES, type Aisle as AisleTone } from '@joanroucoux/listo-ui/aisle-tag';

import type { Aisle } from '@core/api-client/listoAPI.schemas';

const TONES: Record<Aisle, AisleTone> = {
  'fruits-vegetables': 'r-fl',
  fresh: 'r-frais',
  grocery: 'r-epi',
  frozen: 'r-surg',
  hygiene: 'r-hyg',
  bakery: 'r-boul',
  drinks: 'r-bois',
  cleaning: 'r-entr',
};

export const EVERY_AISLE = Object.keys(TONES) as Aisle[];

export const aisleTone = (aisle: Aisle): AisleTone => TONES[aisle];

export const aisleName = (aisle: Aisle): string => AISLES[TONES[aisle]];

export const orderedAisles = (first: readonly Aisle[]): Aisle[] => [
  ...first,
  ...EVERY_AISLE.filter((aisle) => !first.includes(aisle)),
];

export const namedAisle = (id: Aisle): { id: Aisle; name: string; tone: string } => ({
  id,
  name: aisleName(id),
  tone: aisleTone(id),
});
