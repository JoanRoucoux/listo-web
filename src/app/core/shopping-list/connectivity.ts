import { computed, signal } from '@angular/core';

const TROUBLE_SHOWN_MS = 2_000;

export class Connectivity {
  readonly #unanswered = signal(false);
  readonly #disconnected = signal(false);
  readonly #lasting = signal(false);

  #trouble: ReturnType<typeof setTimeout> | undefined;

  readonly offline = computed(() => this.#disconnected() || this.#unanswered());
  readonly shownOffline = computed(() => this.#disconnected() || this.#lasting());

  constructor(connected: boolean) {
    this.#disconnected.set(!connected);
  }

  disconnect(): void {
    this.#disconnected.set(true);
  }

  reconnect(): void {
    this.#disconnected.set(false);
  }

  answered(): void {
    this.reconnect();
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

  stop(): void {
    clearTimeout(this.#trouble);
  }
}
