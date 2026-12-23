import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { Logger } from '@core/logger/logger';

import type { DeviceStorage, Kept, KeptSession } from './device-storage';

const DATABASE = 'listo';
const STORE = 'kept';
const VERSION = 1;
const HALF_PATIENCE_MS = 1_500;
const TRIES = 3;
const GONE = new Set<string | undefined>(['AbortError', 'InvalidStateError', 'UnknownError', undefined]);
const WIPE_KEY = 'listo.wipe';
const SHAPES = { session: 1, stores: 1, lists: 1, catalogue: 1, queue: 1 } as const;

type Name = keyof typeof SHAPES;
type Stamped = { shape: number; value: unknown };
type Entry = { owner: string; key: string; record: Stamped };
type Batch = { entries: Entry[]; done: Promise<void>; resolve: () => void };

const stamp = (name: Name, value: unknown): Stamped => ({ shape: SHAPES[name], value });

const isGone = (error: unknown): boolean => GONE.has((error as DOMException | null)?.name);

const claimedBy = (record: unknown): string | undefined =>
  (record as { value?: Partial<KeptSession> } | undefined)?.value?.member?.id;

@Injectable({ providedIn: 'root' })
export class IndexedDbStorage implements DeviceStorage {
  #logger = inject(Logger);
  #window = inject(DOCUMENT).defaultView!;

  #opening: Promise<IDBDatabase> | undefined;
  #database: IDBDatabase | undefined;
  #batch: Batch | undefined;
  #broken = false;
  #member: string | undefined;
  #purged: Promise<void> = Promise.resolve();

  constructor() {
    if (this.#wipePending()) {
      void this.wipe();
    }
  }

