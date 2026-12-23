import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { StoreService } from '@core/api-client/store/store.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
import { answerMayBeLost } from '@core/shopping-list/server-list';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type RemovalError = 'last' | 'unreachable';

@Injectable()
export class ListDeleteStoreDialogStore {
  #storeService = inject(StoreService);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);

  readonly pending = signal(false);
  readonly error = signal<RemovalError | undefined>(undefined);

  async remove(storeId: string): Promise<boolean> {
    if (this.pending()) {
      return false;
    }
    this.pending.set(true);
    this.error.set(undefined);
    this.#shoppingList.removingStore(storeId, true);
    try {
      await this.#updateHold.during(() => firstValueFrom(this.#storeService.removeStore(storeId, { timeout: 10_000 })));
    } catch (error) {
      if (problemStatus(error) !== 404) {
        if (!answerMayBeLost(error)) {
          this.#shoppingList.removingStore(storeId, false);
        }
        this.error.set(problemCode(error) === 'last-store' ? 'last' : 'unreachable');
        this.pending.set(false);
        return false;
      }
    }
    return true;
  }
}
