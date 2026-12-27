import { Component, computed, inject, input } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

import { Fold } from '@shared/fold/fold';
import { SwipeLesson } from '@shared/swipe-lesson/swipe-lesson';

import type { DayView } from '../menu-days';

@Component({
  selector: 'app-menu-hint',
  imports: [Fold, TranslocoPipe],
  template: `
    <div appFold="[data-hint]" [appFoldWaits]="true">
      @if (shown()) {
        <p class="type-small m-0 pt-4 text-(--muted)" data-hint>{{ 'menu.slide' | transloco }}</p>
      }
    </div>
  `,
  host: { class: 'block' },
})
export class MenuHint {
  #learnt = inject(SwipeLesson).learnt;

  readonly days = input.required<readonly DayView[]>();
  readonly still = input.required<boolean>();

  protected readonly shown = computed(
    () => !this.#learnt() && !this.still() && this.days().some(({ slots }) => slots.some(({ meal }) => !!meal)),
  );
}