  async session(): Promise<KeptSession | undefined> {
    const found = (await this.#get('session', 'session')) as KeptSession | undefined;
    this.#member = found?.member.id;
    return found;
  }

  async claim(session: KeptSession): Promise<void> {
    let others = this.#member !== session.member.id;
    this.#member = session.member.id;
    const claimed = await this.#run('readwrite', (store) => {
      const kept = store.get('session');
      kept.onsuccess = () => {
        others = claimedBy(kept.result) !== session.member.id;
        if (others) {
          store.clear();
        }
        store.put(stamp('session', session), 'session');
      };
    });
    if (!claimed && others) {
      await this.wipe();
    }
  }

  async read<Key extends keyof Kept>(owner: string, name: Key): Promise<Kept[Key] | undefined> {
    return (await this.#get(`${owner}/${name}`, name)) as Kept[Key] | undefined;
  }

  write<Key extends keyof Kept>(owner: string, name: Key, value: Kept[Key]): Promise<void> {
    if (this.#broken) {
      return Promise.resolve();
    }
    if (!this.#batch) {
      let resolve!: () => void;
      const done = new Promise<void>((settle) => (resolve = settle));
      this.#batch = { entries: [], done, resolve };
      queueMicrotask(() => this.#flush());
    }
    this.#batch.entries.push({ owner, key: `${owner}/${name}`, record: stamp(name, value) });
    return this.#batch.done;
  }

  wipe(): Promise<void> {
    this.#batch?.resolve();
    this.#batch = undefined;
    this.#mark(true);
    this.#purged = this.#purge();
    return this.#purged;
  }

  async #purge(): Promise<void> {
    if ((await this.#transact('readwrite', (store) => store.clear())) || (await this.#delete())) {
      this.#mark(false);
    }
  }

  #wipePending(): boolean {
    return !!this.#window.localStorage.getItem(WIPE_KEY);
  }

  #mark(pending: boolean): void {
    try {
      if (pending) {
        this.#window.localStorage.setItem(WIPE_KEY, '1');
      } else {
        this.#window.localStorage.removeItem(WIPE_KEY);
      }
    } catch (error) {
      this.#logger.warn('DeviceStorage', 'The wipe could not be noted', error);
    }
  }

  async #get(key: string, name: Name): Promise<unknown> {
    await this.#purged;
    if (this.#wipePending()) {
      return undefined;
    }
    let found: Partial<Stamped> | undefined;
    const read = await this.#run('readonly', (store) => {
      const request = store.get(key);
      request.onsuccess = () => (found = request.result as Stamped | undefined);
    });
    return read && found?.shape === SHAPES[name] ? found.value : undefined;
  }

  #flush(): void {
    const batch = this.#batch;
    if (!batch) {
      return;
    }
    this.#batch = undefined;
    void this.#transact('readwrite', (store) => {
      const kept = store.get('session');
      kept.onsuccess = () => {
        const member = claimedBy(kept.result);
        batch.entries.filter(({ owner }) => owner === member).forEach(({ key, record }) => store.put(record, key));
      };
    }).then(batch.resolve);
  }

  #run(mode: IDBTransactionMode, act: (store: IDBObjectStore) => void): Promise<boolean> {
    this.#flush();
    return this.#transact(mode, act);
  }

  #transact(mode: IDBTransactionMode, act: (store: IDBObjectStore) => void): Promise<boolean> {
    if (this.#broken || !this.#window.indexedDB) {
      return Promise.resolve(false);
    }
    const done = this.#attempt(mode, act);

    return new Promise((resolve) => {
      let patience: ReturnType<typeof setTimeout>;
      const fail = (error: unknown): void => {
        clearTimeout(patience);
        this.#break(error);
        resolve(false);
      };
      const giveUp = (): void => fail(new Error('Device storage does not answer'));
      patience = setTimeout(() => (patience = setTimeout(giveUp, HALF_PATIENCE_MS)), HALF_PATIENCE_MS);
      done.then(() => {
        clearTimeout(patience);
        resolve(true);
      }, fail);
    });
  }

  async #attempt(mode: IDBTransactionMode, act: (store: IDBObjectStore) => void): Promise<void> {
    for (let tries = 1; ; tries += 1) {
      let database: IDBDatabase | undefined;
      try {
        database = await this.#open();
        return await this.#commit(database, mode, act);
      } catch (error) {
        if (tries === TRIES || !isGone(error)) {
          throw error;
        }
        if (database) {
          this.#drop(database);
        }
      }
    }
  }

  #commit(database: IDBDatabase, mode: IDBTransactionMode, act: (store: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      act(transaction.objectStore(STORE));
    });
  }

  #open(): Promise<IDBDatabase> {
    if (!this.#opening) {
      this.#opening = new Promise((resolve, reject) => {
        const request = this.#window.indexedDB.open(DATABASE, VERSION);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Device storage is blocked'));
        request.onsuccess = () => {
          const database = request.result;
          database.onversionchange = database.onclose = () => this.#drop(database);
          this.#database = database;
          resolve(database);
        };
      });
      this.#opening.catch(() => (this.#opening = undefined));
    }
    return this.#opening;
  }

  #drop(database: IDBDatabase): void {
    database.close();
    if (this.#database === database) {
      this.#database = undefined;
      this.#opening = undefined;
    }
  }

  #break(error: unknown): void {
    if (!this.#broken) {
      this.#broken = true;
      this.#logger.warn('DeviceStorage', 'Device storage is off', error);
    }
  }

  async #delete(): Promise<boolean> {
    const factory = this.#window.indexedDB;
    if (!factory) {
      return true;
    }
    if (this.#database) {
      this.#drop(this.#database);
    }
    let patience: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<boolean>((resolve) => {
        const request = factory.deleteDatabase(DATABASE);
        request.onsuccess = () => resolve(true);
        request.onerror = request.onblocked = () => resolve(false);
        patience = setTimeout(() => resolve(false), 2 * HALF_PATIENCE_MS);
      });
    } catch {
      return false;
    } finally {
      clearTimeout(patience);
    }
  }
}
