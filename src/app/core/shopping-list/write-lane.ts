import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { type Observable, firstValueFrom, fromEvent } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import type { ArticleCreation, ListChange, ListItem } from '@core/api-client/listoAPI.schemas';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { findByName, foldName } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';

import type { AddRequest, Addition, PendingWrite } from './pending-writes';
import { delayOf } from './retry-delays';
import { type ListNotice, REQUEST, ServerList } from './server-list';

const UNANSWERED: readonly (number | undefined)[] = [undefined, 0, 502, 503, 504];
const SERVER_ERRORS = 3;
const TROUBLE_SHOWN_MS = 2_000;

const articleKey = ({ article, articleId }: AddRequest): string =>
  article ? `name:${foldName(article.name)}` : `id:${articleId}`;

@Injectable({ providedIn: 'root' })
export class WriteLane {
  #listService = inject(ListService);
  #server = inject(ServerList);
  #catalogue = inject(CatalogueStore);
  #updateHold = inject(UpdateHold);
  #document = inject(DOCUMENT);
  #window = this.#document.defaultView!;

  #readAttempts = 0;
  #readRetry: ReturnType<typeof setTimeout> | undefined;
  #trouble: ReturnType<typeof setTimeout> | undefined;

  readonly #queue = signal<readonly PendingWrite[]>([]);
  readonly #unanswered = signal(false);
  readonly #disconnected = signal(!this.#window.navigator.onLine);
  readonly #lasting = signal(false);

  #generation = 0;
  #running = false;
  #readWanted = false;
  #readers: (() => void)[] = [];
  #waiters: ((emptied: boolean) => void)[] = [];
  #attempts = 0;
  #serverErrors = 0;
  #woken = false;
  #wakeUp: (() => void) | undefined;
  #release: (() => void) | undefined;

