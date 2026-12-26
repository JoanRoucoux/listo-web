import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, linkedSignal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import {
  ErrorCode,
  type ListAddition,
  type ListChange,
  type ListEvent,
  type ListItem,
  type ShoppingList,
  type Store,
} from '@core/api-client/listoAPI.schemas';
import { problemCode } from '@core/api-problem/problem-code';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

import { CurrentStore } from './current-store';
import { ListEvents, type StreamSignal } from './list-events';
import { sectionsOf, trolleyOf } from './list-rules';
import { type Restore, takenBack } from './listed-recipes';
import { type AddRequest, LOCAL, project } from './pending-writes';
import { answerMayBeLost } from './server-list';
import { ServerLists } from './server-lists';
import { WriteLane } from './write-lane';

export type RecipeWriteFailure = 'offline' | 'unreachable' | 'gone' | 'article' | 'store' | 'refused';

const FAILURES: Partial<Record<ErrorCode, RecipeWriteFailure>> = {
  [ErrorCode['recipe-not-found']]: 'gone',
  [ErrorCode['article-not-found']]: 'article',
  [ErrorCode['store-not-found']]: 'store',
};

export type News = { type: 'item-added' | 'item-taken'; by: string; item: ListItem };

@Injectable({ providedIn: 'root' })
export class ShoppingListStore {
  #lists = inject(ServerLists);
  #current = inject(CurrentStore);
  #lane = inject(WriteLane);
  #catalogue = inject(CatalogueStore);
  #sessionStore = inject(SessionStore);
  #document = inject(DOCUMENT);
  #owner = inject(DeviceOwner);
  #member: string | undefined;

