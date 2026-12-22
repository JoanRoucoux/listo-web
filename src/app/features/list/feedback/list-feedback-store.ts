import { Injectable, computed, inject, linkedSignal } from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { type AddOutcome, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type ListFailure = { retry?: () => void };

@Injectable()
export class ListFeedbackStore {
  #shoppingList = inject(ShoppingListStore);

  readonly #context = computed(() => `${this.#shoppingList.list()?.id} ${this.#shoppingList.notice()}`);
  readonly #removed = linkedSignal<string, ListItem | undefined>({
    source: this.#context,
    computation: () => undefined,
  });
  readonly #failure = linkedSignal<string, ListFailure | undefined>({
    source: computed(() => `${this.#context()} ${this.#shoppingList.written()}`),
    computation: () => undefined,
  });

  readonly removed = this.#removed.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#shoppingList.notice;

  itemRemoved(item: ListItem): void {
    this.#shoppingList.dismissNotice();
    this.#failure.set(undefined);
    this.#removed.set(item);
  }

  failed(retry?: () => void): void {
    this.#shoppingList.dismissNotice();
    this.#removed.set(undefined);
    this.#failure.set({ retry });
  }

  report(outcome: AddOutcome): void {
    if (outcome.outcome !== 'failed') {
      return;
    }
    const retry = outcome.retry;
    this.failed(retry && (() => void retry().then((next) => this.report(next))));
  }

  async undo(): Promise<void> {
    const { articleId, quantity } = this.#removed()!;
    this.#removed.set(undefined);
    this.report(await this.#shoppingList.add({ articleId, quantity }));
  }

  retry(): void {
    const retry = this.#failure()?.retry;
    this.#failure.set(undefined);
    retry?.();
  }

  dismissFailure(): void {
    this.#failure.set(undefined);
  }

  dismissRemoved(): void {
    this.#removed.set(undefined);
  }

  dismissNotice(): void {
    this.#shoppingList.dismissNotice();
  }
}
