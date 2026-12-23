import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { firstValueFrom } from 'rxjs';

import type { Store, StoreOverview } from '@core/api-client/listoAPI.schemas';
import { StoreService } from '@core/api-client/store/store.service';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

export const STORE_KEY = 'listo.store';

const REQUEST = { timeout: 10_000 };

@Injectable({ providedIn: 'root' })
export class CurrentStore {
  #storeService = inject(StoreService);
  #storage = inject(DOCUMENT).defaultView!.localStorage;
  #sessionStore = inject(SessionStore);
  #owner = inject(DeviceOwner);
  #device = inject(DeviceStorage);

  readonly #stores = signal<StoreOverview[]>([]);
  readonly #chosen = signal(this.#storage.getItem(STORE_KEY) ?? undefined);

  #running: Promise<boolean> | undefined;
  #waiting: Promise<boolean> | undefined;
  #changes = 0;
  #generation = 0;
  #member: string | undefined;
  #leaving = new Set<string>();

  readonly stores = this.#stores.asReadonly();
  readonly id = computed(() => this.#chosen() ?? this.#stores()[0]?.id);
  readonly store = computed(() => this.#stores().find((store) => store.id === this.id()));

  constructor() {
    effect(() => {
      const status = this.#sessionStore.status();
      const member = this.#owner.id();
      untracked(() => this.#follow(status, member));
    });
  }

  restore(stores: StoreOverview[]): void {
    if (!this.#stores().length) {
      this.#stores.set(stores);
    }
  }

  read(): Promise<boolean> {
    if (this.#owner.doubted()) {
      return Promise.reject(new Error('The session is not confirmed'));
    }
    if (!this.#running) {
      this.#running = this.#fetch().finally(() => (this.#running = undefined));
      return this.#running;
    }
    this.#waiting ??= this.#running
      .catch(() => false)
      .then(() => {
        this.#waiting = undefined;
        return this.read();
      });
    return this.#waiting;
  }

  async #fetch(): Promise<boolean> {
    const changes = this.#changes;
    const generation = this.#generation;
    const stores = await firstValueFrom(this.#storeService.listStores(REQUEST));
    if (generation !== this.#generation || changes !== this.#changes) {
      return false;
    }
    const shown = this.store()?.id;
    this.#stores.set(stores);
    this.#keep();
    const chosen = this.#chosen();
    if (chosen && !stores.some(({ id }) => id === chosen)) {
      this.#release();
    }
    return !!shown && !this.#leaving.has(shown) && !stores.some(({ id }) => id === shown);
  }

  select(storeId: string): void {
    this.#chosen.set(storeId);
    this.#storage.setItem(STORE_KEY, storeId);
  }

  leaving(storeId: string, leaving: boolean): void {
    if (leaving) {
      this.#leaving.add(storeId);
    } else {
      this.#leaving.delete(storeId);
    }
  }

  put(store: Store): void {
    this.#changes += 1;
    this.#stores.update((stores) =>
      stores.some(({ id }) => id === store.id)
        ? stores.map((other) => (other.id === store.id ? { ...other, ...store } : other))
        : [...stores, { ...store, left: 0 }],
    );
    this.#keep();
  }

  forget(storeId: string): void {
    this.#changes += 1;
    this.#stores.update((stores) => stores.filter(({ id }) => id !== storeId));
    this.#keep();
    if (this.#chosen() === storeId) {
      this.#release();
    }
  }

  clear(): void {
    this.#generation += 1;
    this.#stores.set([]);
  }

  #keep(): void {
    const owner = this.#owner.id();
    if (owner && owner === this.#member) {
      void this.#device.write(owner, 'stores', this.#stores());
    }
  }

  #follow(status: SessionStatus, member: string | undefined): void {
    if (status === 'ready') {
      if (this.#member && this.#member !== member) {
        this.clear();
        this.#release();
      }
      this.#member = member;
      return;
    }
    this.clear();
    if (status !== 'loading' && status !== 'unreachable') {
      this.#release();
    }
  }

  #release(): void {
    this.#chosen.set(undefined);
    this.#storage.removeItem(STORE_KEY);
  }
}
