import { Injectable, inject, signal } from '@angular/core';

import { ShoppingListStore, type WriteOutcome } from '@core/shopping-list/shopping-list-store';

@Injectable()
export class ListEditDialogStore {
  #shoppingList = inject(ShoppingListStore);

  readonly list = this.#shoppingList.list;
  readonly pending = signal(false);
  readonly failed = signal(false);

  save(itemId: string, quantity: number): Promise<WriteOutcome> {
    return this.#run(() => this.#shoppingList.change(itemId, quantity));
  }

  remove(itemId: string): Promise<WriteOutcome> {
    return this.#run(() => this.#shoppingList.remove(itemId));
  }

  async #run(write: () => Promise<WriteOutcome>): Promise<WriteOutcome> {
    this.pending.set(true);
    this.failed.set(false);
    const outcome = await write();
    this.failed.set(outcome === 'failed');
    this.pending.set(false);
    return outcome;
  }
}
