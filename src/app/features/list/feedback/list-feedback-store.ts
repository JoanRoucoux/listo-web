import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { type AddOutcome, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

export type Removal = { item: ListItem; listId: string };

export type ListFailure = { retry?: () => void; mutationId?: string };

type ListMessage =
  ({ kind: 'removed' } & Removal) | ({ kind: 'failed'; listId: string | undefined; after: number } & ListFailure);

@Injectable()
export class ListFeedbackStore {
  #shoppingList = inject(ShoppingListStore);

  readonly #message = signal<ListMessage | undefined>(undefined);

  readonly removed = computed(() => {
    const message = this.#message();
    return message?.kind === 'removed' ? message.item : undefined;
  });
  readonly failure = computed(() => {
    const message = this.#message();
    if (message?.kind !== 'failed') {
      return undefined;
    }
    const { latest, mutationIds } = this.#shoppingList.landed();
    const settled = message.retry ? mutationIds.has(message.mutationId!) : latest > message.after;
    return settled ? undefined : message;
  });
  readonly notice = this.#shoppingList.notice;

  constructor() {
    effect(() => {
      const list = this.#shoppingList.list();
      const notice = this.#shoppingList.notice();
      const message = untracked(this.#message);
      if (!message) {
        return;
      }
      const back = message.kind === 'removed' && list?.items.some((item) => item.articleId === message.item.articleId);
      if (notice || back || list?.id !== message.listId) {
        this.#message.set(undefined);
      }
    });
  }

  itemRemoved(removal: Removal): void {
    if (removal.listId === this.#shoppingList.list()?.id) {
      this.#shoppingList.dismissNotice();
      this.#message.set({ kind: 'removed', ...removal });
    }
  }

  failed({ retry, mutationId }: ListFailure = {}): void {
    this.#shoppingList.dismissNotice();
    const listId = this.#shoppingList.list()?.id;
    this.#message.set({ kind: 'failed', listId, after: this.#shoppingList.started(), retry, mutationId });
  }

  report(outcome: AddOutcome): void {
    if (outcome.outcome !== 'failed') {
      return;
    }
    const { retry, mutationId } = outcome;
    this.failed({ mutationId, retry: retry && (() => void retry().then((next) => this.report(next))) });
  }

  async undo(): Promise<void> {
    const { articleId, quantity } = this.removed()!;
    this.#message.set(undefined);
    this.report(await this.#shoppingList.add({ articleId, quantity }));
  }

  retry(): void {
    const retry = this.failure()?.retry;
    this.#message.set(undefined);
    retry?.();
  }

  dismissFailure(): void {
    this.#message.set(undefined);
  }

  dismissRemoved(): void {
    if (this.#message()?.kind === 'removed') {
      this.#message.set(undefined);
    }
  }

  dismissNotice(): void {
    this.#shoppingList.dismissNotice();
  }
}
