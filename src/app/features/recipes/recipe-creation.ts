import type { Recipe } from '@core/api-client/listoAPI.schemas';
import type { RecipeFailure, RecipesStore } from '@core/recipes/recipes-store';

import { type RecipeForm, differs, draftOf, formOfRecipe } from './recipe-draft';

export type Creation = { recipe: Recipe } | { failure: RecipeFailure; created?: Recipe };

const byName = (form: RecipeForm): RecipeForm => ({
  ...form,
  labels: [...form.labels].sort(),
  ingredients: form.ingredients.map((ingredient) => ({
    ...ingredient,
    articleId: ingredient.name.trim().toLocaleLowerCase('fr'),
  })),
});

export const differsAsRecipes = (left: RecipeForm, right: RecipeForm): boolean => differs(byName(left), byName(right));

export const sendCreation = async (recipes: RecipesStore, form: RecipeForm, again: boolean): Promise<Creation> => {
  const answered = await recipes.save(draftOf(form));
  if ('failure' in answered || !again || !differsAsRecipes(formOfRecipe(answered.recipe), form)) {
    return answered;
  }
  const replaced = await recipes.save(draftOf({ ...form, mutationId: undefined }), answered.recipe.id);
  if ('recipe' in replaced || replaced.failure === 'gone') {
    return replaced;
  }
  return { failure: replaced.failure, created: answered.recipe };
};
