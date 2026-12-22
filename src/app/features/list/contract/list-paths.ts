const SEGMENT = '';
const ADD_SEGMENT = 'add';
const AISLES_SEGMENT = 'aisles';

export const LIST_PATHS = {
  segment: SEGMENT,
  addSegment: ADD_SEGMENT,
  aislesSegment: AISLES_SEGMENT,
  home: `/${SEGMENT}`,
  add: `/${ADD_SEGMENT}`,
  aisles: `/${AISLES_SEGMENT}`,
} as const;
