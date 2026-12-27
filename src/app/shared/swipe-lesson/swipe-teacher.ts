import { DestroyRef, Directive, afterNextRender, inject, input } from '@angular/core';

import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';

import { SwipeLesson } from './swipe-lesson';

const SETTLED_MS = 700;

@Directive({ selector: 'ui-swipe-row[appSwipeTeacher]' })
export class SwipeTeacher {
  #lesson = inject(SwipeLesson);
  #row = inject(UiSwipeRow);

  readonly teaches = input.required<boolean>({ alias: 'appSwipeTeacher' });

  constructor() {
    let waiting: ReturnType<typeof setTimeout> | undefined;
    afterNextRender(() => {
      if (this.teaches()) {
        waiting = setTimeout(() => this.#teach(), SETTLED_MS);
      }
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(waiting));
    this.#row.open.subscribe(() => this.#lesson.learn());
  }

  #teach(): void {
    if (this.teaches() && this.#lesson.take()) {
      this.#row.peek();
    }
  }
}
