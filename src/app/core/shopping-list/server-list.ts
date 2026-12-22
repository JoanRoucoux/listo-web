import { Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import type { ListChange, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';

import { applyChange, judgeChange } from './list-rules';

export type ListNotice = 'finished' | 'gone' | 'failed';

export const REQUEST = { timeout: 10_000 };

export const answerMayBeLost = (error: unknown): boolean => {
  const status = problemStatus(error);
  return status === undefined || status === 0 || status >= 500;
};

@Injectable({ providedIn: 'root' })
export class ServerList {
  #listService = inject(ListService);
  #storeService = inject(StoreService);
  #updateHold = inject(UpdateHold);

  readonly #list = signal<ShoppingList | undefined>(undefined);
  readonly #store = signal<Store | undefined>(undefined);
  readonly #failure = signal(false);
  readonly #notice = signal<ListNotice | undefined>(undefined);
  readonly #aliases = signal<ReadonlyMap<string, string>>(new Map());

  #retired = new Set<string>();
  #merged = new Map<string, string>();
  #lostCompletion: string | undefined;
  #storeVersion = 0;
  #generation = 0;
  #finishing = false;

  readonly store = this.#store.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#notice.asReadonly();
  readonly list = computed(() => {
    const list = this.#list();
    const aliases = this.#aliases();
    return list && { ...list, items: list.items.map((item) => ({ ...item, id: aliases.get(item.id) ?? item.id })) };
  });

  async read(): Promise<{ error: unknown } | undefined> {
    const generation = this.#generation;
    const storeVersion = this.#storeVersion;
    try {
      const [list, store] = await Promise.all([this.fetch(), firstValueFrom(this.#storeService.getStore(REQUEST))]);
      if (generation === this.#generation) {
        if (storeVersion === this.#storeVersion) {
          this.#store.set(store);
        }
        this.adopt(list);
        this.#failure.set(false);
      }
      return undefined;
    } catch (error) {
      if (generation === this.#generation) {
        this.#failure.set(true);
      }
      return { error };
    }
  }

  fetch(): Promise<ShoppingList> {
    return firstValueFrom(this.#listService.getList(REQUEST));
  }

  async finish(listId: string, forgottenItemIds: string[]): Promise<ShoppingList | undefined> {
    const generation = this.#generation;
    this.#finishing = true;
    try {
      const next = await this.#updateHold.during(() =>
        firstValueFrom(
          this.#listService.finishList(
            { listId, forgottenItemIds: forgottenItemIds.map((id) => this.serverId(id)) },
            REQUEST,
          ),
        ),
      );
      if (generation === this.#generation) {
        this.adopt(next);
      }
      return next;
    } catch (error) {
      if (answerMayBeLost(error)) {
        this.#lostCompletion = listId;
      }
      return undefined;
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
        this.#notice.set('finished');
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

  setStore(store: Store): void {
    this.#storeVersion += 1;
    this.#store.set(store);
  }

  warn(notice: ListNotice): void {
    if (this.#notice() !== 'finished') {
      this.#notice.set(notice);
    }
  }

  dismissNotice(): void {
    this.#notice.set(undefined);
  }

  clear(): void {
    this.#generation += 1;
    this.#retired.clear();
    this.#merged.clear();
    this.#lostCompletion = undefined;
    this.#aliases.set(new Map());
    this.#list.set(undefined);
    this.#store.set(undefined);
    this.#failure.set(false);
    this.#notice.set(undefined);
  }
}
