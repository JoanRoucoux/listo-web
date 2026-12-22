import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import type { ListChange, ListEvent, ListItem, ShoppingList, Store } from '@core/api-client/listoAPI.schemas';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { SessionStore } from '@core/session/session-store';

import { ListEvents, type StreamSignal } from './list-events';
import { sectionsOf, trolleyOf } from './list-rules';
import { type AddRequest, LOCAL, project } from './pending-writes';
import { ServerList } from './server-list';
import { WriteLane } from './write-lane';

export type News = { type: 'item-added' | 'item-taken'; by: string; item: ListItem };

@Injectable({ providedIn: 'root' })
export class ShoppingListStore {
  #server = inject(ServerList);
  #lane = inject(WriteLane);
  #catalogue = inject(CatalogueStore);
  #sessionStore = inject(SessionStore);
  #document = inject(DOCUMENT);

  readonly #news = signal<News | undefined>(undefined);

  readonly news = this.#news.asReadonly();
  readonly store = this.#server.store;
  readonly failure = this.#server.failure;
  readonly notice = this.#server.notice;
  readonly pending = this.#lane.pending;
  readonly offline = this.#lane.offline;
  readonly shownOffline = this.#lane.shownOffline;

  readonly list = computed<ShoppingList | undefined>(() => {
    const list = this.#server.list();
    return list && project(list, this.#lane.queue(), this.#sessionStore.member()!, this.#catalogue.articles());
  });
  readonly sections = computed(() => sectionsOf(this.list()?.items ?? [], this.store()?.aisles ?? []));
  readonly trolley = computed(() => trolleyOf(this.list()?.items ?? []));
  readonly total = computed(() => this.list()?.items.length ?? 0);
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
      .subscribe(() => this.#catchUp());

    inject(ListEvents)
      .signals.pipe(takeUntilDestroyed())
      .subscribe((heard) => this.#hear(heard));
  }

  load(): Promise<void> {
    return this.#lane.load();
  }

  add(request: AddRequest, from?: ListItem): void {
    this.#server.dismissNotice();
    const key = crypto.randomUUID();
    const at = new Date().toISOString();
    this.#lane.enqueue({ kind: 'add', key, itemId: `${LOCAL}${key}`, request, at, from });
  }

  change(itemId: string, quantity: number): void {
    this.#server.dismissNotice();
    this.#lane.enqueue({ kind: 'change', key: crypto.randomUUID(), itemId, quantity });
  }

  remove(itemId: string): void {
    this.#server.dismissNotice();
    this.#lane.enqueue({ kind: 'remove', key: crypto.randomUUID(), itemId });
  }

  take(itemId: string, taken: boolean): void {
    this.#server.dismissNotice();
    this.#lane.enqueue({ kind: 'take', key: crypto.randomUUID(), itemId, taken, at: new Date().toISOString() });
  }

  async finish(listId: string, forgottenItemIds: string[]): Promise<ShoppingList | undefined> {
    return (await this.#lane.idle()) ? this.#server.finish(listId, forgottenItemIds) : undefined;
  }

  storeChanged(store: Store): void {
    this.#server.setStore(store);
    void this.load();
  }

  reportGone(): void {
    this.#server.warn('gone');
  }

  dismissNotice(): void {
    this.#server.dismissNotice();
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

  #receive(event: ListEvent): void {
    const { type, listId, revision, startedAt, item, itemId, mutationId, author } = event;
    if (type === 'list-finished' || type === 'store-changed') {
      if (type === 'store-changed' || !this.#server.isRetired(listId)) {
        void this.load();
      }
      return;
    }
    const change: ListChange = { listId, revision, startedAt, item };
    const settled = !!mutationId && this.#lane.settle(mutationId, change);
    if (!settled) {
      if (this.#server.needsRead(change, itemId)) {
        void this.load();
      } else {
        this.#server.receive(change, itemId);
      }
    }
    const announced = type === 'item-added' || type === 'item-taken';
    if (announced && startedAt && author.id !== this.#sessionStore.member()?.id && listId === this.#server.list()?.id) {
      this.#news.set({ type, by: author.firstName, item: item! });
    }
  }

  #clear(): void {
    this.#lane.clear();
    this.#server.clear();
    this.#news.set(undefined);
  }
}
