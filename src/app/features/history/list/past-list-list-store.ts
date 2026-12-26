import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject } from '@angular/core';

import { ListService } from '@core/api-client/list/list.service';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { Today } from '@core/menu/today';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { storeShelf } from '@core/storage/store-shelf';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class PastListListStore {
  #listService = inject(ListService);
  #shoppingList = inject(ShoppingListStore);
  #window = inject(DOCUMENT).defaultView!;
  #shelf = storeShelf('past', (storeId) => this.#listService.listPastLists({ storeId }, REQUEST));

  readonly articles = inject(CatalogueStore).articles;
  readonly lists = this.#shelf.value;
  readonly failed = this.#shelf.failed;
  readonly offline = computed(() => this.failed() && !this.#window.navigator.onLine);
  readonly storeName = computed(() => this.#shoppingList.store()?.name);
  readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  readonly today = inject(Today).day;

  reload(): void {
    this.#shelf.reload();
  }
}
