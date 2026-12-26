import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, type Signal, inject, linkedSignal, signal } from '@angular/core';

const QUIET = 2000;

@Injectable({ providedIn: 'root' })
export class Stillness {
  readonly #pressed = signal(false);
  readonly pressed = this.#pressed.asReadonly();
  readonly #touched = signal(false);
  readonly touched = this.#touched.asReadonly();
  #quiet: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const document = inject(DOCUMENT);
    const press = (): void => {
      clearTimeout(this.#quiet);
      this.#pressed.set(true);
      this.#touched.set(true);
    };
    const release = (): void => {
      clearTimeout(this.#quiet);
      this.#pressed.set(false);
      this.#quiet = setTimeout(() => this.#touched.set(false), QUIET);
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.#quiet);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
    });
  }

  held<T>(source: Signal<T>): Signal<T> {
    return linkedSignal<{ value: T; touched: boolean }, T>({
      source: () => ({ value: source(), touched: this.#touched() }),
      computation: ({ value, touched }, previous) => (touched && previous ? previous.value : value),
    }).asReadonly();
  }
}
