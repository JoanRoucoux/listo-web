import type { ListAddition, ShoppingList } from '@core/api-client/listoAPI.schemas';

export type ListedRecipe = { recipeId: string; name: string; servings: number; total: number; missing: string[] };

export const listedRecipes = (list: ShoppingList | undefined): ListedRecipe[] =>
  (list?.recipes ?? []).flatMap(({ recipeId, name, servings }) => {
    const items = list!.items.filter(({ recipeIds }) => recipeIds?.includes(recipeId));
    const missing = items.filter(({ takenAt }) => !takenAt).map((item) => item.name);
    return items.length ? [{ recipeId, name, servings, total: items.length, missing }] : [];
  });

export const recipeNames = (
  list: Pick<ShoppingList, 'recipes'> | undefined,
): ((recipeIds?: readonly string[]) => string | undefined) => {
  const names = new Map((list?.recipes ?? []).map(({ recipeId, name }) => [recipeId, name]));
  return (recipeIds) => (recipeIds ?? []).flatMap((id) => names.get(id) ?? []).join(', ') || undefined;
};

export type Restore = Omit<ListAddition, 'mutationId'> & { storeId: string };

export const takenBack = (
  storeId: string,
  before: ShoppingList,
  after: ShoppingList,
  recipeId: string,
): Restore | undefined => {
  const left = new Map(after.items.map(({ id, quantity }) => [id, quantity]));
  const lines = before.items
    .filter(({ takenAt, recipeIds }) => !takenAt && recipeIds?.includes(recipeId))
    .flatMap(({ id, articleId, quantity }) => {
      const share = quantity - (left.get(id) ?? 0);
      return share > 0 ? [{ articleId, quantity: share, recipeId }] : [];
    });
  const listed = before.recipes?.find((recipe) => recipe.recipeId === recipeId);

  return listed && lines.length
    ? { storeId, recipes: [{ recipeId, servings: listed.servings }], lines, skipped: 0 }
    : undefined;
};
