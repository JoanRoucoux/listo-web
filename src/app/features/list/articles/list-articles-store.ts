import { Injectable, computed, inject } from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UsualArticles } from '@core/catalogue/usual-articles';
import type { AddRequest } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { Removal } from '../feedback/list-feedback-store';

@Injectable()
export class ListArticlesStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);

  readonly usual = inject(UsualArticles).articles;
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
