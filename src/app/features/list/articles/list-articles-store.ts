import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

import type { Aisle, ListItem } from '@core/api-client/listoAPI.schemas';
import { EVERY_AISLE } from '@core/catalogue/aisle-tones';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UsualArticles } from '@core/catalogue/usual-articles';
import type { AddRequest } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import type { Removal } from '../feedback/list-feedback-store';

export const OPEN_AISLES_KEY = 'listo.aisles-open';

@Injectable()
export class ListArticlesStore {
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);
  #window = inject(DOCUMENT).defaultView!;

  readonly #openAisles = signal(this.#keptAisles());
  readonly openAisles = this.#openAisles.asReadonly();

  readonly usual = inject(UsualArticles).articles;
  readonly articles = this.#catalogue.articles;
  readonly loaded = this.#catalogue.loaded;
  readonly failed = this.#catalogue.failed;
  readonly items = computed(() => this.#shoppingList.list()?.items);
  readonly storeId = this.#shoppingList.storeId;
  readonly storeName = computed(() => this.#shoppingList.store()?.name);
  readonly aisleOrder = computed(() => this.#shoppingList.store()?.aisles ?? []);

  keepOpen(aisles: readonly Aisle[]): void {
    this.#openAisles.set(aisles);
    this.#attempt(() => this.#window.localStorage.setItem(OPEN_AISLES_KEY, JSON.stringify(aisles)));
  }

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

  #keptAisles(): readonly Aisle[] | undefined {
    const kept: unknown = this.#attempt(() => JSON.parse(this.#window.localStorage.getItem(OPEN_AISLES_KEY)!));
    return Array.isArray(kept) ? EVERY_AISLE.filter((aisle) => kept.includes(aisle)) : undefined;
  }

  #attempt<T>(access: () => T): T | undefined {
    try {
      return access();
    } catch {
      return undefined;
    }
  }
}
