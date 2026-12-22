import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { type Observable, filter, firstValueFrom, fromEvent } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import type { ItemAddition, ListChange, ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { foldName } from '@core/catalogue/article-search';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';

import { applyChange, judgeChange, sectionsOf, trolleyOf } from './list-rules';

export type ListNotice = 'finished' | 'gone';
export type BusyKind = 'take' | 'write';
export type WriteOutcome = 'done' | 'gone' | 'busy' | 'failed';
export type AddRequest = Omit<ItemAddition, 'mutationId'>;
export type AddOutcome = {
  outcome: 'done' | 'article-exists' | 'article-not-found' | 'failed';
  item?: ListItem;
  mutationId?: string;
  retry?: () => Promise<AddOutcome>;
};

type Unanswered = { mutationId: string; request: AddRequest; seen: string };
export type Landed = { latest: number; mutationIds: ReadonlySet<string> };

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
  readonly #landed = signal<Landed>({ latest: 0, mutationIds: new Set() });

  #retired = new Set<string>();
  #unanswered = new Map<string, Unanswered>();
  #lostCompletion: string | undefined;
  #storeVersion = 0;
  #started = 0;
  #generation = 0;
  #finishing = false;
  #reading: Promise<void> | undefined;
  #readAgain = false;

  readonly list = this.#list.asReadonly();
  readonly store = this.#store.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#notice.asReadonly();
  readonly busy = this.#busy.asReadonly();
  readonly landed = this.#landed.asReadonly();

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

  add(request: AddRequest): Promise<AddOutcome> {
    const key = JSON.stringify(request);
    const mutationId = this.#unanswered.get(key)?.mutationId ?? crypto.randomUUID();
    return this.#send(request, { mutationId, request, seen: this.#lineOf(request) });
  }

  started(): number {
    return this.#started;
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
    const sequence = (this.#started += 1);
    this.#finishing = true;
    try {
      const next = await this.#updateHold.during(() =>
        firstValueFrom(this.#listService.finishList({ listId, forgottenItemIds }, WRITE)),
      );
      if (generation === this.#generation) {
        this.#adopt(next);
        this.#land(sequence);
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

  storeChanged(store: Store): void {
    this.#storeVersion += 1;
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
      const storeVersion = this.#storeVersion;
      try {
        const [list, store] = await Promise.all([
          firstValueFrom(this.#listService.getList(WRITE)),
          firstValueFrom(this.#storeService.getStore(WRITE)),
        ]);
        if (generation === this.#generation) {
          if (storeVersion === this.#storeVersion) {
            this.#store.set(store);
          }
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
    this.#apply(next);
  }

  #apply(next: ShoppingList): void {
    this.#list.set(next);
    for (const [key, { request, seen }] of this.#unanswered) {
      if (this.#lineOf(request) !== seen) {
        this.#unanswered.delete(key);
      }
    }
  }

  async #receive(change: ListChange, removedId?: string): Promise<void> {
    const list = this.#list();
    const verdict = list ? judgeChange(list, change, removedId) : 'reload';
    if (change.listId === list?.id) {
      this.#lostCompletion = undefined;
    }
    if (verdict === 'apply') {
      this.#apply(applyChange(list!, change, removedId));
    } else if (verdict === 'reload') {
      await this.load();
    }
  }

  #land(sequence: number, mutationId?: string): void {
    this.#landed.update(({ latest, mutationIds }) => ({
      latest: Math.max(latest, sequence),
      mutationIds: mutationId ? new Set(mutationIds).add(mutationId) : mutationIds,
    }));
  }

  #lineOf({ articleId, article }: AddRequest): string {
    const list = this.#list();
    const item = list?.items.find((other) =>
      article ? foldName(other.name) === foldName(article.name) : other.articleId === articleId,
    );
    return `${list?.id} ${item?.quantity} ${item?.takenAt}`;
  }

  async #send(request: AddRequest, sent: Unanswered): Promise<AddOutcome> {
    const generation = this.#generation;
    const sequence = (this.#started += 1);
    const key = JSON.stringify(request);
    const { mutationId } = sent;
    try {
      return await this.#updateHold.during(async () => {
        const change = await firstValueFrom(this.#listService.addItem({ ...request, mutationId }, WRITE));
        if (generation === this.#generation) {
          this.#unanswered.delete(key);
          this.#land(sequence, mutationId);
          await this.#receive(change);
        }
        return { outcome: 'done' as const, item: change.item };
      });
    } catch (error) {
      const code = problemCode(error);
      if (!answerMayBeLost(error)) {
        this.#unanswered.delete(key);
        return { outcome: code === 'article-exists' || code === 'article-not-found' ? code : 'failed' };
      }
      if (generation === this.#generation && this.#lineOf(request) === sent.seen) {
        this.#unanswered.set(key, sent);
      }
      return { outcome: 'failed', mutationId, retry: () => this.#send(request, sent) };
    }
  }

  async #write(
    itemId: string,
    kind: BusyKind,
    request: () => Observable<ListChange>,
    removedId?: string,
  ): Promise<WriteOutcome> {
    if (this.#busy().has(itemId)) {
      return 'busy';
    }
    const generation = this.#generation;
    const sequence = (this.#started += 1);
    this.#busy.update((busy) => new Map(busy).set(itemId, kind));
    try {
      return await this.#updateHold.during(async () => {
        const change = await firstValueFrom(request());
        if (generation === this.#generation) {
          this.#land(sequence);
          await this.#receive(change, removedId);
        }
        return 'done' as const;
      });
    } catch (error) {
      if (problemStatus(error) !== 404) {
        return 'failed';
      }
      const listId = this.#list()?.id;
      await this.load();
      if (this.#list()?.id === listId && this.#notice() !== 'finished') {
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
    this.#unanswered.clear();
    this.#lostCompletion = undefined;
    this.#list.set(undefined);
    this.#store.set(undefined);
    this.#failure.set(false);
    this.#notice.set(undefined);
  }
}
