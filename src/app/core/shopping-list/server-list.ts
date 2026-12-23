import { computed, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import type { ListService } from '@core/api-client/list/list.service';
import type { ListAddition, ListChange, ShoppingList } from '@core/api-client/listoAPI.schemas';
import { problemStatus } from '@core/api-problem/problem-code';
import type { UpdateHold } from '@core/pwa/update-hold';
import type { KeptList } from '@core/storage/device-storage';

import { applyChange, judgeChange } from './list-rules';

export const REQUEST = { timeout: 10_000 };

const RETIRED_KEPT = 20;

export const UNANSWERED: readonly (number | undefined)[] = [undefined, 0, 502, 503, 504];

export const answerMayBeLost = (error: unknown): boolean => {
  const status = problemStatus(error);
  return status === undefined || status === 0 || status >= 500;
};

type ServerListContext = {
  storeId: string;
  listService: ListService;
  updateHold: UpdateHold;
  finishedElsewhere: () => void;
  changed: () => void;
};

export class ServerList {
  readonly #context: ServerListContext;
  readonly #list = signal<ShoppingList | undefined>(undefined);
  readonly #aliases = signal<ReadonlyMap<string, string>>(new Map());

  #retired = new Set<string>();
  #merged = new Map<string, string>();
  #lostCompletion: string | undefined;
  #finishing = false;
  #stale = false;

  readonly list = computed(() => {
    const list = this.#list();
    const aliases = this.#aliases();
    return list && { ...list, items: list.items.map((item) => ({ ...item, id: aliases.get(item.id) ?? item.id })) };
  });

  constructor(context: ServerListContext) {
    this.#context = context;
  }

  stale(): boolean {
    return this.#stale;
  }

  kept(): KeptList | undefined {
    const list = this.#list();
    return (
      list && {
        list,
        retired: [...this.#retired].slice(-RETIRED_KEPT),
        aliases: [...this.#aliases()],
        merged: [...this.#merged],
      }
    );
  }

  restore({ list, retired, aliases, merged }: KeptList, waiting: ReadonlySet<string>): void {
    if (this.#list()) {
      return;
    }
    const present = new Set(list.items.map(({ id }) => id));
    const used = (serverId: string, shownId: string): boolean => present.has(serverId) || waiting.has(shownId);
    this.#retired = new Set(retired);
    this.#merged = new Map(merged.filter(([shownId, serverId]) => used(serverId, shownId)));
    this.#aliases.set(new Map(aliases.filter(([serverId, shownId]) => used(serverId, shownId))));
    this.#list.set(list);
    this.#stale = true;
  }

  fetch(): Promise<ShoppingList> {
    const { listService, storeId } = this.#context;
    return firstValueFrom(listService.getList({ storeId }, REQUEST));
  }

  async addAll(addition: ListAddition): Promise<void> {
    const { listService, storeId, updateHold } = this.#context;
    this.adopt(await updateHold.during(() => firstValueFrom(listService.addToList(addition, { storeId }, REQUEST))));
  }

  async withdraw(recipeId: string): Promise<{ before: ShoppingList; after: ShoppingList }> {
    const { listService, storeId, updateHold } = this.#context;
    return updateHold.during(async () => {
      const before = await this.fetch();
      const after = await firstValueFrom(listService.withdrawRecipe(recipeId, { storeId }, REQUEST));
      this.adopt(after);
      return { before, after };
    });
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
    if (this.#retired.has(next.id) || (!this.#stale && sameList && next.revision < current.revision)) {
      return;
    }
    if (current && !sameList) {
      this.#retired.add(current.id);
      if (!this.#finishing && !this.#stale && current.id !== this.#lostCompletion) {
        this.#context.finishedElsewhere();
      }
    }
    this.#lostCompletion = undefined;
    this.#stale = false;
    this.#list.set(next);
    this.#context.changed();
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
      this.#stale = false;
      this.#list.set(applyChange(list, change, removedId));
      this.#context.changed();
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
    this.#context.changed();
  }

  shownId(serverId: string): string {
    return this.#aliases().get(serverId) ?? serverId;
  }

  serverId(shownId: string): string {
    return [...this.#aliases()].find(([, shown]) => shown === shownId)?.[0] ?? this.#merged.get(shownId) ?? shownId;
  }

  merge(shownId: string, serverId: string): void {
    this.#merged.set(shownId, serverId);
    this.#context.changed();
  }
}
