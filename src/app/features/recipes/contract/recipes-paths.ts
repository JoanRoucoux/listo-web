const SEGMENT = 'recipes';
const CREATE_SEGMENT = 'new';
const EDIT_SEGMENT = 'edit';
const COOK_SEGMENT = 'cook';

export const RECIPES_PATHS = {
  segment: SEGMENT,
  createSegment: CREATE_SEGMENT,
  editSegment: EDIT_SEGMENT,
  cookSegment: COOK_SEGMENT,
  timerParam: 'timer',
  mealParam: 'meal',
  home: `/${SEGMENT}`,
  create: `/${SEGMENT}/${CREATE_SEGMENT}`,
  detail: (recipeId: string): string => `/${SEGMENT}/${recipeId}`,
  edit: (recipeId: string): string => `/${SEGMENT}/${recipeId}/${EDIT_SEGMENT}`,
  cook: (recipeId: string): string => `/${SEGMENT}/${recipeId}/${COOK_SEGMENT}`,
} as const;
