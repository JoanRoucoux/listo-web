import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import { isAfternoon, localDay, untilNextTurn } from './week';

@Injectable({ providedIn: 'root' })
export class Today {
  readonly #day = signal(localDay(new Date()));
  readonly day = this.#day.asReadonly();

  readonly #afternoon = signal(isAfternoon(new Date()));
  readonly afternoon = this.#afternoon.asReadonly();

  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const document = inject(DOCUMENT);
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.#look());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.#timer));
    this.#look();
  }

  #look(): void {
    const now = new Date();
    this.#day.set(localDay(now));
    this.#afternoon.set(isAfternoon(now));
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#look(), untilNextTurn(now));
  }
}
