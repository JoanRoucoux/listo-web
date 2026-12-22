import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { type Observable, filter, firstValueFrom, fromEvent } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import type { ItemAddition, ListChange, ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';

import { applyChange, judgeChange, sectionsOf, trolleyOf } from './list-rules';

export type ListNotice = 'finished' | 'gone';
export type BusyKind = 'take' | 'write';
export type WriteOutcome = 'done' | 'gone' | 'failed';
export type AddRequest = Omit<ItemAddition, 'mutationId'>;
export type AddOutcome = {
  outcome: 'done' | 'article-exists' | 'article-not-found' | 'failed';
  item?: ListItem;
  retry?: () => Promise<AddOutcome>;
};

const WRITE = { timeout: 10_000 };

const answerMayBeLost = (error: unknown): boolean => {
  const status = problemStatus(error);
  return status === undefined || status === 0 || status >= 500;
};

@Injectable({ providedIn: 'root' })
export class ShoppingListStore {
  #listService = inject(ListService);
  #storeService = inject(StoreService);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);
  #document = inject(DOCUMENT);

  readonly #list = signal<ShoppingList | undefined>(undefined);
  readonly #store = signal<Store | undefined>(undefined);
  readonly #failure = signal(false);
  readonly #notice = signal<ListNotice | undefined>(undefined);
  readonly #busy = signal<ReadonlyMap<string, BusyKind>>(new Map());

  #retired = new Set<string>();
  #generation = 0;
  #finishing = false;
  #reading: Promise<void> | undefined;
  #readAgain = false;

  readonly list = this.#list.asReadonly();
  readonly store = this.#store.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#notice.asReadonly();
  readonly busy = this.#busy.asReadonly();

  readonly sections = computed(() => sectionsOf(this.#list()?.items ?? [], this.#store()?.aisles ?? []));
  readonly trolley = computed(() => trolleyOf(this.#list()?.items ?? []));
  readonly total = computed(() => this.#list()?.items.length ?? 0);
  readonly left = computed(() => this.total() - this.trolley().length);

  constructor() {
    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      untracked(() => (ready ? void this.load() : this.#clear()));
    });

    fromEvent(this.#document, 'visibilitychange')
      .pipe(
        filter(() => this.#document.visibilityState === 'visible' && this.#sessionStore.status() === 'ready'),
        takeUntilDestroyed(),
      )
      .subscribe(() => void this.load());
  }

  load(): Promise<void> {
    if (this.#reading) {
      this.#readAgain = true;
      return this.#reading;
    }
    this.#reading = this.#read().finally(() => (this.#reading = undefined));
    return this.#reading;
  }

  async add(request: AddRequest): Promise<AddOutcome> {
    return this.#send({ ...request, mutationId: crypto.randomUUID() });
  }

  change(itemId: string, quantity: number): Promise<WriteOutcome> {
    return this.#write(itemId, 'write', () => this.#listService.changeItem(itemId, { quantity }, WRITE));
  }

  remove(itemId: string): Promise<WriteOutcome> {
    return this.#write(itemId, 'write', () => this.#listService.removeItem(itemId, WRITE), itemId);
  }

  take(itemId: string, taken: boolean): Promise<WriteOutcome> {
    return this.#write(itemId, taken ? 'take' : 'write', () => this.#listService.takeItem(itemId, { taken }, WRITE));
  }

  async finish(listId: string, forgottenItemIds: string[]): Promise<ShoppingList | undefined> {
    const generation = this.#generation;
    this.#finishing = true;
    try {
      const next = await this.#updateHold.during(() =>
        firstValueFrom(this.#listService.finishList({ listId, forgottenItemIds }, WRITE)),
      );
      if (generation === this.#generation) {
        this.#adopt(next);
      }
      return next;
    } catch {
      return undefined;
    } finally {
      this.#finishing = false;
    }
  }

  storeChanged(store: Store): void {
    this.#store.set(store);
    void this.load();
  }

  dismissNotice(): void {
    this.#notice.set(undefined);
  }

  async #read(): Promise<void> {
    do {
      this.#readAgain = false;
      const generation = this.#generation;
      try {
        const [list, store] = await Promise.all([
          firstValueFrom(this.#listService.getList(WRITE)),
          firstValueFrom(this.#storeService.getStore(WRITE)),
        ]);
        if (generation === this.#generation) {
          this.#store.set(store);
          this.#adopt(list);
          this.#failure.set(false);
        }
      } catch {
        if (generation === this.#generation) {
          this.#failure.set(true);
        }
      }
    } while (this.#readAgain);
  }

  #adopt(next: ShoppingList): void {
    const current = this.#list();
    const sameList = current?.id === next.id;
    if (this.#retired.has(next.id) || (sameList && next.revision <= current.revision)) {
      return;
    }
    if (current && !sameList) {
      this.#retired.add(current.id);
      if (!this.#finishing) {
        this.#notice.set('finished');
      }
    }
    this.#list.set(next);
  }

  async #receive(change: ListChange, removedId?: string): Promise<void> {
    const list = this.#list();
    const verdict = list ? judgeChange(list, change, removedId) : 'reload';
    if (verdict === 'apply') {
      this.#list.set(applyChange(list!, change, removedId));
    } else if (verdict === 'reload') {
      await this.load();
    }
  }

  async #send(addition: ItemAddition): Promise<AddOutcome> {
    const generation = this.#generation;
    try {
      return await this.#updateHold.during(async () => {
        const change = await firstValueFrom(this.#listService.addItem(addition, WRITE));
        if (generation === this.#generation) {
          await this.#receive(change);
        }
        return { outcome: 'done' as const, item: change.item };
      });
    } catch (error) {
      const code = problemCode(error);
      if (code === 'article-exists' || code === 'article-not-found') {
        return { outcome: code };
      }
      return answerMayBeLost(error) ? { outcome: 'failed', retry: () => this.#send(addition) } : { outcome: 'failed' };
    }
  }

  async #write(
    itemId: string,
    kind: BusyKind,
    request: () => Observable<ListChange>,
    removedId?: string,
  ): Promise<WriteOutcome> {
    if (this.#busy().has(itemId)) {
      return 'done';
    }
    const generation = this.#generation;
    this.#busy.update((busy) => new Map(busy).set(itemId, kind));
    try {
      return await this.#updateHold.during(async () => {
        const change = await firstValueFrom(request());
        if (generation === this.#generation) {
          await this.#receive(change, removedId);
        }
        return 'done' as const;
      });
    } catch (error) {
      if (problemStatus(error) !== 404) {
        return 'failed';
      }
      await this.load();
      if (this.#notice() !== 'finished') {
        this.#notice.set('gone');
      }
      return 'gone';
    } finally {
      this.#busy.update((busy) => {
        const next = new Map(busy);
        next.delete(itemId);
        return next;
      });
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#retired.clear();
    this.#list.set(undefined);
    this.#store.set(undefined);
    this.#failure.set(false);
    this.#notice.set(undefined);
  }
}
