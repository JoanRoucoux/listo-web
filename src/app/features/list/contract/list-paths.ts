const SEGMENT = '';
const ADD_SEGMENT = 'add';
const AISLES_SEGMENT = 'aisles';
const STORES_SEGMENT = 'stores';

export const LIST_PATHS = {
  segment: SEGMENT,
  addSegment: ADD_SEGMENT,
  aislesSegment: AISLES_SEGMENT,
  storesSegment: STORES_SEGMENT,
  home: `/${SEGMENT}`,
  add: `/${ADD_SEGMENT}`,
  store: (storeId: string): string => `/${STORES_SEGMENT}/${storeId}`,
} as const;
