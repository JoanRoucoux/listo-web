import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { type SwipeAction, UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { ArticleMatchName } from '@core/catalogue/article-match-name/article-match-name';
import type { ArticleMatch } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';

import { SwipeTeacher } from '../../swipe-lesson/swipe-teacher';

const MOST = 99_999;
const COUNTED = ['piece', 'pack'];

type RowEvent = { key: string; article: Article };
export type Addition = RowEvent & { quantity: number };
export type QuantityChange = Addition & { item: ListItem; step: number };
export type Correction = RowEvent & { removing: boolean };

@Component({
  selector: 'app-list-article-rows',
  imports: [
    ArticleMatchName,
    NgTemplateOutlet,
    SwipeTeacher,
    TranslocoPipe,
    UiAisleTag,
    UiIcon,
    UiStepper,
    UiSwipeRow,
    UiTag,
  ],
  templateUrl: './list-article-rows.html',
  host: { class: 'block' },
})
export class ListArticleRows {
  #translocoService = inject(TranslocoService);

  readonly section = input.required<'usual' | 'aisle' | 'match'>();
  readonly matches = input.required<readonly ArticleMatch[]>();
  readonly items = input.required<readonly ListItem[] | undefined>();
  readonly sent = input.required<ReadonlyMap<string, number>>();

  readonly added = output<Addition>();
  readonly changed = output<QuantityChange>();
  readonly corrected = output<Correction>();

  protected readonly most = MOST;

  readonly #toTake = computed(
    () => new Map(this.items()?.flatMap((item) => (item.takenAt ? [] : [[item.articleId, item] as const]))),
  );

  protected readonly rows = computed(() =>
    this.matches().map((match) => {
      const { article } = match;
      const { id, unit, packWord, usualQuantity } = article;
      const item = this.#toTake().get(id);
      const listed = this.items() ? item?.quantity : this.sent().get(id);
      const counted = COUNTED.includes(unit);
      const format = (quantity: number): string => formatQuantity(quantity, unit, packWord);
      return {
        key: `${this.section()}:${id}`,
        article,
        match,
        item,
        format,
        step: counted ? 1 : usualQuantity,
        tone: aisleTone(article.aisle),
        pack: counted ? undefined : format(usualQuantity),
        listed: listed && format(listed),
      };
    }),
  );

  protected get actions(): SwipeAction[] {
    return [
      { id: 'edit', label: this.#translocoService.translate('list.articles.edit'), icon: 'pencil' },
      { id: 'remove', label: this.#translocoService.translate('list.articles.remove'), icon: 'trash', tone: 'danger' },
    ];
  }
}
