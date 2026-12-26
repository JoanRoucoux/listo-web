import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe } from '@jsverse/transloco';

import { NotebookStore } from '@core/notebook/notebook-store';

import { NOTEBOOK_PATHS } from '@features/notebook/contract/notebook-paths';

@Component({
  selector: 'app-menu-streak',
  imports: [RouterLink, TranslocoPipe, UiButton, UiStickerBadge],
  templateUrl: './menu-streak.html',
  host: { class: 'block' },
})
export class MenuStreak {
  #store = inject(NotebookStore);

  readonly ready = input(true);

  protected readonly notebookPath = NOTEBOOK_PATHS.home;
  protected readonly streak = computed(() => (this.ready() ? this.#store.notebook()?.streak : undefined));

  constructor() {
    this.#store.load();
  }
}
