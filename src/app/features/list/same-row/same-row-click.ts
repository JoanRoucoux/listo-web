import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { fromEvent, merge, switchMap, takeUntil, timer } from 'rxjs';

const rowOf = (target: EventTarget | null): string | undefined =>
  (target as Element).closest<HTMLElement>('[data-row]')?.dataset['row'];

const PRESS_MS = 700;
const DOUBLE_TAP_MS = 500;
const SAME_SPOT_PX = 24;
const ROUND = '[data-row] button[aria-pressed]';

type Tap = { row: string | undefined; x: number; y: number; at: number };

const tapOf = ({ target, clientX, clientY }: MouseEvent): Tap => ({
  row: rowOf(target),
  x: clientX,
  y: clientY,
  at: Date.now(),
});

const repeats = (tap: Tap, last: Tap | undefined): boolean =>
  !!last &&
  tap.at - last.at < DOUBLE_TAP_MS &&
  (tap.row === last.row || Math.hypot(tap.x - last.x, tap.y - last.y) < SAME_SPOT_PX);

@Directive({ selector: '[appSameRowClick]' })
export class SameRowClick {
  #pressed: { row: string | undefined } | undefined;
  #tapped: Tap | undefined;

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
        if (event.detail > 0 && ((pressed && pressed.row !== rowOf(event.target)) || this.#again(event))) {
          event.stopPropagation();
          event.preventDefault();
        }
      });
  }

  #again(event: MouseEvent): boolean {
    if (!(event.target as Element).closest(ROUND)) {
      return false;
    }
    const tap = tapOf(event);
    if (repeats(tap, this.#tapped)) {
      return true;
    }
    this.#tapped = tap;
    return false;
  }
}
