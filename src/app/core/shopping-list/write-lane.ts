import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import type { ArticleCreation, ListChange, ListItem } from '@core/api-client/listoAPI.schemas';
import { problemCode, problemStatus } from '@core/api-problem/problem-code';
import { findByName } from '@core/catalogue/article-search';
import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { UpdateHold } from '@core/pwa/update-hold';

import { Connectivity } from './connectivity';
import { CurrentStore } from './current-store';
import { KeptQueue } from './kept-queue';
import { type Addition, type PendingWrite, withoutDependents } from './pending-writes';
import { resolvedQueue, reusingArticle } from './resolved-addition';
import { Backoff, Pause } from './retry-delays';
import type { ServerList } from './server-list';
import { type ListNotice, ServerLists } from './server-lists';
import { requestOf } from './write-request';

const UNANSWERED: readonly (number | undefined)[] = [undefined, 0, 502, 503, 504];
const SERVER_ERRORS = 3;

@Injectable({ providedIn: 'root' })
export class WriteLane {
  #listService = inject(ListService);
  #lists = inject(ServerLists);
  #current = inject(CurrentStore);
  #catalogue = inject(CatalogueStore);
  #updateHold = inject(UpdateHold);
  #document = inject(DOCUMENT);
  #kept = inject(KeptQueue);
  #window = this.#document.defaultView!;

  readonly #readRetry = new Backoff();

  readonly #queue = signal<readonly PendingWrite[]>([]);
  readonly #connectivity = new Connectivity(this.#window, () => this.wake());

  #generation = 0;
  #running = false;
  #readWanted = false;
  #readers: (() => void)[] = [];
  #waiters: ((emptied: boolean) => void)[] = [];
  #attempts = 0;
  #serverErrors = 0;
  readonly #pause = new Pause();
  #release: (() => void) | undefined;

