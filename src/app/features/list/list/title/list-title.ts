import { Component, computed, input } from '@angular/core';

import { UiCounter } from '@joanroucoux/listo-ui/counter';
import { TranslocoPipe } from '@jsverse/transloco';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListCourseSince } from '../course/list-course-since';

export type ListCount = { total: number; left: number };

@Component({
  selector: 'app-list-title',
  imports: [HeadingFocus, ListCourseSince, TranslocoPipe, UiCounter],
  templateUrl: './list-title.html',
  host: {
    class: 'flex items-center',
    '[class]': "empty() ? 'flex-col text-center' : 'justify-between gap-3'",
  },
})
export class ListTitle {
  readonly count = input<ListCount>();
  readonly startedAt = input<string>();
  readonly shopper = input<string>();

  protected readonly empty = computed(() => this.count()?.total === 0);
  protected readonly handle = 'M52 62 68 20a8 8 0 0 1 7.5-5h17a8 8 0 0 1 7.5 5l16 42';
  protected readonly basket =
    'M20 62h128a6 6 0 0 1 6 7l-9 46a12 12 0 0 1-12 10H35a12 12 0 0 1-12-10l-9-46a6 6 0 0 1 6-7Z';
}
