import { Injectable, inject } from '@angular/core';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { Logger } from '@core/logger/logger';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { WritesLock } from '@core/storage/writes-lock';

import { CurrentStore } from './current-store';
import { type PendingWrite, restorable } from './pending-writes';
import { ServerLists } from './server-lists';

@Injectable({ providedIn: 'root' })
export class KeptQueue {
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #lock = inject(WritesLock);
  #current = inject(CurrentStore);
  #lists = inject(ServerLists);
  #catalogue = inject(CatalogueStore);
  #logger = inject(Logger);

  #generation = 0;
  #restored = false;
  #member: string | undefined;
  #restoring: Promise<void> | undefined;
  #stored: Promise<void> | undefined;
  readonly #replayed = new Set<string>();

  restore(prepend: (writes: readonly PendingWrite[]) => void): Promise<void> | undefined {
    const owner = this.#owner.id();
    if (this.#restored || !owner) {
      return undefined;
    }
    if (!this.#restoring) {
      this.#member = owner;
      this.#restoring = this.#read(owner, prepend);
    }
    return this.#restoring;
  }

  keep(queue: readonly PendingWrite[]): void {
    const owner = this.#owner.id();
    if (this.#restored && owner === this.#member && this.#lock.holding()) {
      this.#stored = this.#storage.write(owner!, 'queue', queue);
    }
  }

  holdsBack(): boolean {
    return this.#owner.doubted() || this.#outlived();
  }

  stored(): Promise<void> | undefined {
    return this.#stored;
  }

  replays(key: string): boolean {
    return this.#replayed.has(key);
  }

  reset(): void {
    this.#generation += 1;
    this.#restored = false;
    this.#member = undefined;
    this.#restoring = undefined;
    this.#stored = undefined;
    this.#replayed.clear();
  }

  #outlived(): boolean {
    return this.#member !== undefined && this.#member !== this.#owner.id();
  }

  async #read(owner: string, prepend: (writes: readonly PendingWrite[]) => void): Promise<void> {
    const generation = this.#generation;
    const [holds, stores, lists, catalogue, queue] = await Promise.all([
      this.#lock.held,
      this.#storage.read(owner, 'stores'),
      this.#storage.read(owner, 'lists'),
      this.#storage.read(owner, 'catalogue'),
      this.#storage.read(owner, 'queue'),
    ]);
    if (generation !== this.#generation || this.#outlived()) {
      return;
    }
    this.#restored = true;
    let writes: readonly PendingWrite[] = [];
    this.#guarded(() => {
      writes = holds ? restorable(queue, Date.now()) : [];
      writes.forEach(({ key }) => this.#replayed.add(key));
      prepend(writes);
    });
    this.#guarded(() => {
      if (Array.isArray(stores)) {
        this.#current.restore(stores);
      }
    });
    this.#guarded(() => {
      if (Array.isArray(catalogue)) {
        this.#catalogue.restore(catalogue);
      }
    });
    this.#guarded(() => this.#lists.restore(lists ?? {}, new Set(writes.map(({ itemId }) => itemId))));
  }

  #guarded(restore: () => void): void {
    try {
      restore();
    } catch (error) {
      this.#logger.warn('WriteLane', 'Kept state could not be restored', error);
    }
  }
}
