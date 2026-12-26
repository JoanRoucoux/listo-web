import { Component, input, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-menu-reuse',
  imports: [TranslocoPipe, UiAlert, UiButton, UiChip],
  template: `
    @if (prominent()) {
      <button
        data-reuse
        icon="history"
        type="button"
        ui-button
        variant="secondary"
        [attr.aria-busy]="busy() || null"
        [block]="true"
        [disabled]="offline() || busy()"
        (click)="asked.emit()"
      >
        {{ 'menu.reuse' | transloco }}
      </button>
    } @else {
      <button
        class="min-h-11"
        data-reuse
        icon="history"
        type="button"
        ui-chip
        [attr.aria-busy]="busy() || null"
        [disabled]="offline() || busy()"
        (click)="asked.emit()"
      >
        {{ 'menu.reuse' | transloco }}
      </button>
    }
    @if (failure(); as reason) {
      <ui-alert class="mt-3">{{ 'menu.failure.' + reason | transloco }}</ui-alert>
    }
  `,
  host: { class: 'block' },
})
export class MenuReuse {
  readonly busy = input.required<boolean>();
  readonly offline = input.required<boolean>();
  readonly failure = input<string>();
  readonly prominent = input(false);

  readonly asked = output<void>();
}
