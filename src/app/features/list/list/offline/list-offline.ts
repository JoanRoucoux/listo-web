import { Component, computed, input } from '@angular/core';

import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-offline',
  imports: [TranslocoPipe, UiTag],
  template: `@if (offline()) {
    <ui-tag class="mt-4 h-auto! max-w-full py-1 whitespace-normal!" icon="cloud-off" size="m" tone="ink">{{
      'list.offline.' + form() | transloco: { count: pending() }
    }}</ui-tag>
  }`,
  host: { class: 'block', role: 'status' },
})
export class ListOffline {
  readonly offline = input.required<boolean>();
  readonly pending = input.required<number>();

  protected readonly form = computed(() => ['none', 'one'][this.pending()] ?? 'many');
}
