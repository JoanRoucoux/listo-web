const SEGMENT = 'past-lists';

export const HISTORY_PATHS = {
  segment: SEGMENT,
  home: `/${SEGMENT}`,
  detail: (listId: string): string => `/${SEGMENT}/${listId}`,
  finishedState: 'finished',
  fromListsState: 'fromLists',
} as const;
