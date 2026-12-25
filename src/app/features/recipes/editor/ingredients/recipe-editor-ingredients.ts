import { Component, computed, inject, input, output } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { amountLabel } from '@core/recipes/measure-format';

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
  imports: [TranslocoPipe, UiAisleBand, UiButton, UiCard, UiListRow, UiSwipeRow],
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
  protected readonly unsorted = computed(() =>
    this.ingredients()
      .filter(({ aisle }) => !aisle)
      .map(rowOf),
  );
  protected readonly groups = computed(() =>
    groupByAisle(this.ingredients(), this.aisles()).map((group) => ({ ...group, items: group.items.map(rowOf) })),
  );

  protected get actions(): SwipeAction[] {
    return [
      { id: 'edit', label: this.#translocoService.translate('recipes.editor.change'), icon: 'pencil' },
      { id: 'remove', label: this.#translocoService.translate('recipes.editor.drop'), icon: 'trash', tone: 'danger' },
    ];
  }
}
