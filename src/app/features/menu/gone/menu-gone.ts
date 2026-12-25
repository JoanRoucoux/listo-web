import { Component, computed, input, model } from '@angular/core';

import { UiChip } from '@joanroucoux/listo-ui/chip';
import { TranslocoPipe } from '@jsverse/transloco';

import type { DayView } from '../menu-days';

@Component({
  selector: 'app-menu-gone',
  imports: [TranslocoPipe, UiChip],
  template: `
    @if (label()) {
      <button
        class="mt-5"
        type="button"
        ui-chip
        [attr.aria-expanded]="open()"
        [chevron]="true"
        (click)="open.set(!open())"
      >
        {{ label()
        }}{{ waiting() ? ((waiting() > 1 ? 'menu.goneMany' : 'menu.goneOne') | transloco: { count: waiting() }) : '' }}
      </button>
    }
  `,
  host: { class: 'block' },
})
export class MenuGone {
  readonly days = input.required<readonly DayView[]>();
  readonly open = model.required<boolean>();

  protected readonly waiting = computed(
    () =>
      this.days()
        .flatMap(({ slots }) => slots)
        .filter(({ missed }) => missed).length,
  );
  protected readonly label = computed(() => {
    const names = this.days().map(({ title }) => title.split(' ')[0]!);
    const last = names.at(-1)?.toLowerCase();
    return names.length < 2 ? names[0] : `${names[0]} ${names.length === 2 ? 'et' : 'à'} ${last}`;
  });
}
