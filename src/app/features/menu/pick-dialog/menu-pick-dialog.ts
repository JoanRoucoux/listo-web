import { Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle, Recipe } from '@core/api-client/listoAPI.schemas';
import type { StretchRefusal } from '@core/menu/week';
import { minutesLabel } from '@core/recipes/measure-format';
import { matchesRecipe } from '@core/recipes/recipe-search';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { stripOf } from '../menu-days';

export type Pick = { recipeId: string; meals: number };

const SEARCHED_ABOVE = 8;

@Component({
  selector: 'app-menu-pick-dialog',
  imports: [
    RouterLink,
    TranslocoPipe,
    UiButton,
    UiCard,
    UiEmpty,
    UiField,
    UiInput,
    UiSegmented,
    UiSheet,
    UiSheetActions,
  ],
  templateUrl: './menu-pick-dialog.html',
  host: { class: 'contents' },
})
export class MenuPickDialog {
  readonly recipes = input.required<readonly Recipe[]>();
  readonly aisles = input.required<readonly Aisle[]>();
  readonly slot = input.required<string>();
  readonly free = input.required<number>();
  readonly limit = input<StretchRefusal>();

  readonly picked = output<Pick>();
  readonly closed = output<void>();

  protected readonly createPath = RECIPES_PATHS.create;
  protected readonly query = signal('');
  readonly #asked = signal(1);
  protected readonly meals = computed(() => Math.max(1, Math.min(this.#asked(), this.free())));
  protected readonly counts = computed(() =>
    [1, 2, 3].map((value) => ({ value, label: String(value), disabled: value > this.free() })),
  );
  protected readonly searchable = computed(() => this.recipes().length > SEARCHED_ABOVE);
  protected readonly options = computed(() =>
    this.recipes()
      .filter((recipe) => matchesRecipe(recipe, { query: this.query(), filter: 'all' }))
      .map(({ id, name, minutes, ingredients }) => ({
        id,
        name,
        time: minutes ? minutesLabel(minutes) : '',
        strip: stripOf(ingredients, this.aisles()),
      })),
  );

  protected search(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected count(value: SegmentedValue | undefined): void {
    this.#asked.set(Number(value));
  }

  protected pick(recipeId: string): void {
    this.picked.emit({ recipeId, meals: this.meals() });
  }
}
