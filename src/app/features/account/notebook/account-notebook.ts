import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import { NotebookStore } from '@core/notebook/notebook-store';
import { knownStickers } from '@core/notebook/stickers';

import { NOTEBOOK_PATHS } from '@features/notebook/contract/notebook-paths';

@Component({
  selector: 'app-account-notebook',
  imports: [RouterLink, TranslocoPipe, UiAisleBand, UiListRow],
  templateUrl: './account-notebook.html',
  host: { class: 'block' },
})
export class AccountNotebook {
  #store = inject(NotebookStore);

  protected readonly notebookPath = NOTEBOOK_PATHS.home;
  protected readonly row = computed(() => {
    const notebook = this.#store.notebook();
    if (!notebook) {
      return { label: 'account.notebook.open', hint: undefined, count: 0, streak: 0 };
    }
    const count = knownStickers(notebook.stickers).filter(({ earnedAt }) => earnedAt).length;
    const { streak } = notebook;
    return {
      label: `account.notebook.${count === 1 ? 'oneSticker' : 'stickers'}`,
      hint: `account.notebook.${streak === 0 ? 'noStreak' : streak === 1 ? 'oneWeek' : 'weeks'}`,
      count,
      streak,
    };
  });

  constructor() {
    this.#store.load();
  }
}
