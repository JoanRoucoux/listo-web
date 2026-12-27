import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiBadge } from '@joanroucoux/listo-ui/badge';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Recipe } from '@core/api-client/listoAPI.schemas';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { ingredientCount, minutesLabel } from '@core/recipes/measure-format';

import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';

import { RECIPES_PATHS } from '../../contract/recipes-paths';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, TranslocoPipe, UiAvatar, UiBadge, UiCard, UiIconButton, UiSwipeRow],
  templateUrl: './recipe-card.html',
  host: { class: 'block' },
})
export class RecipeCard {
  #translocoService = inject(TranslocoService);

  readonly recipe = input.required<Recipe>();
  readonly aisles = input.required<readonly Aisle[]>();
  readonly own = input.required<boolean>();
  readonly left = input<number>();

  readonly added = output<void>();
  readonly edited = output<void>();
  readonly removed = output<void>();

  protected readonly actions = [
    editAction(this.#translocoService.translate('recipes.actions.edit')),
    removeAction(this.#translocoService.translate('recipes.actions.delete')),
  ];

  protected readonly path = computed(() => RECIPES_PATHS.detail(this.recipe().id));
  protected readonly meta = computed(() => {
    const { minutes, ingredients } = this.recipe();
    const count = ingredientCount(ingredients.length);
    return minutes ? `${minutesLabel(minutes)} · ${count}` : count;
  });
  protected readonly strip = computed(() => groupByAisle(this.recipe().ingredients, this.aisles()));

  protected act(id: string): void {
    (id === EDIT ? this.edited : this.removed).emit();
  }
}
