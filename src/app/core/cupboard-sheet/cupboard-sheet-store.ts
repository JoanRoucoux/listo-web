import { Injectable, computed, inject, signal } from '@angular/core';

import type { ListAddition } from '@core/api-client/listoAPI.schemas';
import { type RecipeWriteFailure, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type Request = Omit<ListAddition, 'mutationId'>;

@Injectable()
export class CupboardSheetStore {
  #shoppingList = inject(ShoppingListStore);

  #sent: { storeId: string; content: string; mutationId: string } | undefined;

  readonly #replaceable = signal(true);
  readonly #picked = signal<string | undefined>(undefined);

  readonly stores = this.#shoppingList.stores;
  readonly storeId = computed(() => {
    const picked = this.#picked();
    return this.stores().some(({ id }) => id === picked) ? picked : this.#shoppingList.storeId();
  });
  readonly store = computed(() => this.stores().find(({ id }) => id === this.storeId()));
  readonly list = computed(() => this.#shoppingList.listOf(this.storeId()));
  readonly offline = this.#shoppingList.offline;
  readonly pending = signal(false);
  readonly done = signal(false);
  readonly failure = signal<RecipeWriteFailure | undefined>(undefined);
  readonly locked = computed(
    () => !this.#replaceable() && (this.failure() === 'offline' || this.failure() === 'unreachable'),
  );

  async pick(storeId: string): Promise<void> {
    this.#picked.set(storeId);
    this.failure.set(undefined);
    if (storeId !== this.#shoppingList.storeId()) {
      await this.read();
    }
  }

  async read(): Promise<void> {
    const storeId = this.storeId()!;
    this.failure.set(undefined);
    const failure = await this.#shoppingList.readList(storeId);
    if (storeId === this.storeId()) {
      this.failure.set(failure);
    }
  }

  show(): void {
    const storeId = this.storeId();
    if (storeId && storeId !== this.#shoppingList.storeId()) {
      this.#shoppingList.select(storeId);
    }
  }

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
