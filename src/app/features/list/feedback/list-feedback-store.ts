import { Injectable, inject, signal } from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { type AddOutcome, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type ListFailure = { retry?: () => void };

@Injectable()
export class ListFeedbackStore {
  #shoppingList = inject(ShoppingListStore);

  readonly #removed = signal<ListItem | undefined>(undefined);
  readonly #failure = signal<ListFailure | undefined>(undefined);

  readonly removed = this.#removed.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#shoppingList.notice;

  itemRemoved(item: ListItem): void {
    this.#failure.set(undefined);
    this.#removed.set(item);
  }

  failed(retry?: () => void): void {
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
