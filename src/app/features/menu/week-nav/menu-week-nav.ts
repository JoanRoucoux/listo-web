import { Component, input, output } from '@angular/core';

import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-menu-week-nav',
  imports: [TranslocoPipe, UiChip, UiIconButton],
  templateUrl: './menu-week-nav.html',
  host: { class: 'block' },
})
export class MenuWeekNav {
  readonly name = input.required<string>();
  readonly span = input.required<string>();
  readonly previous = input.required<string>();
  readonly next = input.required<string>();
  readonly away = input.required<boolean>();

  readonly moved = output<number>();
  readonly returned = output<void>();
}
