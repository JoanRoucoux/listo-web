import { Component, computed, inject, input, model, output } from '@angular/core';

import type { Recipe } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';

import { CupboardSheet } from '../cupboard-sheet';
import { recipeLines } from './recipe-lines';

@Component({
  selector: 'app-recipe-cupboard',
  imports: [CupboardSheet],
  template: `<app-cupboard-sheet
    [lines]="lines()"
    [recipes]="recipes()"
    [servings]="servings()"
    [title]="recipe().name"
    (closed)="closed.emit()"
    (servingsChange)="servings.set($event!)"
  />`,
  host: { class: 'contents' },
})
export class RecipeCupboard {
  #catalogue = inject(CatalogueStore);

  readonly recipe = input.required<Recipe>();
  readonly servings = model.required<number>();

  readonly closed = output<void>();

  protected readonly lines = computed(() => recipeLines(this.recipe(), this.servings(), this.#catalogue.articles()));
  protected readonly recipes = computed(() => [{ recipeId: this.recipe().id, servings: this.servings() }]);
}
