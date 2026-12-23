import { Injectable, computed, inject, signal } from '@angular/core';

import { ListService } from '@core/api-client/list/list.service';
import { UpdateHold } from '@core/pwa/update-hold';

import { CurrentStore } from './current-store';
import { ServerList } from './server-list';

export type ListNotice = 'finished' | 'closed' | 'gone' | 'failed';

@Injectable({ providedIn: 'root' })
export class ServerLists {
  #listService = inject(ListService);
  #updateHold = inject(UpdateHold);
  #current = inject(CurrentStore);

  readonly #failure = signal(false);
  readonly #notice = signal<ListNotice | undefined>(undefined);

  #lists = new Map<string, ServerList>();
  #generation = 0;

  readonly failure = this.#failure.asReadonly();
  readonly notice = this.#notice.asReadonly();
  readonly shown = computed(() => {
    const storeId = this.#current.id();
    return storeId ? this.of(storeId) : undefined;
  });

  of(storeId: string): ServerList {
    let list = this.#lists.get(storeId);
    if (!list) {
      list = new ServerList({
        storeId,
        listService: this.#listService,
        updateHold: this.#updateHold,
        finishedElsewhere: () => {
          if (this.#current.id() === storeId) {
            this.#notice.set('finished');
          }
        },
      });
      this.#lists.set(storeId, list);
    }
    return list;
  }

  async read(): Promise<{ error: unknown } | undefined> {
    const generation = this.#generation;
    const known = this.#current.id();
    try {
      const early = known ? this.of(known).fetch() : undefined;
      early?.catch(() => undefined);
      await this.refreshStores();
      if (generation !== this.#generation) {
        return undefined;
      }
      const storeId = this.#current.id()!;
      const list = await (storeId === known ? early! : this.of(storeId).fetch());
      if (generation === this.#generation) {
        this.of(storeId).adopt(list);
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

  async refreshStores(): Promise<boolean> {
    const taken = await this.#current.read();
    if (taken) {
      this.warn('closed');
    }
    return taken;
  }

  drop(storeId: string): void {
    this.#lists.delete(storeId);
  }

  warn(notice: ListNotice): void {
    const shown = this.#notice();
    if (shown !== 'finished' && !(shown === 'closed' && notice === 'gone')) {
      this.#notice.set(notice);
    }
  }

  dismissNotice(): void {
    this.#notice.set(undefined);
  }

  switched(): void {
    this.#failure.set(false);
    this.#notice.set(undefined);
  }

  clear(): void {
    this.#generation += 1;
    this.#lists.clear();
    this.#failure.set(false);
    this.#notice.set(undefined);
  }
}
