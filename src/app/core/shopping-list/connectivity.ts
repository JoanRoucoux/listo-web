import { computed, signal } from '@angular/core';

const TROUBLE_SHOWN_MS = 2_000;

export class Connectivity {
  readonly #unanswered = signal(false);
  readonly #disconnected = signal(false);
  readonly #lasting = signal(false);

  readonly #listening = new AbortController();

  #trouble: ReturnType<typeof setTimeout> | undefined;
  #doubted = false;

  readonly offline = computed(() => this.#disconnected() || this.#unanswered());
  readonly shownOffline = computed(() => this.#disconnected() || this.#lasting());

  constructor(window: Window, reconnected: () => void) {
    const { signal: until } = this.#listening;
    this.#disconnected.set(!window.navigator.onLine);
    window.addEventListener(
      'online',
      () => {
        this.#disconnected.set(false);
        reconnected();
      },
      { signal: until },
    );
    window.addEventListener('offline', () => this.#disconnected.set(true), { signal: until });
  }

  doubt(doubted: boolean): void {
    if (doubted || this.#doubted) {
      this.setUnanswered(doubted);
    }
    this.#doubted = doubted;
  }

  answered(): void {
    this.#disconnected.set(false);
    this.setUnanswered(false);
  }

  setUnanswered(unanswered: boolean): void {
    this.#unanswered.set(unanswered);
    if (unanswered) {
      this.#trouble ??= setTimeout(() => this.#lasting.set(true), TROUBLE_SHOWN_MS);
    } else {
      clearTimeout(this.#trouble);
      this.#trouble = undefined;
      this.#lasting.set(false);
    }
  }

  clear(): void {
    this.#doubted = false;
    this.setUnanswered(false);
  }

  destroy(): void {
    this.#listening.abort();
    clearTimeout(this.#trouble);
  }
}
