import { Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { fromEvent, merge } from 'rxjs';

@Injectable()
export class KeyboardInset {
  readonly #height = signal(0);
  readonly height = this.#height.asReadonly();

  constructor() {
    const viewport = globalThis.visualViewport;

    if (!viewport) {
      return;
    }

    const measure = (): void =>
      this.#height.set(Math.max(0, globalThis.innerHeight - viewport.height - viewport.offsetTop));

    merge(fromEvent(viewport, 'resize'), fromEvent(viewport, 'scroll')).pipe(takeUntilDestroyed()).subscribe(measure);
    measure();
  }
}
