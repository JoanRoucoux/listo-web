import { Injectable, computed, inject } from '@angular/core';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

@Injectable()
export class ListArticlesStore {
  #catalogue = inject(CatalogueStore);
  #shoppingList = inject(ShoppingListStore);

  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly failed = this.#catalogue.failed;
  readonly aisleOrder = computed(() => this.#shoppingList.store()?.aisles ?? []);

  reload(): void {
    this.#catalogue.reload();
  }
}
