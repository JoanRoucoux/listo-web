import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import { localDay, untilNextDay } from './week';

@Injectable({ providedIn: 'root' })
export class Today {
  readonly #day = signal(localDay(new Date()));
  readonly day = this.#day.asReadonly();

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
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#look(), untilNextDay(now));
  }
}
