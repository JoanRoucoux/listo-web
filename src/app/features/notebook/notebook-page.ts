import { Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { StickerCode } from '@core/api-client/listoAPI.schemas';
import { Today } from '@core/menu/today';
import { NotebookStore } from '@core/notebook/notebook-store';
import { STICKER_LOOKS, earnedShortDay, knownStickers } from '@core/notebook/stickers';
import { followSession } from '@core/session/follow-session';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';
import { HISTORY_PATHS } from '@features/history/contract/history-paths';
import { LIST_PATHS } from '@features/list/contract/list-paths';
import { MENU_PATHS } from '@features/menu/contract/menu-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { NotebookSheet } from './sheet/notebook-sheet';

const originOf = (url: string): 'list' | 'account' | 'menu' | 'recap' | 'other' => {
  const path = url.split('?')[0]!;
  if (path === LIST_PATHS.home) {
    return 'list';
  }
  if (path === ACCOUNT_PATHS.home) {
    return 'account';
  }
  if (path === MENU_PATHS.home) {
    return 'menu';
  }
  return path.startsWith(`${HISTORY_PATHS.home}/`) ? 'recap' : 'other';
};

@Component({
  selector: 'app-notebook-page',
  imports: [HeadingFocus, NotebookSheet, TranslocoPipe, UiAlert, UiButton, UiIconButton, UiStickerBadge],
  templateUrl: './notebook-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-14' },
})
export class NotebookPage {
  #store = inject(NotebookStore);
  #translocoService = inject(TranslocoService);
  #today = inject(Today).day;

  #location = inject(Location);
  #router = inject(Router);
  readonly #from = this.#router.currentNavigation()?.previousNavigation?.finalUrl?.toString();

  protected readonly backPath = this.#from ?? LIST_PATHS.home;
  protected readonly backKey = `notebook.back.${originOf(this.backPath)}`;
  protected readonly failed = this.#store.failed;
  protected readonly offline = this.#store.offline;
  protected readonly streak = computed(() => this.#store.notebook()?.streak);
  protected readonly chosen = signal<StickerCode | undefined>(undefined);

  protected readonly stickers = computed(() => {
    const notebook = this.#store.notebook();
    return (
      notebook &&
      knownStickers(notebook.stickers).map(({ code, earnedAt, progress, goal }) => {
        const name = this.#translate(`notebook.stickers.${code}.name`);
        const note = this.#translate(`notebook.stickers.${code}.note`, { progress, goal });
        return {
          code,
          ...STICKER_LOOKS[code],
          earned: !!earnedAt,
          name,
          caption: earnedAt ? earnedShortDay(earnedAt, this.#today()) : note,
          title: earnedAt ? name : this.#translate('notebook.locked', { name }),
          rule: this.#translate(`notebook.stickers.${code}.${earnedAt ? 'done' : 'todo'}`),
          when: earnedAt
            ? this.#translate('notebook.earnedOn', { date: earnedShortDay(earnedAt, this.#today()) })
            : note,
        };
      })
    );
  });

  protected readonly count = computed(() => {
    const stickers = this.stickers()!;
    const earned = stickers.filter((sticker) => sticker.earned).length;
    return {
      key: earned < 2 ? 'notebook.countOne' : 'notebook.count',
      params: { earned, total: stickers.length },
    };
  });

  protected readonly sheet = computed(() => this.stickers()?.find(({ code }) => code === this.chosen()));

  constructor() {
    followSession();
    this.#store.load();
  }

  protected back(event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    if (this.#from) {
      this.#location.back();
    } else {
      void this.#router.navigateByUrl(this.backPath);
    }
  }

  protected reload(): void {
    this.#store.load();
  }

  #translate(key: string, params?: object): string {
    return this.#translocoService.translate(key, params);
  }
}
