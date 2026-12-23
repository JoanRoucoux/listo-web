import { type Route } from '@playwright/test';

import { type Article } from './listo-list';

export type PastItem = Pick<Article, 'name' | 'aisle' | 'unit' | 'packWord'> & { articleId: string; quantity: number };

export type PastList = { id: string; storeId: string; finishedAt: string; minutes?: number; items: PastItem[] };

export type Recap = PastList & { recordMinutes?: number; carried: number; completeRecipes: number };

export type Sticker = { code: string; earnedAt?: string; progress: number; goal: number };

export type Notebook = { streak: number; weekListDone: boolean; weekMenuDone: boolean; stickers: Sticker[] };

export type HistoryState = {
  past: PastList[];
  recaps: Record<string, Recap>;
  usual: Article[];
  notebook: Notebook;
};

const GOALS: Record<string, number> = {
  'first-list': 1,
  together: 2,
  'nothing-forgotten': 1,
  'ten-cooked': 10,
  'menu-kept': 1,
  'second-store': 2,
  'first-import': 1,
  'five-weeks': 5,
  'early-bird': 1,
  'twenty-recipes': 20,
  'well-ordered': 1,
  'clever-cupboard': 10,
  'something-new': 10,
  'golden-menu': 4,
  express: 1,
  'ten-weeks': 10,
  'bigger-household': 3,
  'three-stores': 3,
  'fifty-recipes': 50,
  'fifty-lists': 50,
  favourites: 5,
  'morning-person': 5,
  'full-menu': 7,
  'as-a-team': 5,
};

export const notebookOf = (earned: Record<string, string> = {}, streak = 0): Notebook => ({
  streak,
  weekListDone: streak > 0,
  weekMenuDone: false,
  stickers: Object.entries(GOALS).map(([code, goal]) => ({
    code,
    goal,
    earnedAt: earned[code],
    progress: earned[code] ? goal : Math.floor(goal / 2),
  })),
});

export const historyState = (): HistoryState => ({ past: [], recaps: {}, usual: [], notebook: notebookOf() });

export const answerHistory = (state: HistoryState, route: Route, key: string): Promise<void> | undefined => {
  const storeId = new URL(route.request().url()).searchParams.get('storeId');
  if (key === 'GET /lists') {
    return route.fulfill({ json: state.past.filter((list) => list.storeId === storeId) });
  }
  if (key === 'GET /articles/usual') {
    return route.fulfill({ json: state.usual });
  }
  if (key === 'GET /notebook') {
    return route.fulfill({ json: state.notebook });
  }
  const [, listId] = /^GET \/lists\/([^/]+)$/.exec(key) ?? [];
  if (!listId) {
    return undefined;
  }
  if (listId.length < 32 && !state.recaps[listId]) {
    return route.fulfill({
      status: 400,
      contentType: 'application/problem+json',
      body: JSON.stringify({ status: 400 }),
    });
  }
  const recap = state.recaps[listId];
  return recap
    ? route.fulfill({ json: recap })
    : route.fulfill({
        status: 404,
        contentType: 'application/problem+json',
        body: JSON.stringify({ status: 404, code: 'list-not-found' }),
      });
};
