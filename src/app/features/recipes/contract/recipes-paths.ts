const SEGMENT = 'recipes';
const CREATE_SEGMENT = 'new';
const EDIT_SEGMENT = 'edit';

export const RECIPES_PATHS = {
  segment: SEGMENT,
  createSegment: CREATE_SEGMENT,
  editSegment: EDIT_SEGMENT,
  home: `/${SEGMENT}`,
  create: `/${SEGMENT}/${CREATE_SEGMENT}`,
  detail: (recipeId: string): string => `/${SEGMENT}/${recipeId}`,
  edit: (recipeId: string): string => `/${SEGMENT}/${recipeId}/${EDIT_SEGMENT}`,
} as const;
