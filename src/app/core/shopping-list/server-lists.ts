import { Injectable, computed, inject, signal } from '@angular/core';

import { ListService } from '@core/api-client/list/list.service';
import type { ShoppingList } from '@core/api-client/listoAPI.schemas';
import { UpdateHold } from '@core/pwa/update-hold';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage, type KeptList } from '@core/storage/device-storage';
import { WritesLock } from '@core/storage/writes-lock';

import { CurrentStore } from './current-store';
import { ServerList } from './server-list';

export type ListNotice = 'finished' | 'closed' | 'gone' | 'failed';

@Injectable({ providedIn: 'root' })
export class ServerLists {
  #listService = inject(ListService);
  #updateHold = inject(UpdateHold);
  #current = inject(CurrentStore);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #lock = inject(WritesLock);

  readonly #failure = signal(false);
  readonly #notice = signal<ListNotice | undefined>(undefined);

  #lists = new Map<string, ServerList>();
  #generation = 0;
  #member: string | undefined;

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
        changed: () => this.#keep(),
      });
      this.#lists.set(storeId, list);
    }
    return list;
  }

  restore(kept: Record<string, KeptList>, waiting: ReadonlySet<string>): void {
    this.#member ??= this.#owner.id();
    Object.entries(kept).forEach(([storeId, list]) => this.of(storeId).restore(list, waiting));
  }

  async read(reread: () => void): Promise<{ error: unknown } | undefined> {
    const generation = this.#generation;
    const known = this.#current.id();
    try {
      const early = known ? this.of(known).fetch() : undefined;
      early?.catch(() => undefined);
      const stores = this.refreshStores();
      stores.catch(() => undefined);
      if (known && this.#current.stores().some(({ id }) => id === known)) {
        const list = await early!.catch(() => undefined);
        if (list) {
          void stores.then(
            (taken) => {
              if (taken && generation === this.#generation) {
                reread();
              }
            },
            () => undefined,
          );
          this.#adopt(generation, known, list);
          return undefined;
        }
      }
      await stores;
      if (generation !== this.#generation) {
        return undefined;
      }
      const storeId = this.#current.id()!;
      const list = await (storeId === known ? early! : this.of(storeId).fetch());
      this.#adopt(generation, storeId, list);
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
    this.#keep();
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
    this.#member = undefined;
    this.#failure.set(false);
    this.#notice.set(undefined);
  }

  #adopt(generation: number, storeId: string, list: ShoppingList): void {
    if (generation === this.#generation) {
      this.#member ??= this.#owner.id();
      this.of(storeId).adopt(list);
      this.#failure.set(false);
    }
  }

  #keep(): void {
    const owner = this.#owner.id();
    if (owner && owner === this.#member && this.#lock.holding()) {
      const kept = [...this.#lists].flatMap(([storeId, list]) => {
        const entry = list.kept();
        return entry ? [[storeId, entry] as const] : [];
      });
      void this.#storage.write(owner, 'lists', Object.fromEntries(kept));
    }
  }
}
