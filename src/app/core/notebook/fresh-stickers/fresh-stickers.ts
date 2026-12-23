import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe } from '@jsverse/transloco';

import { NOTEBOOK_PATHS } from '@features/notebook/contract/notebook-paths';

import { NotebookStore } from '../notebook-store';
import { STICKER_LOOKS, freshAt } from '../stickers';

@Component({
  selector: 'app-fresh-stickers',
  imports: [RouterLink, TranslocoPipe, UiCard, UiStickerBadge],
  templateUrl: './fresh-stickers.html',
  host: { class: 'flex w-full flex-col gap-4', 'aria-live': 'polite' },
})
export class FreshStickers {
  #store = inject(NotebookStore);

  readonly at = input.required<string | undefined>();

  protected readonly notebookPath = NOTEBOOK_PATHS.home;
  protected readonly stickers = computed(() =>
    freshAt(this.#store.notebook()?.stickers ?? [], this.at()).map(({ code }) => ({
      code,
      ...STICKER_LOOKS[code],
    })),
  );

  constructor() {
    effect(() => {
      if (this.at()) {
        untracked(() => this.#store.load());
      }
    });
  }
}
