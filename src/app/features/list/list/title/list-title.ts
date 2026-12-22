import { Component, input } from '@angular/core';

import { UiCounter } from '@joanroucoux/listo-ui/counter';
import { TranslocoPipe } from '@jsverse/transloco';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

export type ListCount = { total: number; left: number; first: boolean };

@Component({
  selector: 'app-list-title',
  imports: [HeadingFocus, TranslocoPipe, UiCounter],
  templateUrl: './list-title.html',
  host: { class: 'flex items-center justify-between gap-3' },
})
export class ListTitle {
  readonly count = input<ListCount>();
}
