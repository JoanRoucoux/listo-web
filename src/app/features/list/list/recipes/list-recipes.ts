import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiRecipePill } from '@joanroucoux/listo-ui/recipe-pill';
import { TranslocoPipe } from '@jsverse/transloco';

import type { ListedRecipe } from '@core/shopping-list/listed-recipes';

import { MENU_PATHS } from '@features/menu/contract/menu-paths';
import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

@Component({
  selector: 'app-list-recipes',
  imports: [RouterLink, TranslocoPipe, UiChip, UiRecipePill],
  templateUrl: './list-recipes.html',
  host: { class: 'block' },
})
export class ListRecipes {
  readonly recipes = input.required<readonly ListedRecipe[]>();
  readonly week = input(false);

  readonly opened = output<void>();

  protected readonly menuPath = MENU_PATHS.home;
  protected readonly pills = computed(() =>
    this.recipes().map(({ recipeId, name, total, missing }) => ({
      recipeId,
      name,
      total,
      left: missing.length,
      path: RECIPES_PATHS.detail(recipeId),
    })),
  );
}
