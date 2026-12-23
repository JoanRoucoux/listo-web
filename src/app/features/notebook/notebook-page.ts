import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { StickerCode } from '@core/api-client/listoAPI.schemas';
import { Today } from '@core/menu/today';
import { NotebookStore } from '@core/notebook/notebook-store';
import { STICKER_LOOKS, earnedDay, earnedShortDay, knownStickers } from '@core/notebook/stickers';
import { followSession } from '@core/session/follow-session';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { NotebookSheet } from './sheet/notebook-sheet';

@Component({
  selector: 'app-notebook-page',
  imports: [HeadingFocus, NotebookSheet, RouterLink, TranslocoPipe, UiAlert, UiButton, UiIconButton, UiStickerBadge],
  templateUrl: './notebook-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-14' },
})
export class NotebookPage {
  #store = inject(NotebookStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #today = inject(Today).day;

  protected readonly accountPath = ACCOUNT_PATHS.home;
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
          when: earnedAt ? this.#translate('notebook.earnedOn', { date: earnedDay(earnedAt, this.#today()) }) : note,
        };
      })
    );
  });

  protected readonly count = computed(() => {
    const stickers = this.stickers()!;
    const earned = stickers.filter((sticker) => sticker.earned).length;
    return {
      key: earned === 1 ? 'notebook.countOne' : 'notebook.count',
      params: { earned, total: stickers.length },
    };
  });

  protected readonly sheet = computed(() => this.stickers()?.find(({ code }) => code === this.chosen()));

  constructor() {
    followSession();
    this.#store.load();
  }

  protected reload(): void {
    this.#store.load();
  }

  protected closeSheet(): void {
    const code = this.chosen();
    this.chosen.set(undefined);
    afterNextRender(() => this.#element.nativeElement.querySelector<HTMLElement>(`[data-sticker="${code}"]`)!.focus(), {
      injector: this.#injector,
    });
  }

  #translate(key: string, params?: object): string {
    return this.#translocoService.translate(key, params);
  }
}
