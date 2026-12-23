import { Injectable, computed, inject } from '@angular/core';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import type { AddRequest } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { storeShelf } from '@core/storage/store-shelf';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class ListAddStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);
  #catalogueService = inject(CatalogueService);
  #usual = storeShelf('usual', (storeId) => this.#catalogueService.listUsualArticles({ storeId }, REQUEST));

  readonly usual = computed(() => {
    const usual = this.#usual.value() ?? [];
    return this.#catalogue.loaded()
      ? usual.flatMap(({ id }) => this.#catalogue.articles().find((article) => article.id === id) ?? [])
      : usual;
  });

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
