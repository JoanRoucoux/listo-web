import { Location } from '@angular/common';
import {
  Component,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  linkedSignal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import { aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { FreshStickers } from '@core/notebook/fresh-stickers/fresh-stickers';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { ofStore } from '@core/recipes/ingredient-groups';
import { followSession } from '@core/session/follow-session';
import { AislesLater } from '@core/shopping-list/aisles-later';

import { LIST_PATHS } from '@features/list/contract/list-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { HISTORY_PATHS } from '../contract/history-paths';
import { timeLabel } from '../past-format';
import { PastListDetailStore } from './past-list-detail-store';

const ITEMS_FOR_A_RECORD = 5;

type Visit = { [HISTORY_PATHS.finishedState]?: boolean; [HISTORY_PATHS.fromListsState]?: boolean } | null;

@Component({
  selector: 'app-past-list-detail-page',
  imports: [
    FreshStickers,
    HeadingFocus,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiCard,
    UiIconButton,
    UiTag,
    UpdateHoldDirective,
  ],
  providers: [PastListDetailStore],
  templateUrl: './past-list-detail-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-10' },
})
export class PastListDetailPage {
  #store = inject(PastListDetailStore);
  #location = inject(Location);
  #router = inject(Router);
  #aislesLater = inject(AislesLater);

  readonly #visit = this.#location.getState() as Visit;
  protected readonly finished = !!this.#visit?.[HISTORY_PATHS.finishedState];
  protected readonly listPath = LIST_PATHS.home;
  protected readonly listsPath = HISTORY_PATHS.home;
  protected readonly gone = this.#store.gone;
  protected readonly failed = this.#store.failed;
  protected readonly offline = this.#store.offline;

  protected readonly view = computed(() => {
    const recap = this.#store.recap();
    if (!recap) {
      return undefined;
    }
    const { items, carried, completeRecipes, minutes, recordMinutes, finishedAt } = recap;
    const order = orderedAisles([]);
    const eligible = items.length >= ITEMS_FOR_A_RECORD;
    const fact = (count: number, one: string, many: string): { count: number; key: string }[] =>
      count ? [{ count, key: `history.recap.${count === 1 ? one : many}` }] : [];
    return {
      finishedAt,
      time: minutes === undefined ? undefined : timeLabel(minutes),
      record: eligible && recordMinutes !== undefined ? timeLabel(recordMinutes) : undefined,
      beaten: minutes === recordMinutes,
      facts: [
        ...fact(items.length, 'oneArticle', 'articles'),
        ...fact(carried, 'carried', 'carried'),
        ...fact(completeRecipes, 'oneRecipe', 'recipes'),
      ],
      items: [...items]
        .sort((one, other) => order.indexOf(one.aisle) - order.indexOf(other.aisle))
        .map(({ name, aisle }) => ({ name, tone: aisleTone(aisle) })),
    };
  });

  readonly #offer = computed(() => {
    const storeId = this.#store.recap()?.storeId;
    const store = this.#store.stores().find(({ id }) => id === storeId);
    return this.finished && store && this.#aislesLater.store() === storeId
      ? { path: LIST_PATHS.store(store.id), of: ofStore(store.name) }
      : undefined;
  });

  protected readonly aislesOffer = linkedSignal<
    { path: string; of: string } | undefined,
    { path: string; of: string } | undefined
  >({ source: this.#offer, computation: (offer, previous) => offer ?? previous?.value });

  protected readonly streak = computed(() => {
    const notebook = this.#store.notebook();
    if (!notebook?.streak) {
      return undefined;
    }
    const { streak, weekListDone, weekMenuDone } = notebook;
    const left = weekListDone ? (weekMenuDone ? 'weekClosed' : 'menuLeft') : weekMenuDone ? 'listLeft' : 'bothLeft';
    return { count: streak, label: `history.recap.${streak === 1 ? 'streakOne' : 'streak'}`, left };
  });

  constructor() {
    followSession();
    afterRenderEffect(() => {
      if (this.aislesOffer()) {
        untracked(() => this.#aislesLater.forget());
      }
    });
    if (!this.finished) {
      this.#store.loadNotebook();
    } else {
      afterNextRender(() => {
        const visit = { ...(this.#location.getState() as object) } as Exclude<Visit, null>;
        delete visit[HISTORY_PATHS.finishedState];
        this.#location.replaceState(this.#location.path(), '', visit);
      });
    }
  }

  protected close(): void {
    if (this.#visit?.[HISTORY_PATHS.fromListsState]) {
      this.#location.back();
    } else {
      void this.#router.navigateByUrl(LIST_PATHS.home, { replaceUrl: true });
    }
  }

  protected reload(): void {
    this.#store.reload();
  }
}
