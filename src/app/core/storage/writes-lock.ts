import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

const NAME = 'listo-writes';
const PATIENCE_MS = 3_000;

@Injectable({ providedIn: 'root' })
export class WritesLock {
  readonly #holding = signal(false);

  readonly holding = this.#holding.asReadonly();
  readonly held: Promise<boolean>;

  constructor() {
    const { locks } = inject(DOCUMENT).defaultView!.navigator as Partial<Navigator>;
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    inject(DestroyRef).onDestroy(() => release());

    this.held = new Promise((resolve) => {
      let answered = false;
      const answer = (holding: boolean): void => {
        clearTimeout(patience);
        answered = true;
        this.#holding.set(holding);
        resolve(holding);
      };
      const patience = setTimeout(() => answer(false), PATIENCE_MS);
      if (!locks) {
        answer(true);
        return;
      }
      locks
        .request(NAME, { ifAvailable: true }, (lock) => {
          if (answered) {
            return undefined;
          }
          answer(!!lock);
          return lock ? released : undefined;
        })
        .catch(() => answer(!answered));
    });
  }
}
