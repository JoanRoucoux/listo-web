import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom } from 'rxjs';

import type { ListEventType, Notebook } from '@core/api-client/listoAPI.schemas';
import { NotebookService } from '@core/api-client/notebook/notebook.service';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

const REQUEST = { timeout: 10_000 };
const CHANGES: readonly ListEventType[] = ['list-finished', 'menu-changed', 'recipes-changed', 'store-changed'];

@Injectable({ providedIn: 'root' })
export class NotebookStore {
  #notebookService = inject(NotebookService);
  #sessionStore = inject(SessionStore);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #window = inject(DOCUMENT).defaultView!;

  readonly #notebook = signal<Notebook | undefined>(undefined);
  readonly #failed = signal(false);

  #wanted = false;
  #running = false;
  #again = false;
  #generation = 0;
  #member: string | undefined;

  readonly notebook = this.#notebook.asReadonly();
  readonly settled = computed(() => !!this.#notebook() || this.#failed());
  readonly failed = computed(() => !this.#notebook() && this.#failed());
  readonly offline = computed(() => this.failed() && !this.#window.navigator.onLine);

  constructor() {
    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      const doubted = this.#owner.doubted();
      untracked(() => this.#follow(ready, member, doubted));
    });

    inject(ListEvents)
      .signals.pipe(
        filter((heard) => heard.kind === 'opened' || (heard.kind === 'message' && CHANGES.includes(heard.event.type))),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.#wanted) {
          void this.#read();
        }
      });
  }

  load(): void {
    this.#wanted = true;
    this.#failed.set(false);
    void this.#read();
  }

  #follow(ready: boolean, member: string | undefined, doubted: boolean): void {
    if (!ready) {
      this.#wanted = false;
      this.#clear();
      return;
    }
    if (this.#member && this.#member !== member) {
      this.#clear();
    }
    if (!this.#member && member) {
      this.#member = member;
      void this.#restore(member);
    }
    if (this.#wanted && !doubted) {
      void this.#read();
    }
  }

  async #restore(member: string): Promise<void> {
    const generation = this.#generation;
    const kept = await this.#storage.read(member, 'notebook');
    if (generation === this.#generation && kept) {
      this.#notebook.update((notebook) => notebook ?? kept);
    }
  }

  async #read(): Promise<void> {
    if (this.#owner.doubted()) {
      this.#failed.set(true);
      return;
    }
    if (this.#running) {
      this.#again = true;
      return;
    }
    const generation = this.#generation;
    this.#running = true;
    try {
      const notebook = await firstValueFrom(this.#notebookService.getNotebook(REQUEST));
      if (generation === this.#generation) {
        this.#keep(notebook);
      }
    } catch {
      if (generation === this.#generation) {
        this.#failed.set(true);
      }
    }
    if (generation === this.#generation) {
      this.#running = false;
      if (this.#again) {
        this.#again = false;
        void this.#read();
      }
    }
  }

  #keep(notebook: Notebook): void {
    this.#notebook.set(notebook);
    this.#failed.set(false);
    const owner = this.#owner.id();
    if (owner) {
      void this.#storage.write(owner, 'notebook', notebook);
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#member = undefined;
    this.#running = false;
    this.#again = false;
    this.#notebook.set(undefined);
    this.#failed.set(false);
  }
}
