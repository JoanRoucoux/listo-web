import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { type RecipeFailure, RecipesStore } from '@core/recipes/recipes-store';

@Component({
  selector: 'app-recipe-delete-dialog',
  imports: [TranslocoPipe, UiAlert, UiButton, UiSheet, UiSheetActions, UpdateHoldDirective],
  templateUrl: './recipe-delete-dialog.html',
  host: { class: 'contents' },
})
export class RecipeDeleteDialog {
  #recipes = inject(RecipesStore);
  #destroyRef = inject(DestroyRef);

  readonly recipeId = input.required<string>();
  readonly name = input<string>();
  readonly closed = output<void>();
  readonly removed = output<void>();

  protected readonly pending = signal(false);
  protected readonly failure = signal<RecipeFailure | undefined>(undefined);

  protected async confirm(): Promise<void> {
    this.pending.set(true);
    this.failure.set(undefined);
    const failure = await this.#recipes.remove(this.recipeId());
    if (this.#destroyRef.destroyed) {
      return;
    }
    if (failure) {
      this.failure.set(failure);
      this.pending.set(false);
      return;
    }
    this.removed.emit();
  }
}
