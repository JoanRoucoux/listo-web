import { Injectable, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { StoreService } from '@core/api-client/store/store.service';
import { UpdateHold } from '@core/pwa/update-hold';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { type StoreRefusal, storeRefusal } from '@core/store-form/store-name';

@Injectable()
export class ListRenameStoreDialogStore {
  #storeService = inject(StoreService);
  #shoppingList = inject(ShoppingListStore);
  #updateHold = inject(UpdateHold);

  readonly pending = signal(false);
  readonly refusal = signal<StoreRefusal | undefined>(undefined);

  async rename(storeId: string, name: string): Promise<boolean> {
    if (this.pending()) {
      return false;
    }
    this.pending.set(true);
    this.refusal.set(undefined);
    try {
      const store = await this.#updateHold.during(() =>
        firstValueFrom(this.#storeService.renameStore(storeId, { name }, { timeout: 10_000 })),
      );
      this.#shoppingList.storeChanged(store);
      return true;
    } catch (error) {
      this.#shoppingList.heed(error);
      this.refusal.set(storeRefusal(error));
      this.pending.set(false);
      return false;
    }
  }
}
