import { Component, output } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-unreachable',
  imports: [TranslocoPipe, UiAlert, UiButton],
  template: `
    <ui-alert>{{ 'list.unreachable' | transloco }}</ui-alert>
    <div class="mt-3 flex justify-center">
      <button size="m" type="button" ui-button variant="secondary" (click)="retried.emit()">
        {{ 'list.retry' | transloco }}
      </button>
    </div>
  `,
  host: { class: 'mt-4 block' },
})
export class ListUnreachable {
  readonly retried = output<void>();
}