  readonly queue = this.#queue.asReadonly();
  readonly pending = computed(() => this.#queue().length);
  readonly offline = this.#connectivity.offline;
  readonly shownOffline = this.#connectivity.shownOffline;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#generation += 1;
      this.#readRetry.cancel();
      this.#connectivity.destroy();
    });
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

  doubt(doubted: boolean): void {
    this.#connectivity.doubt(doubted);
  }

  wake(): void {
    this.#pause.wake();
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
    const list = this.#listOf(write);
    if (!list.needsRead(change)) {
      this.#commit(write, change.item, () => list.receive(change));
    }
    this.wake();
    return true;
  }

  discard(storeId: string): void {
    if (this.#queue()[0]?.storeId === storeId) {
      this.#attempts = 0;
      this.#serverErrors = 0;
    }
    this.#update((queue) => queue.filter((write) => write.storeId !== storeId));
    this.wake();
  }

  clear(): void {
    this.#generation += 1;
    this.#kept.reset();
    this.#running = false;
    this.#readWanted = false;
    this.#attempts = 0;
    this.#serverErrors = 0;
    this.#readRetry.reset();
    this.#settleWaiters(false);
    this.#readers.splice(0).forEach((resolve) => resolve());
    this.#connectivity.clear();
    this.#update(() => []);
    this.wake();
  }

  async #run(): Promise<void> {
    if (this.#running) {
      return;
    }
    const generation = this.#generation;
    this.#running = true;
    const restoring = this.#kept.restore((writes) => this.#update((queue) => [...writes, ...queue]));
    if (restoring) {
      await restoring;
    }
    while (generation === this.#generation && !this.#kept.holdsBack() && (this.pending() || this.#readWanted)) {
      const write = this.#queue()[0];
      if (!write) {
        await this.#read();
      } else {
        await (write.storeId ? this.#send(write) : this.#assign());
      }
    }
    if (generation === this.#generation) {
      this.#running = false;
      if (this.#kept.holdsBack()) {
        this.#readers.splice(0).forEach((resolve) => resolve());
      }
    }
  }

  async #assign(): Promise<void> {
    const generation = this.#generation;
    this.#pause.arm();
    if (!this.#current.store()) {
      try {
        await this.#lists.refreshStores();
      } catch {
        if (generation === this.#generation) {
          this.#attempts += 1;
          await this.#waitForNetwork();
        }
        return;
      }
    }
    if (generation !== this.#generation) {
      return;
    }
    const storeId = this.#current.store()?.id;
    this.#update((queue) => queue.map((write) => ({ ...write, storeId: write.storeId ?? storeId })));
  }

  #listOf(write: PendingWrite): ServerList {
    return this.#lists.of(write.storeId!);
  }

  async #read(): Promise<void> {
    this.#readWanted = false;
    this.#readRetry.cancel();
    const generation = this.#generation;
    const readers = this.#readers.splice(0);
    const failure = await this.#lists.read(() => void this.load());
    if (generation === this.#generation) {
      this.#afterRead(failure);
    }
    readers.forEach((resolve) => resolve());
  }

  #afterRead(failure: { error: unknown } | undefined): void {
    if (!failure || !UNANSWERED.includes(problemStatus(failure.error))) {
      this.#connectivity.answered();
    }
    if (!failure) {
      this.#readRetry.reset();
      return;
    }
    this.#readRetry.later(() => {
      if (this.#document.visibilityState === 'visible') {
        void this.load();
      }
    });
  }

  #isCurrent(generation: number, write: PendingWrite): boolean {
    return generation === this.#generation && this.#queue().some(({ key }) => key === write.key);
  }

  async #send(write: PendingWrite): Promise<void> {
    const generation = this.#generation;
    this.#pause.arm();
    const stored = this.#kept.stored();
    if (stored) {
      await stored;
      if (!this.#isCurrent(generation, write)) {
        return;
      }
    }
    const list = this.#listOf(write);
    const removedId = write.kind === 'remove' ? list.serverId(write.itemId) : undefined;
    try {
      const change = await firstValueFrom(requestOf(this.#listService, write, list));
      if (generation !== this.#generation) {
        return;
      }
      this.#connectivity.answered();
      if (!this.#isCurrent(generation, write)) {
        list.receive(change, removedId);
        return;
      }
      const stale = this.#attempts > 0 || this.#kept.replays(write.key) || list.needsRead(change, removedId);
      const next = stale ? await list.fetch() : undefined;
      if (this.#isCurrent(generation, write)) {
        this.#commit(write, change.item, () => (next ? list.adopt(next) : list.receive(change, removedId)));
      }
    } catch (error) {
      if (this.#isCurrent(generation, write)) {
        await this.#recover(write, error);
      }
    }
  }

  #commit(write: PendingWrite, item: ListItem | undefined, apply: () => void): void {
    const known = !!item && this.#listOf(write).has(item.id);
    apply();
    if (write.kind === 'add') {
      this.#resolve(write, item, known);
    }
    this.#connectivity.setUnanswered(false);
    this.#remove(write);
  }

  #resolve(write: Addition, item: ListItem | undefined, known: boolean): void {
    const { queue, lostFollowers } = resolvedQueue(this.#queue(), write, this.#listOf(write), item, known);
    if (lostFollowers) {
      this.#warnGone(write);
    }
    this.#update(() => queue);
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
    this.#connectivity.answered();
    if (status! >= 500) {
      this.#serverErrors += 1;
      if (this.#serverErrors < SERVER_ERRORS) {
        await this.#pause.wait(this.#attempts);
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
      if (code === 'store-not-found') {
        this.#abandon(write.storeId);
      }
    }
  }

  async #dropGone(write: PendingWrite): Promise<void> {
    const generation = this.#generation;
    const list = this.#listOf(write);
    const listId = list.list()?.id;
    const restored = list.stale();
    try {
      const next = await list.fetch();
      if (this.#isCurrent(generation, write)) {
        list.adopt(next);
        this.#drop(write);
        if (list.list()?.id === listId) {
          this.#warnGone(write);
        } else if (restored && write.storeId === this.#current.id()) {
          this.#lists.warn('finished');
        }
      }
    } catch (error) {
      if (!this.#isCurrent(generation, write)) {
        return;
      }
      if (problemStatus(error) === 404) {
        this.#drop(write);
        this.#abandon(write.storeId);
      } else {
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
      this.#update((queue) => queue.map((other) => (other === write ? reusingArticle(write, article, found) : other)));
    } catch {
      if (this.#isCurrent(generation, write)) {
        await this.#waitForNetwork();
      }
    }
  }

  #abandon(storeId: string | undefined): void {
    this.#update((queue) => queue.filter((write) => write.storeId !== storeId || write.kind === 'add'));
    this.#readWanted = true;
  }

  #warnGone(write: PendingWrite): void {
    if (write.storeId === this.#current.id()) {
      this.#lists.warn('gone');
    }
  }

  #drop(write: PendingWrite, notice?: ListNotice): void {
    this.#update((queue) => withoutDependents(queue, write));
    this.#remove(write);
    if (notice) {
      this.#lists.warn(notice);
    }
  }

  #remove(write: PendingWrite): void {
    this.#attempts = 0;
    this.#serverErrors = 0;
    this.#update((queue) => queue.filter(({ key }) => key !== write.key));
  }

  #update(next: (queue: readonly PendingWrite[]) => readonly PendingWrite[]): void {
    this.#queue.update(next);
    this.#kept.keep(this.#queue());
    if (this.#queue().length) {
      this.#release ??= this.#updateHold.acquire();
    } else {
      this.#release?.();
      this.#release = undefined;
      this.#settleWaiters(true);
    }
  }

  async #waitForNetwork(): Promise<void> {
    this.#connectivity.setUnanswered(true);
    this.#settleWaiters(false);
    await this.#pause.wait(this.#attempts);
  }

  #settleWaiters(emptied: boolean): void {
    this.#waiters.splice(0).forEach((resolve) => resolve(emptied));
  }
}