  readonly queue = this.#queue.asReadonly();
  readonly pending = computed(() => this.#queue().length);
  readonly offline = computed(() => this.#disconnected() || this.#unanswered());
  readonly shownOffline = computed(() => this.#disconnected() || this.#lasting());

  constructor() {
    fromEvent(this.#window, 'online')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.#disconnected.set(false);
        this.wake();
      });
    fromEvent(this.#window, 'offline')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.#disconnected.set(true));
    inject(DestroyRef).onDestroy(() => this.#stopTimers());
  }

  enqueue(write: PendingWrite): void {
    this.#update((queue) => [...queue, write]);
    void this.#run();
  }

  load(): Promise<void> {
    this.#readWanted = true;
    const read = new Promise<void>((resolve) => this.#readers.push(resolve));
    void this.#run();
    return read;
  }

  wake(): void {
    this.#woken = true;
    this.#wakeUp?.();
  }

  idle(): Promise<boolean> {
    if (this.offline()) {
      return Promise.resolve(false);
    }
    return this.pending() ? new Promise((resolve) => this.#waiters.push(resolve)) : Promise.resolve(true);
  }

  settle(mutationId: string, change: ListChange): boolean {
    const write = this.#queue().find((other) => other.kind === 'add' && other.key === mutationId);
    if (!write) {
      return false;
    }
    if (!this.#server.needsRead(change)) {
      this.#commit(write, change.item, () => this.#server.receive(change));
    }
    this.wake();
    return true;
  }

  clear(): void {
    this.#generation += 1;
    this.#running = false;
    this.#readWanted = false;
    this.#attempts = 0;
    this.#serverErrors = 0;
    this.#readAttempts = 0;
    this.#stopTimers();
    this.#settleWaiters(false);
    this.#readers.splice(0).forEach((resolve) => resolve());
    this.#setUnanswered(false);
    this.#update(() => []);
    this.wake();
  }

  async #run(): Promise<void> {
    if (this.#running) {
      return;
    }
    const generation = this.#generation;
    this.#running = true;
    while (generation === this.#generation && (this.pending() || this.#readWanted)) {
      const write = this.#queue()[0];
      await (write ? this.#send(write) : this.#read());
    }
    if (generation === this.#generation) {
      this.#running = false;
    }
  }

  async #read(): Promise<void> {
    this.#readWanted = false;
    clearTimeout(this.#readRetry);
    const generation = this.#generation;
    const readers = this.#readers.splice(0);
    const failure = await this.#server.read();
    if (generation === this.#generation) {
      this.#afterRead(failure);
    }
    readers.forEach((resolve) => resolve());
  }

  #afterRead(failure: { error: unknown } | undefined): void {
    if (!failure || !UNANSWERED.includes(problemStatus(failure.error))) {
      this.#answered();
    }
    if (!failure) {
      this.#readAttempts = 0;
      return;
    }
    this.#readAttempts += 1;
    this.#readRetry = setTimeout(() => {
      if (this.#document.visibilityState === 'visible') {
        void this.load();
      }
    }, delayOf(this.#readAttempts));
  }

  #answered(): void {
    this.#disconnected.set(false);
    this.#setUnanswered(false);
  }

  #setUnanswered(unanswered: boolean): void {
    this.#unanswered.set(unanswered);
    if (unanswered) {
      this.#trouble ??= setTimeout(() => this.#lasting.set(true), TROUBLE_SHOWN_MS);
    } else {
      clearTimeout(this.#trouble);
      this.#trouble = undefined;
      this.#lasting.set(false);
    }
  }

  #stopTimers(): void {
    clearTimeout(this.#readRetry);
    clearTimeout(this.#trouble);
  }

  #isCurrent(generation: number, write: PendingWrite): boolean {
    return generation === this.#generation && this.#queue().some(({ key }) => key === write.key);
  }

  #request(write: PendingWrite): Observable<ListChange> {
    if (write.kind === 'add') {
      return this.#listService.addItem({ ...write.request, mutationId: write.key }, REQUEST);
    }
    const itemId = this.#server.serverId(write.itemId);
    switch (write.kind) {
      case 'change':
        return this.#listService.changeItem(itemId, { quantity: write.quantity }, REQUEST);
      case 'remove':
        return this.#listService.removeItem(itemId, REQUEST);
      case 'take':
        return this.#listService.takeItem(itemId, { taken: write.taken }, REQUEST);
    }
  }

  async #send(write: PendingWrite): Promise<void> {
    const generation = this.#generation;
    this.#woken = false;
    const removedId = write.kind === 'remove' ? this.#server.serverId(write.itemId) : undefined;
    try {
      const change = await firstValueFrom(this.#request(write));
      if (generation !== this.#generation) {
        return;
      }
      this.#answered();
      if (!this.#isCurrent(generation, write)) {
        this.#server.receive(change, removedId);
        return;
      }
      const stale = this.#attempts > 0 || this.#server.needsRead(change, removedId);
      const next = stale ? await this.#server.fetch() : undefined;
      if (this.#isCurrent(generation, write)) {
        this.#commit(write, change.item, () =>
          next ? this.#server.adopt(next) : this.#server.receive(change, removedId),
        );
      }
    } catch (error) {
      if (this.#isCurrent(generation, write)) {
        await this.#recover(write, error);
      }
    }
  }

  #commit(write: PendingWrite, item: ListItem | undefined, apply: () => void): void {
    const known = !!item && this.#server.has(item.id);
    apply();
    if (write.kind === 'add') {
      this.#resolve(write, item, known);
    }
    this.#setUnanswered(false);
    this.#remove(write);
  }

  #resolve(write: Addition, item: ListItem | undefined, known: boolean): void {
    if (!item) {
      if (this.#queue().some((other) => other !== write && other.itemId === write.itemId && other.kind !== 'remove')) {
        this.#server.warn('gone');
      }
      this.#update((queue) => queue.filter((other) => other === write || other.itemId !== write.itemId));
    } else if (known) {
      const itemId = this.#server.shownId(item.id);
      this.#server.merge(write.itemId, item.id);
      this.#update((queue) =>
        queue.map((other) => (other !== write && other.itemId === write.itemId ? { ...other, itemId } : other)),
      );
    } else {
      this.#server.alias(item.id, write.itemId);
    }
    if (write.request.article) {
      this.#catalogue.reload();
    }
  }

  async #recover(write: PendingWrite, error: unknown): Promise<void> {
    const status = problemStatus(error);
    this.#attempts += 1;
    if (UNANSWERED.includes(status)) {
      await this.#waitForNetwork();
      return;
    }
    this.#answered();
    if (status! >= 500) {
      this.#serverErrors += 1;
      if (this.#serverErrors < SERVER_ERRORS) {
        await this.#wait();
      } else {
        this.#drop(write, 'failed');
        this.#readWanted = true;
      }
      return;
    }
    const code = problemCode(error);
    if (status === 401) {
      this.#drop(write);
    } else if (write.kind !== 'add' && status === 404) {
      await this.#dropGone(write);
    } else if (write.kind === 'add' && write.request.article && code === 'article-exists') {
      await this.#reuseArticle(write, write.request.article);
    } else {
      if (code === 'article-not-found') {
        this.#catalogue.reload();
      }
      this.#drop(write, 'failed');
    }
  }

  async #dropGone(write: PendingWrite): Promise<void> {
    const generation = this.#generation;
    const listId = this.#server.list()?.id;
    try {
      const next = await this.#server.fetch();
      if (this.#isCurrent(generation, write)) {
        this.#server.adopt(next);
        this.#drop(write, this.#server.list()?.id === listId ? 'gone' : undefined);
      }
    } catch {
      if (this.#isCurrent(generation, write)) {
        await this.#waitForNetwork();
      }
    }
  }

  async #reuseArticle(write: Addition, article: ArticleCreation): Promise<void> {
    const generation = this.#generation;
    try {
      const found = findByName(await this.#catalogue.refresh(), article.name);
      if (!this.#isCurrent(generation, write)) {
        return;
      }
      if (!found) {
        this.#drop(write, 'failed');
        return;
      }
      const quantity = found.unit === article.unit ? write.request.quantity : found.usualQuantity;
      this.#update((queue) =>
        queue.map((other) => (other === write ? { ...write, request: { articleId: found.id, quantity } } : other)),
      );
    } catch {
      if (this.#isCurrent(generation, write)) {
        await this.#waitForNetwork();
      }
    }
  }

  #drop(write: PendingWrite, notice?: ListNotice): void {
    if (write.kind === 'add') {
      const heir = this.#queue().find(
        (other) => other !== write && other.kind === 'add' && articleKey(other.request) === articleKey(write.request),
      );
      this.#update((queue) =>
        queue.flatMap((other) => {
          if (other === write || other.itemId !== write.itemId) {
            return [other];
          }
          return heir ? [{ ...other, itemId: heir.itemId }] : [];
        }),
      );
    }
    this.#remove(write);
    if (notice) {
      this.#server.warn(notice);
    }
  }

  #remove(write: PendingWrite): void {
    this.#attempts = 0;
    this.#serverErrors = 0;
    this.#update((queue) => queue.filter(({ key }) => key !== write.key));
  }

  #update(next: (queue: readonly PendingWrite[]) => readonly PendingWrite[]): void {
    this.#queue.update(next);
    if (this.#queue().length) {
      this.#release ??= this.#updateHold.acquire();
    } else {
      this.#release?.();
      this.#release = undefined;
      this.#settleWaiters(true);
    }
  }

  async #waitForNetwork(): Promise<void> {
    this.#setUnanswered(true);
    this.#settleWaiters(false);
    await this.#wait();
  }

  #wait(): Promise<void> {
    if (this.#woken) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        this.#wakeUp = undefined;
        resolve();
      };
      const timer = setTimeout(done, delayOf(this.#attempts));
      this.#wakeUp = done;
    });
  }

  #settleWaiters(emptied: boolean): void {
    this.#waiters.splice(0).forEach((resolve) => resolve(emptied));
  }
}
