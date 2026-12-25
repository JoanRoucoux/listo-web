import { Component, computed, inject, input } from '@angular/core';

import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe } from '@jsverse/transloco';

import { NotebookStore } from '@core/notebook/notebook-store';

@Component({
  selector: 'app-menu-streak',
  imports: [TranslocoPipe, UiStickerBadge],
  templateUrl: './menu-streak.html',
  host: { class: 'block' },
})
export class MenuStreak {
  #store = inject(NotebookStore);

  readonly ready = input(true);

  protected readonly streak = computed(() => (this.ready() ? this.#store.notebook()?.streak : undefined));

  constructor() {
    this.#store.load();
  }
}
