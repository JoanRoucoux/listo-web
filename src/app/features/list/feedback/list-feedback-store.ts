import { Injectable, effect, inject, signal, untracked } from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { additionOf } from '@core/shopping-list/pending-writes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type Removal = { item: ListItem; listId: string };
export type TakenOff = { item: ListItem; usualQuantity: number };

@Injectable()
export class ListFeedbackStore {
  #shoppingList = inject(ShoppingListStore);

  readonly #removal = signal<Removal | undefined>(undefined);

  readonly removal = this.#removal.asReadonly();
  readonly notice = this.#shoppingList.notice;

  readonly #forgotten = signal<{ name: string } | undefined>(undefined);
  readonly forgotten = this.#forgotten.asReadonly();

  readonly #recipeGone = signal<object | undefined>(undefined);
  readonly recipeGone = this.#recipeGone.asReadonly();

  constructor() {
    effect(() => {
      const list = this.#shoppingList.list();
      const notice = this.#shoppingList.notice();
      const removal = untracked(this.#removal);
      if (!removal) {
        return;
      }
      const back = list?.items.some((item) => item.articleId === removal.item.articleId);
      if (notice || back || list?.id !== removal.listId) {
        this.#removal.set(undefined);
      }
    });
  }

  itemRemoved(removal: Removal): void {
    this.#forgotten.set(undefined);
    this.#removal.set(removal);
  }

  itemTakenOff(removal: Removal, usualQuantity: number): void {
    const { quantity, recipeIds, takenAt } = removal.item;
    if (quantity !== usualQuantity || recipeIds?.length || takenAt) {
      this.itemRemoved(removal);
    }
  }

  articleForgotten(name: string): void {
    this.#removal.set(undefined);
    this.#forgotten.set({ name });
  }

  recipeRemoved(): void {
    this.#removal.set(undefined);
    this.#recipeGone.set({});
  }

  dismissRecipeGone(): void {
    this.#recipeGone.set(undefined);
  }

  dismissForgotten(): void {
    this.#forgotten.set(undefined);
  }

  undo(): void {
    const { item } = this.#removal()!;
    this.#removal.set(undefined);
    this.#shoppingList.add(additionOf(item), item);
  }

  dismissRemoved(): void {
    this.#removal.set(undefined);
  }

  dismissNotice(): void {
    this.#shoppingList.dismissNotice();
  }
}
