import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { amountLabel } from '@core/recipes/measure-format';

import { EDIT, editAction, removeAction } from '@shared/row-actions/row-actions';

import { type DraftIngredient, MAX_INGREDIENTS } from '../../recipe-draft';

type Row = { key: string; name: string; amount: string; ingredient: DraftIngredient };

const rowOf = (ingredient: DraftIngredient): Row => ({
  key: ingredient.key,
  name: ingredient.name,
  amount: amountLabel(ingredient.measure, ingredient.amount, ingredient.packWord),
  ingredient,
});

@Component({
  selector: 'app-recipe-editor-ingredients',
  imports: [NgTemplateOutlet, TranslocoPipe, UiAisleBand, UiButton, UiCard, UiItemRow, UiSwipeRow],
  templateUrl: './recipe-editor-ingredients.html',
  host: { class: 'block' },
})
export class RecipeEditorIngredients {
  #translocoService = inject(TranslocoService);

  readonly ingredients = input.required<readonly DraftIngredient[]>();
  readonly aisles = input.required<readonly Aisle[]>();

  readonly picked = output<DraftIngredient>();
  readonly dropped = output<DraftIngredient>();
  readonly added = output<void>();

  protected readonly max = MAX_INGREDIENTS;
  protected readonly actions = [
    editAction(this.#translocoService.translate('recipes.actions.edit')),
    removeAction(this.#translocoService.translate('recipes.actions.drop')),
  ];
  protected readonly unsorted = computed(() =>
    this.ingredients()
      .filter(({ aisle }) => !aisle)
      .map(rowOf),
  );
  protected readonly groups = computed(() =>
    groupByAisle(this.ingredients(), this.aisles()).map((group) => ({ ...group, items: group.items.map(rowOf) })),
  );

  protected act(id: string, ingredient: DraftIngredient): void {
    (id === EDIT ? this.picked : this.dropped).emit(ingredient);
  }
}
