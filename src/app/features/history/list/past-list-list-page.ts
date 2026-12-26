import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { PastList } from '@core/api-client/listoAPI.schemas';
import { aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { CupboardSheet } from '@core/cupboard-sheet/cupboard-sheet';
import { dayLabel, localDay } from '@core/menu/week';
import { followSession } from '@core/session/follow-session';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { HISTORY_PATHS } from '../contract/history-paths';
import { pastDay, timeLabel } from '../past-format';
import { pastLines } from './past-lines';
import { PastListListStore } from './past-list-list-store';

const SHOWN = 4;

@Component({
  selector: 'app-past-list-list-page',
  imports: [
    CupboardSheet,
    HeadingFocus,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiCard,
    UiEmpty,
    UiIconButton,
    UiTag,
  ],
  providers: [PastListListStore],
  templateUrl: './past-list-list-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class PastListListPage {
  #store = inject(PastListListStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  protected readonly listPath = LIST_PATHS.home;
  protected readonly detailPath = HISTORY_PATHS.detail;
  protected readonly fromLists = { [HISTORY_PATHS.fromListsState]: true };
  protected readonly storeName = this.#store.storeName;
  protected readonly aisles = this.#store.aisles;
  protected readonly failed = this.#store.failed;
  protected readonly offline = this.#store.offline;
  protected readonly redoing = signal<PastList | undefined>(undefined);

  protected readonly lists = computed(() => {
    const order = orderedAisles(this.aisles());
    return this.#store.lists()?.map((list) => {
      const items = [...list.items].sort((one, other) => order.indexOf(one.aisle) - order.indexOf(other.aisle));
      const size = this.#translate(items.length === 1 ? 'history.oneArticle' : 'history.articles', {
        count: items.length,
      });
      return {
        list,
        id: list.id,
        day: pastDay(list.finishedAt, this.#store.today()),
        meta: list.minutes === undefined ? size : `${size} · ${timeLabel(list.minutes)}`,
        minis: items.slice(0, SHOWN).map(({ name, aisle }) => ({ name, tone: aisleTone(aisle) })),
        more: Math.max(0, items.length - SHOWN),
      };
    });
  });

  protected readonly lines = computed(() => pastLines(this.redoing()!.items, this.#store.articles()));
  protected readonly sheetTitle = computed(() =>
    this.#translate('history.sheetTitle', { day: dayLabel(localDay(new Date(this.redoing()!.finishedAt))) }),
  );

  constructor() {
    followSession();
  }

  protected reload(): void {
    this.#store.reload();
  }

  protected closeSheet(): void {
    const { id } = this.redoing()!;
    this.redoing.set(undefined);
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        (host.querySelector<HTMLElement>(`[data-redo="${id}"]`) ?? host.querySelector('h1')!).focus();
      },
      { injector: this.#injector },
    );
  }

  #translate(key: string, params: object): string {
    return this.#translocoService.translate(key, params);
  }
}
