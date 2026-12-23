import { Component, computed, inject } from '@angular/core';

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

  protected readonly streak = computed(() => this.#store.notebook()?.streak);

  constructor() {
    this.#store.load();
  }
}
