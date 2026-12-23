import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { RECIPES_PATHS } from './contract/recipes-paths';
import { RecipeCreatePage } from './create/recipe-create-page';
import { RecipeDetailPage } from './detail/recipe-detail-page';
import { RecipeEditPage } from './edit/recipe-edit-page';
import { canLeaveEditor } from './leave-editor-guard';
import { RecipeListPage } from './list/recipe-list-page';
import { isRecipesOpen } from './recipes-access-guard';

export const RECIPES_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('recipes')],
    resolve: { translations: preloadScope('recipes') },
    canMatch: [sessionGuard(isRecipesOpen)],
    children: [
      { path: '', pathMatch: 'full', component: RecipeListPage, title: 'pageTitle.recipes' },
      {
        path: RECIPES_PATHS.createSegment,
        component: RecipeCreatePage,
        title: 'pageTitle.newRecipe',
        canDeactivate: [canLeaveEditor],
      },
      { path: ':recipeId', component: RecipeDetailPage, title: 'pageTitle.recipe' },
      {
        path: `:recipeId/${RECIPES_PATHS.editSegment}`,
        component: RecipeEditPage,
        title: 'pageTitle.editRecipe',
        canDeactivate: [canLeaveEditor],
      },
    ],
  },
];
