import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { firstValueFrom } from 'rxjs';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

const sameOrder = (left: Aisle[], right: Aisle[]): boolean => left.join() === right.join();

@Injectable()
export class ListStoreStore {
  #storeService = inject(StoreService);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);

  readonly storeId = inject(ActivatedRoute).snapshot.paramMap.get('storeId')!;

  readonly #draft = signal<Aisle[] | undefined>(undefined);
  readonly #answered = signal(false);
  readonly #unanswered = signal(false);
  #saving = false;

  readonly #store = computed(() => this.#shoppingList.stores().find(({ id }) => id === this.storeId));

  readonly name = linkedSignal<string | undefined, string | undefined>({
    source: () => this.#store()?.name,
    computation: (name, previous) => name ?? previous?.value,
  });
  readonly aisles = computed(() => this.#draft() ?? this.#store()?.aisles ?? []);
  readonly only = computed(() => this.#shoppingList.stores().length < 2);
  readonly gone = computed(() => this.#answered() && !this.#store());
  readonly left = computed(() => {
    const current = this.#shoppingList.storeId() === this.storeId && this.#shoppingList.list();
    return current ? this.#shoppingList.left() : (this.#store()?.left ?? 0);
  });
  readonly failed = signal(false);
  readonly unreachable = computed(() => this.#unanswered() && !this.#store());

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    const answered = await this.#shoppingList.refreshStores();
    this.#answered.set(answered);
    this.#unanswered.set(!answered);
  }

  forget(): void {
    this.#shoppingList.storeRemoved(this.storeId);
  }

  order(aisles: Aisle[]): void {
    this.#draft.set(aisles);
    this.failed.set(false);
    if (!this.#saving) {
      void this.#updateHold.during(() => this.#save());
    }
  }

  async #save(): Promise<void> {
    this.#saving = true;
    try {
      let sent: Aisle[];
      let saved;
      do {
        sent = this.#draft()!;
        const params = { storeId: this.storeId };
        saved = await firstValueFrom(this.#storeService.orderAisles({ aisles: sent }, params, { timeout: 10_000 }));
      } while (!sameOrder(sent, this.#draft()!));
      this.#shoppingList.storeChanged(saved);
    } catch (error) {
      this.#shoppingList.heed(error);
      this.failed.set(true);
    }
    this.#draft.set(undefined);
    this.#saving = false;
  }
}
