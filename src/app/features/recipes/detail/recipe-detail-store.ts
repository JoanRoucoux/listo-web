import { Injectable, effect, inject, signal, untracked } from '@angular/core';

import { type Restore, listedRecipes } from '@core/shopping-list/listed-recipes';
import { type RecipeWriteFailure, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

type Undo = Restore & { mutationId: string; listId: string };

@Injectable()
export class RecipeDetailStore {
  #shoppingList = inject(ShoppingListStore);

  readonly pending = signal(false);
  readonly failure = signal<RecipeWriteFailure | undefined>(undefined);
  readonly undo = signal<Undo | undefined>(undefined);

  readonly list = this.#shoppingList.list;
  readonly store = this.#shoppingList.store;
  readonly offline = this.#shoppingList.offline;

  readonly #wanted = signal<{ recipeId: string; listed: boolean } | undefined>(undefined);

  constructor() {
    effect(() => {
      const wanted = this.#wanted();
      if (!wanted || !this.failure()) {
        return;
      }
      if (listedRecipes(this.list()).some(({ recipeId }) => recipeId === wanted.recipeId) === wanted.listed) {
        this.failure.set(undefined);
      }
    });

    effect(() => {
      const list = this.list();
      const storeId = this.#shoppingList.storeId();
      const undo = untracked(this.undo);
      if (!undo) {
        return;
      }
      const back = listedRecipes(list).some(({ recipeId }) => recipeId === undo.recipes[0]!.recipeId);
      if (back || storeId !== undo.storeId || list?.id !== undo.listId) {
        this.undo.set(undefined);
      }
    });
  }

  async withdraw(recipeId: string): Promise<void> {
    this.#start();
    this.#wanted.set({ recipeId, listed: false });
    const { restore, failure } = await this.#shoppingList.withdraw(recipeId);
    this.failure.set(failure);
    this.undo.set(restore && { ...restore, mutationId: crypto.randomUUID(), listId: this.list()!.id });
    this.pending.set(false);
  }

  async restore(): Promise<void> {
    const { storeId, mutationId, recipes, lines, skipped } = this.undo()!;
    this.#start();
    this.#wanted.set({ recipeId: recipes[0]!.recipeId, listed: true });
    const failure = await this.#shoppingList.addRecipes(storeId, { mutationId, recipes, lines, skipped });
    this.failure.set(failure);
    if (!failure) {
      this.undo.set(undefined);
    }
    this.pending.set(false);
  }

  dismiss(): void {
    this.undo.set(undefined);
    this.failure.set(undefined);
  }

  #start(): void {
    this.pending.set(true);
    this.failure.set(undefined);
  }
}
