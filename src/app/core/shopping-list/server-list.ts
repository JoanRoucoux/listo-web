import { computed, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import type { ListService } from '@core/api-client/list/list.service';
import type { ListChange, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { problemStatus } from '@core/api-problem/problem-code';
import type { UpdateHold } from '@core/pwa/update-hold';

import { applyChange, judgeChange } from './list-rules';

export const REQUEST = { timeout: 10_000 };

export const answerMayBeLost = (error: unknown): boolean => {
  const status = problemStatus(error);
  return status === undefined || status === 0 || status >= 500;
};

type ServerListContext = {
  storeId: string;
  listService: ListService;
  updateHold: UpdateHold;
  finishedElsewhere: () => void;
};

export class ServerList {
  readonly #context: ServerListContext;
  readonly #list = signal<ShoppingList | undefined>(undefined);
  readonly #aliases = signal<ReadonlyMap<string, string>>(new Map());

  #retired = new Set<string>();
  #merged = new Map<string, string>();
  #lostCompletion: string | undefined;
  #finishing = false;

  readonly list = computed(() => {
    const list = this.#list();
    const aliases = this.#aliases();
    return list && { ...list, items: list.items.map((item) => ({ ...item, id: aliases.get(item.id) ?? item.id })) };
  });

  constructor(context: ServerListContext) {
    this.#context = context;
  }

  fetch(): Promise<ShoppingList> {
    const { listService, storeId } = this.#context;
    return firstValueFrom(listService.getList({ storeId }, REQUEST));
  }

  async finish(listId: string, forgottenItemIds: string[]): Promise<ShoppingList> {
    const { listService, updateHold } = this.#context;
    this.#finishing = true;
    try {
      const next = await updateHold.during(() =>
        firstValueFrom(
          listService.finishList(
            { listId, forgottenItemIds: forgottenItemIds.map((id) => this.serverId(id)) },
            REQUEST,
          ),
        ),
      );
      this.adopt(next);
      return next;
    } catch (error) {
      if (answerMayBeLost(error)) {
        this.#lostCompletion = listId;
      }
      throw error;
    } finally {
      this.#finishing = false;
    }
  }

  adopt(next: ShoppingList): void {
    const current = this.#list();
    const sameList = current?.id === next.id;
    if (this.#retired.has(next.id) || (sameList && next.revision < current.revision)) {
      return;
    }
    if (current && !sameList) {
      this.#retired.add(current.id);
      if (!this.#finishing && current.id !== this.#lostCompletion) {
        this.#context.finishedElsewhere();
      }
    }
    this.#lostCompletion = undefined;
    this.#list.set(next);
  }

  needsRead(change: ListChange, removedId?: string): boolean {
    const list = this.#list();
    return !list || judgeChange(list, change, removedId) === 'reload';
  }

  receive(change: ListChange, removedId?: string): void {
    const list = this.#list()!;
    if (change.listId === list.id) {
      this.#lostCompletion = undefined;
    }
    if (judgeChange(list, change, removedId) === 'apply') {
      this.#list.set(applyChange(list, change, removedId));
    }
  }

  isRetired(listId: string): boolean {
    return this.#retired.has(listId);
  }

  has(serverId: string): boolean {
    return !!this.#list()?.items.some(({ id }) => id === serverId);
  }

  alias(serverId: string, shownId: string): void {
    this.#aliases.update((aliases) => new Map(aliases).set(serverId, shownId));
  }

  shownId(serverId: string): string {
    return this.#aliases().get(serverId) ?? serverId;
  }

  serverId(shownId: string): string {
    return [...this.#aliases()].find(([, shown]) => shown === shownId)?.[0] ?? this.#merged.get(shownId) ?? shownId;
  }

  merge(shownId: string, serverId: string): void {
    this.#merged.set(shownId, serverId);
  }
}
