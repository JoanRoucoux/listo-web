import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export const AISLES_LATER_KEY = 'listo.aisles-later';

@Injectable({ providedIn: 'root' })
export class AislesLater {
  #window = inject(DOCUMENT).defaultView!;

  readonly #store = signal(this.#attempt(() => this.#window.localStorage.getItem(AISLES_LATER_KEY)) ?? null);

  readonly store = this.#store.asReadonly();

  skip(storeId: string): void {
    this.#store.set(storeId);
    this.#attempt(() => this.#window.localStorage.setItem(AISLES_LATER_KEY, storeId));
  }

  forget(): void {
    this.#store.set(null);
    this.#attempt(() => this.#window.localStorage.removeItem(AISLES_LATER_KEY));
  }

  #attempt<T>(access: () => T): T | undefined {
    try {
      return access();
    } catch {
      return undefined;
    }
  }
}
