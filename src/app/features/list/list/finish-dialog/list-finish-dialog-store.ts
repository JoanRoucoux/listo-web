import { Injectable, computed, inject, signal } from '@angular/core';

import { listedRecipes } from '@core/shopping-list/listed-recipes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

@Injectable()
export class ListFinishDialogStore {
  #shoppingList = inject(ShoppingListStore);

  readonly pending = signal(false);
  readonly failed = signal(false);
  readonly carried = signal<number | undefined>(undefined);
  readonly list = this.#shoppingList.list;
  readonly trolley = this.#shoppingList.trolley;
  readonly sections = this.#shoppingList.sections;
  readonly offline = this.#shoppingList.offline;
  readonly recipes = computed(() => listedRecipes(this.list()));

  async finish(listId: string, forgottenItemIds: string[]): Promise<void> {
    this.pending.set(true);
    this.failed.set(false);
    const next = await this.#shoppingList.finish(listId, forgottenItemIds);
    this.carried.set(next?.items.length);
    this.failed.set(!next);
    this.pending.set(false);
  }
}
