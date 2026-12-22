import { Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

const sameOrder = (left: Aisle[], right: Aisle[]): boolean => left.join() === right.join();

@Injectable()
export class ListAislesStore {
  #storeService = inject(StoreService);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);

  readonly #draft = signal<Aisle[] | undefined>(undefined);
  #saving = false;

  readonly name = computed(() => this.#shoppingList.store()?.name);
  readonly aisles = computed(() => this.#draft() ?? this.#shoppingList.store()?.aisles ?? []);
  readonly failed = signal(false);
  readonly unreachable = computed(() => this.#shoppingList.failure() && !this.#shoppingList.store());

  load(): Promise<void> {
    return this.#shoppingList.load();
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
        saved = await firstValueFrom(this.#storeService.orderAisles({ aisles: sent }, { timeout: 10_000 }));
      } while (!sameOrder(sent, this.#draft()!));
      this.#shoppingList.storeChanged(saved);
    } catch {
      this.failed.set(true);
    }
    this.#draft.set(undefined);
    this.#saving = false;
  }
}
