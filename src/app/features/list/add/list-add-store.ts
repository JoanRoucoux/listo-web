import { Injectable, inject } from '@angular/core';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import type { AddRequest } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

@Injectable()
export class ListAddStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);

  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly catalogueFailed = this.#catalogue.failed;
  readonly list = this.#shoppingList.list;
  readonly aisles = this.#shoppingList.store;

  search(query: string): ReturnType<CatalogueStore['search']> {
    return this.#catalogue.search(query);
  }

  reload(): void {
    this.#catalogue.reload();
  }

  add(request: AddRequest): void {
    this.#shoppingList.add(request);
  }
}
