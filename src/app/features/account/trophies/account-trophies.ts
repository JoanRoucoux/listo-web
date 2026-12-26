import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { NotebookStore } from '@core/notebook/notebook-store';
import { STICKER_LOOKS, knownStickers } from '@core/notebook/stickers';

import { NOTEBOOK_PATHS } from '@features/notebook/contract/notebook-paths';

const SHOWN = 3;

@Component({
  selector: 'app-account-trophies',
  imports: [RouterLink, TranslocoPipe, UiCard, UiListRow, UiStickerBadge],
  templateUrl: './account-trophies.html',
  host: { class: 'block' },
})
export class AccountTrophies {
  #store = inject(NotebookStore);
  #translocoService = inject(TranslocoService);

  protected readonly notebookPath = NOTEBOOK_PATHS.home;

  readonly #stickers = computed(() => knownStickers(this.#store.notebook()?.stickers ?? []));
  readonly #earned = computed(() =>
    this.#stickers()
      .filter(({ earnedAt }) => !!earnedAt)
      .sort((one, other) => Date.parse(other.earnedAt!) - Date.parse(one.earnedAt!)),
  );
  protected readonly badges = computed(() =>
    this.#earned()
      .slice(0, SHOWN)
      .map(({ code }) => ({
        code,
        ...STICKER_LOOKS[code],
        name: this.#translocoService.translate(`notebook.stickers.${code}.name`),
      })),
  );
  protected readonly label = computed(() => {
    if (!this.#store.notebook()) {
      return this.#translocoService.translate('account.trophies.see');
    }
    const earned = this.#earned().length;
    return this.#translocoService.translate(`account.trophies.${earned < 2 ? 'countOne' : 'count'}`, {
      earned,
      total: this.#stickers().length,
    });
  });
  protected readonly streak = computed(() => {
    const weeks = this.#store.notebook()?.streak;
    return weeks
      ? this.#translocoService.translate(`account.trophies.${weeks > 1 ? 'streakMany' : 'streakOne'}`, { count: weeks })
      : undefined;
  });

  constructor() {
    this.#store.load();
  }
}
