import { Component, DOCUMENT, inject, linkedSignal } from '@angular/core';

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
  #document = inject(DOCUMENT);

  protected readonly streak = linkedSignal<number | undefined, number | undefined>({
    source: () => this.#store.notebook()?.streak,
    computation: (streak, before) => (before && before.value === undefined && this.#scrolled() ? undefined : streak),
  });

  constructor() {
    this.#store.load();
  }

  #scrolled(): boolean {
    return !!this.#document.getElementById('main-content')?.scrollTop;
  }
}
