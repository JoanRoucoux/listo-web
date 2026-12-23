import { Injectable, computed, inject, signal } from '@angular/core';

import type { ListAddition } from '@core/api-client/listoAPI.schemas';
import { type RecipeWriteFailure, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type Request = Omit<ListAddition, 'mutationId'>;

@Injectable()
export class CupboardSheetStore {
  #shoppingList = inject(ShoppingListStore);

  #sent: { storeId: string; content: string; mutationId: string } | undefined;

  readonly #replaceable = signal(true);

  readonly list = this.#shoppingList.list;
  readonly storeId = this.#shoppingList.storeId;
  readonly offline = this.#shoppingList.offline;
  readonly pending = signal(false);
  readonly done = signal(false);
  readonly failure = signal<RecipeWriteFailure | undefined>(undefined);
  readonly locked = computed(
    () => !this.#replaceable() && (this.failure() === 'offline' || this.failure() === 'unreachable'),
  );

  async send(request: Request): Promise<void> {
    const storeId = this.storeId()!;
    const content = JSON.stringify(request);
    const replaceable = request.lines.every(({ recipeId }) => recipeId);
    const previous = this.#sent?.storeId === storeId ? this.#sent : undefined;
    const kept = previous && (previous.content === content || !replaceable) ? previous.mutationId : undefined;
    const mutationId = kept ?? crypto.randomUUID();
    this.#sent = { storeId, content, mutationId };
    this.#replaceable.set(replaceable);
    this.pending.set(true);
    this.failure.set(undefined);
    const failure = await this.#shoppingList.addRecipes(storeId, { mutationId, ...request });
    this.failure.set(failure);
    this.done.set(!failure);
    this.pending.set(false);
  }
}
