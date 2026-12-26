import { Component } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-hint',
  imports: [TranslocoPipe],
  template: `{{ 'list.consigne' | transloco }}`,
  host: { class: 'type-small block text-(--muted)' },
})
export class ListHint {}
