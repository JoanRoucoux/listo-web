import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { fromEvent, merge, switchMap, takeUntil, timer } from 'rxjs';

const rowOf = (target: EventTarget | null): string | undefined =>
  (target as Element).closest<HTMLElement>('[data-row]')?.dataset['row'];

const PRESS_MS = 700;

@Directive({ selector: '[appSameRowClick]' })
export class SameRowClick {
  #pressed: { row: string | undefined } | undefined;

  constructor() {
    const document = inject(DOCUMENT);
    const down$ = fromEvent(document, 'pointerdown', { capture: true });
    const expired$ = fromEvent(document, 'pointerup', { capture: true }).pipe(
      switchMap(() => timer(PRESS_MS).pipe(takeUntil(down$))),
    );

    down$.pipe(takeUntilDestroyed()).subscribe(({ target }) => (this.#pressed = { row: rowOf(target) }));
    merge(expired$, fromEvent(document, 'pointercancel', { capture: true }))
      .pipe(takeUntilDestroyed())
      .subscribe(() => (this.#pressed = undefined));

    fromEvent<MouseEvent>(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, 'click', { capture: true })
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        const pressed = this.#pressed;
        this.#pressed = undefined;
        if (event.detail > 0 && pressed && pressed.row !== rowOf(event.target)) {
          event.stopPropagation();
          event.preventDefault();
        }
      });
  }
}
