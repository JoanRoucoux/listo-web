import { Component, computed, input, output, signal } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { groupByAisle } from '@core/recipes/ingredient-groups';
import { amountLabel, minutesLabel, servingCount, stepCount } from '@core/recipes/measure-format';

import type { DraftIngredient, RecipeForm } from '../../recipe-draft';

const rowOf = (ingredient: DraftIngredient): DraftIngredient & { quantity: string } => ({
  ...ingredient,
  quantity: amountLabel(ingredient.measure, ingredient.amount, ingredient.packWord),
});

@Component({
  selector: 'app-recipe-import-preview',
  imports: [TranslocoPipe, UiAisleBand, UiAisleTag, UiChip, UiIconButton],
  templateUrl: './recipe-import-preview.html',
  host: { class: 'block' },
})
export class RecipeImportPreview {
  readonly form = input.required<RecipeForm>();
  readonly site = input.required<string>();
  readonly aisleOrder = input.required<readonly Aisle[]>();

  readonly filed = output<RecipeForm>();

  protected readonly asked = signal<ReadonlySet<string>>(new Set());
  protected readonly meta = computed(() => {
    const { servings, minutes } = this.form();
    return minutes ? `${servingCount(servings)} · ${minutesLabel(minutes)}` : servingCount(servings);
  });
  protected readonly steps = computed(() => stepCount(this.form().steps.length));
  protected readonly unsorted = computed(() =>
    this.form()
      .ingredients.filter(({ aisle }) => !aisle)
      .map(rowOf),
  );
  protected readonly groups = computed(() =>
    groupByAisle(this.form().ingredients, this.aisleOrder()).map((group) => ({
      ...group,
      items: group.items.map(rowOf),
    })),
  );
  protected readonly aisles = computed(() =>
    orderedAisles(this.aisleOrder()).map((id) => ({ id, tone: aisleTone(id) })),
  );

  protected file(key: string, aisle: Aisle | undefined): void {
    this.asked.update((asked) => new Set(asked).add(key));
    const form = this.form();
    this.filed.emit({
      ...form,
      ingredients: form.ingredients.map((other) => (other.key === key ? { ...other, aisle } : other)),
    });
  }
}
