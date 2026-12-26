import { Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { StoreService } from '@core/api-client/store/store.service';
import { foldName } from '@core/catalogue/article-search';
import { UpdateHold } from '@core/pwa/update-hold';
import { answerMayBeLost } from '@core/shopping-list/server-list';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { type StoreRefusal, storeRefusal } from './store-name';

const SUGGESTIONS = ['Carrefour', 'E.Leclerc', 'Lidl', 'Intermarché', 'Monoprix', 'Marché'];

@Injectable()
export class StoreFormStore {
  #storeService = inject(StoreService);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);

  readonly copied = computed(() => this.#shoppingList.store()?.name);
  readonly suggestions = computed(() => {
    const taken = new Set(this.#shoppingList.stores().map(({ name }) => foldName(name)));
    return SUGGESTIONS.filter((name) => !taken.has(foldName(name)));
  });
  readonly pending = signal(false);
  readonly refusal = signal<StoreRefusal | undefined>(undefined);

  taken(name: string): boolean {
    return this.#shoppingList.stores().some((store) => foldName(store.name) === foldName(name));
  }

  async create(name: string): Promise<boolean> {
    this.pending.set(true);
    this.refusal.set(undefined);
    try {
      const creation = { name, copyFrom: this.#shoppingList.storeId() };
      const store = await this.#updateHold.during(() =>
        firstValueFrom(this.#storeService.createStore(creation, { timeout: 10_000 })),
      );
      this.#shoppingList.storeCreated(store);
      return true;
    } catch (error) {
      this.#shoppingList.heed(error);
      if (answerMayBeLost(error)) {
        void this.#shoppingList.refreshStores();
      }
      this.refusal.set(storeRefusal(error));
      this.pending.set(false);
      return false;
    }
  }
}
