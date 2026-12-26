import { Component, input, output } from '@angular/core';

import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiSheet } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

export type Evening = { day: string; title: string };

@Component({
  selector: 'app-menu-evening-dialog',
  imports: [TranslocoPipe, UiChip, UiSheet],
  template: `
    <ui-sheet [title]="name()" (closed)="closed.emit()">
      <h3 class="type-section mt-5 mb-3" id="menu-evening">{{ 'menu.dating.question' | transloco }}</h3>
      @if (evenings().length) {
        <div aria-labelledby="menu-evening" class="flex flex-wrap gap-2 pb-6" role="group">
          @for (evening of evenings(); track evening.day) {
            <button class="min-h-11" type="button" ui-chip (click)="picked.emit(evening.day)">
              {{ evening.title }}
            </button>
          }
        </div>
      } @else {
        <p class="type-body mt-0 pb-6" role="status">{{ 'menu.redo.full' | transloco }}</p>
      }
    </ui-sheet>
  `,
  host: { class: 'contents' },
})
export class MenuEveningDialog {
  readonly name = input.required<string>();
  readonly evenings = input.required<readonly Evening[]>();

  readonly picked = output<string>();
  readonly closed = output<void>();
}
