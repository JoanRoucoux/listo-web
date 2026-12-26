import { Component, computed, input, output } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-menu-row',
  imports: [TranslocoPipe, UiCard, UiListRow],
  template: `<div class="mx-1" padding="none" ui-card>
    <button
      aria-haspopup="dialog"
      class="wrap-anywhere"
      icon="calendar"
      type="button"
      ui-list-row
      [description]="description()"
      [label]="(names().length === 1 ? 'list.menu.one' : 'list.menu.many') | transloco: { count: names().length }"
      [separator]="false"
      (click)="opened.emit()"
    >
      <ng-container />
    </button>
  </div>`,
  host: { class: 'block' },
})
export class ListMenuRow {
  readonly names = input.required<readonly string[]>();

  readonly opened = output<void>();

  protected readonly description = computed(() => this.names().join(', '));
}