  readonly #news = linkedSignal<string | undefined, News | undefined>({
    source: () => this.#current.id(),
    computation: () => undefined,
  });

  readonly news = this.#news.asReadonly();
  readonly store = this.#current.store;
  readonly stores = this.#current.stores;
  readonly storeId = this.#current.id;
  readonly failure = this.#lists.failure;
  readonly notice = this.#lists.notice;
  readonly pending = this.#lane.pending;
  readonly offline = this.#lane.offline;
  readonly shownOffline = this.#lane.shownOffline;

  readonly list = computed(() => this.listOf(this.#current.id()));
  readonly sections = computed(() => sectionsOf(this.list()?.items ?? [], this.store()?.aisles ?? []));
  readonly trolley = computed(() => trolleyOf(this.list()?.items ?? []));
  readonly total = computed(() => this.list()?.items.length ?? 0);
  readonly left = computed(() => this.total() - this.trolley().length);

  constructor() {
    effect(() => {
      const status = this.#sessionStore.status();
      const member = this.#owner.id();
      const doubted = this.#owner.doubted();
      untracked(() => {
        if (status !== 'ready') {
          this.#member = undefined;
          this.#clear();
          return;
        }
        if (this.#member && this.#member !== member) {
          this.#clear();
        }
        this.#member = member;
        this.#lane.doubt(doubted);
        void this.load();
      });
    });

    fromEvent(this.#document, 'visibilitychange')
      .pipe(
        filter(() => this.#document.visibilityState === 'visible' && this.#sessionStore.status() === 'ready'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.#catchUp());

    inject(ListEvents)
      .signals.pipe(takeUntilDestroyed())
      .subscribe((heard) => this.#hear(heard));
  }

  load(): Promise<void> {
    return this.#lane.load();
  }

  async readAgain(): Promise<void> {
    const read = this.load();
    if (await this.#lane.idle()) {
      await read;
    }
  }

  listOf(storeId: string | undefined): ShoppingList | undefined {
    const list = storeId ? this.#lists.of(storeId).list() : undefined;
    if (!list) {
      return undefined;
    }
    const writes = this.#lane.queue().filter((write) => write.storeId === storeId);
    return project(list, writes, this.#sessionStore.member()!, this.#catalogue.known());
  }

  async readList(storeId: string): Promise<RecipeWriteFailure | undefined> {
    if (!(await this.#lane.idle())) {
      return 'offline';
    }
    try {
      const list = this.#lists.of(storeId);
      list.adopt(await list.fetch());
      return undefined;
    } catch (error) {
      return this.#refused(error);
    }
  }

  add(request: AddRequest, from?: ListItem): void {
    this.#lists.dismissNotice();
    const key = crypto.randomUUID();
    const at = new Date().toISOString();
    this.#lane.enqueue({
      kind: 'add',
      key,
      itemId: `${LOCAL}${key}`,
      storeId: this.#current.store()?.id,
      request,
      at,
      from,
    });
  }

  change(itemId: string, quantity: number): void {
    this.#lists.dismissNotice();
    this.#lane.enqueue({ kind: 'change', key: crypto.randomUUID(), itemId, storeId: this.#current.id(), quantity });
  }

  remove(itemId: string): void {
    this.#lists.dismissNotice();
    this.#lane.enqueue({ kind: 'remove', key: crypto.randomUUID(), itemId, storeId: this.#current.id() });
  }

  take(itemId: string, taken: boolean): void {
    this.#lists.dismissNotice();
    const at = new Date().toISOString();
    this.#lane.enqueue({ kind: 'take', key: crypto.randomUUID(), itemId, storeId: this.#current.id(), taken, at });
  }

  async finish(listId: string, forgottenItemIds: string[]): Promise<ShoppingList | undefined> {
    const list = this.#lists.shown();
    if (!(await this.#lane.idle())) {
      return undefined;
    }
    try {
      return await list?.finish(listId, forgottenItemIds);
    } catch (error) {
      this.heed(error);
      return undefined;
    }
  }

  async addRecipes(storeId: string, addition: ListAddition): Promise<RecipeWriteFailure | undefined> {
    if (!(await this.#lane.idle())) {
      return 'offline';
    }
    const here = storeId === this.#current.id();
    if (!here && !this.stores().some(({ id }) => id === storeId)) {
      return 'store';
    }
    try {
      await this.#lists.of(storeId).addAll(addition);
      if (!here) {
        void this.refreshStores();
      }
      return undefined;
    } catch (error) {
      return this.#refused(error);
    }
  }

  async withdraw(recipeId: string): Promise<{ restore?: Restore; failure?: RecipeWriteFailure }> {
    const storeId = this.#current.id()!;
    if (!(await this.#lane.idle())) {
      return { failure: 'offline' };
    }
    try {
      const { before, after } = await this.#lists.of(storeId).withdraw(recipeId);
      return { restore: takenBack(storeId, before, after, recipeId) };
    } catch (error) {
      return { failure: this.#refused(error) };
    }
  }

  heed(error: unknown): void {
    if (problemCode(error) === ErrorCode['store-not-found']) {
      void this.load();
    }
  }

  select(storeId: string): void {
    this.#current.select(storeId);
    this.#lists.switched();
    void this.load();
  }

  storeChanged(store: Store): void {
    this.#current.put(store);
    void this.load();
  }

  storeCreated(store: Store): void {
    this.#current.put(store);
    this.select(store.id);
  }

  removingStore(storeId: string, removing: boolean): void {
    this.#current.leaving(storeId, removing);
  }

  storeRemoved(storeId: string): void {
    this.#lane.discard(storeId);
    this.#current.forget(storeId);
    this.#lists.drop(storeId);
    void this.load();
  }

  async refreshStores(): Promise<boolean> {
    try {
      if (await this.#lists.refreshStores()) {
        void this.load();
      }
      return true;
    } catch {
      return false;
    }
  }

  reportGone(): void {
    this.#lists.warn('gone');
  }

  dismissNotice(): void {
    this.#lists.dismissNotice();
  }

  #refused(error: unknown): RecipeWriteFailure {
    if (answerMayBeLost(error)) {
      void this.load();
      return this.#document.defaultView!.navigator.onLine ? 'unreachable' : 'offline';
    }
    const code = problemCode(error)!;
    if (code === ErrorCode['article-not-found']) {
      this.#catalogue.reload();
    }
    this.heed(error);
    return FAILURES[code] ?? 'refused';
  }

  #catchUp(): void {
    this.#lane.wake();
    void this.load();
  }

  #hear(heard: StreamSignal): void {
    if (heard.kind === 'opened') {
      this.#catchUp();
    } else if (heard.kind === 'refused') {
      void this.load();
    } else {
      this.#receive(heard.event);
    }
  }

  #readAgain(here: boolean): void {
    if (here) {
      void this.load();
    } else {
      void this.refreshStores();
    }
  }

  #receive(event: ListEvent): void {
    const { type, storeId, listId, revision, startedAt, item, itemId, mutationId, author } = event;
    if (!storeId) {
      return;
    }
    const here = storeId === this.#current.id();
    if (type === 'store-changed') {
      void this.load();
      return;
    }
    if (type === 'list-finished') {
      if (!here || !listId || !this.#lists.of(storeId).isRetired(listId)) {
        this.#readAgain(here);
      }
      return;
    }
    if (!listId || revision === undefined) {
      this.#readAgain(here);
      return;
    }
    const change: ListChange = { listId, revision, startedAt, item };
    const settled = !!mutationId && this.#lane.settle(mutationId, change);
    if (!here) {
      void this.refreshStores();
      return;
    }
    const list = this.#lists.of(storeId);
    if (!settled) {
      if (list.needsRead(change, itemId)) {
        void this.load();
      } else {
        list.receive(change, itemId);
      }
    }
    const announced = type === 'item-added' || type === 'item-taken';
    if (announced && startedAt && author.id !== this.#sessionStore.member()?.id && listId === list.list()?.id) {
      this.#news.set({ type, by: author.firstName, item: item! });
    }
  }

  #clear(): void {
    this.#lane.clear();
    this.#lists.clear();
    this.#news.set(undefined);
  }
}
