const SEGMENT = '';
const ADD_SEGMENT = 'add';
const AISLES_SEGMENT = 'aisles';
const STORES_SEGMENT = 'stores';
const ARTICLES_SEGMENT = 'articles';

export type ListArticlesState = { fromList: true };

export const LIST_PATHS = {
  segment: SEGMENT,
  addSegment: ADD_SEGMENT,
  aislesSegment: AISLES_SEGMENT,
  storesSegment: STORES_SEGMENT,
  articlesSegment: ARTICLES_SEGMENT,
  home: `/${SEGMENT}`,
  articles: `/${ARTICLES_SEGMENT}`,
  store: (storeId: string): string => `/${STORES_SEGMENT}/${storeId}`,
} as const;
