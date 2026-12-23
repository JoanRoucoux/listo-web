import { Component, input, output } from '@angular/core';

import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-menu-week-nav',
  imports: [TranslocoPipe, UiIconButton],
  templateUrl: './menu-week-nav.html',
  host: { class: 'mt-5 flex items-center justify-between gap-2' },
})
export class MenuWeekNav {
  readonly heading = input.required<string>();
  readonly previous = input.required<string>();
  readonly next = input.required<string>();

  readonly moved = output<number>();
}
