import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { fromEvent } from 'rxjs';

const rowOf = (target: EventTarget | null): string | undefined =>
  (target as Element).closest<HTMLElement>('[data-row]')?.dataset['row'];

@Directive({ selector: '[appSameRowClick]' })
export class SameRowClick {
  #pressed: { row: string | undefined } | undefined;

  constructor() {
    fromEvent(inject(DOCUMENT), 'pointerdown', { capture: true })
      .pipe(takeUntilDestroyed())
      .subscribe(({ target }) => (this.#pressed = { row: rowOf(target) }));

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
