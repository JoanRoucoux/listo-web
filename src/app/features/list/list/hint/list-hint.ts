import { Component } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-hint',
  imports: [TranslocoPipe],
  template: `
    <span class="pointer-fine:hidden">{{ 'list.consigne.touch' | transloco }}</span>
    <span class="hidden pointer-fine:inline">{{ 'list.consigne.pointer' | transloco }}</span>
  `,
  host: { class: 'type-small block text-(--muted)' },
})
export class ListHint {}
