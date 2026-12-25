import { Injectable, computed, inject } from '@angular/core';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import type { AddRequest } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { storeShelf } from '@core/storage/store-shelf';

import type { Removal } from '../feedback/list-feedback-store';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class ListArticlesStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);
  #catalogueService = inject(CatalogueService);
  #usual = storeShelf('usual', (storeId) => this.#catalogueService.listUsualArticles({ storeId }, REQUEST));

  readonly usual = computed(() =>
    (this.#usual.value() ?? []).flatMap(({ id }) => this.articles().find((article) => article.id === id) ?? []),
  );

  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly failed = this.#catalogue.failed;
  readonly items = computed(() => this.#shoppingList.list()?.items);
  readonly storeId = this.#shoppingList.storeId;
  readonly aisleOrder = computed(() => this.#shoppingList.store()?.aisles ?? []);

  search(query: string): ReturnType<CatalogueStore['search']> {
    return this.#catalogue.search(query);
  }

  reload(): void {
    this.#catalogue.reload();
  }

  takeOff(item: ListItem): Removal {
    const listId = this.#shoppingList.list()!.id;
    this.#shoppingList.remove(item.id);
    return { item, listId };
  }

  add(request: AddRequest): void {
    this.#shoppingList.add(request);
  }

  change(itemId: string, quantity: number): void {
    this.#shoppingList.change(itemId, quantity);
  }
}
