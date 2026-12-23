import { Component, computed, inject, input, output } from '@angular/core';

import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Meal, Recipe } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { CupboardSheet } from '../cupboard-sheet';
import { menuLines, menuPortions, menuRecipes } from './menu-lines';

@Component({
  selector: 'app-menu-cupboard',
  imports: [CupboardSheet, TranslocoPipe],
  template: `<app-cupboard-sheet
    [aisles]="aisles()"
    [chips]="chips()"
    [chipsLabel]="'cupboard.menu.recipes' | transloco"
    [lines]="lines()"
    [names]="names()"
    [recipes]="drafts()"
    [title]="'cupboard.menu.title' | transloco"
    (added)="added.emit()"
    (closed)="closed.emit()"
  />`,
  host: { class: 'contents' },
})
export class MenuCupboard {
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);
  #translocoService = inject(TranslocoService);

  readonly meals = input.required<readonly Meal[]>();
  readonly recipes = input.required<readonly Recipe[]>();

  readonly added = output<void>();
  readonly closed = output<void>();

  readonly #portions = computed(() => menuPortions(this.meals(), this.recipes()));
  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  protected readonly drafts = computed(() => menuRecipes(this.#portions()));
  protected readonly lines = computed(() =>
    menuLines(
      this.#portions(),
      (articleId) => this.#catalogue.articles().find((article) => article.id === articleId)?.usualQuantity,
    ),
  );
  protected readonly names = computed(() => new Map(this.#portions().map(({ recipe }) => [recipe.id, recipe.name])));
  protected readonly chips = computed(() =>
    this.#portions().map(({ recipe: { name }, meals }) =>
      meals > 1 ? this.#translocoService.translate('cupboard.menu.times', { name, meals }) : name,
    ),
  );
}
