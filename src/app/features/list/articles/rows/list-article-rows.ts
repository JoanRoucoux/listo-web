import { Component, computed, inject, input, output } from '@angular/core';

import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiSwipeRow } from '@joanroucoux/listo-ui/swipe-row';
import { TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import type { ArticleMatch } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';

import { editAction, removeAction } from '@shared/row-actions/row-actions';

import type { NextQuantity } from '../../article-sheet/list-article-sheet';

export type ArticleRow = { key: string; article: Article; item?: ListItem; listed: boolean };

@Component({
  selector: 'app-list-article-rows',
  imports: [UiItemRow, UiSwipeRow],
  templateUrl: './list-article-rows.html',
  host: { class: 'block overflow-hidden rounded-[inherit]' },
})
export class ListArticleRows {
  #translocoService = inject(TranslocoService);

  readonly section = input.required<'usual' | 'aisle' | 'match'>();
  readonly matches = input.required<readonly ArticleMatch[]>();
  readonly items = input.required<readonly ListItem[] | undefined>();
  readonly sent = input.required<ReadonlyMap<string, number>>();
  readonly next = input.required<ReadonlyMap<string, NextQuantity>>();

  readonly toggled = output<ArticleRow>();
  readonly opened = output<ArticleRow>();
  readonly slid = output<{ row: ArticleRow; action: string }>();

  protected readonly actions = [
    editAction(this.#translocoService.translate('list.articles.edit')),
    removeAction(this.#translocoService.translate('list.articles.delete')),
  ];

  readonly #toTake = computed(
    () => new Map(this.items()?.flatMap((item) => (item.takenAt ? [] : [[item.articleId, item] as const]))),
  );

  protected readonly rows = computed(() =>
    this.matches().map(({ article, before, match }) => {
      const { id, unit, packWord, usualQuantity } = article;
      const item = this.#toTake().get(id);
      const quantity = this.items() ? item?.quantity : this.sent().get(id);
      const wanted = this.next().get(id);
      const offered = wanted?.unit === unit ? wanted.quantity : usualQuantity;
      return {
        key: `${this.section()}:${id}`,
        article,
        item,
        listed: quantity !== undefined,
        quantity: formatQuantity(quantity ?? offered, item?.unit ?? unit, item ? item.packWord : packWord),
        range: this.section() === 'match' ? ([before.length, before.length + match.length] as const) : undefined,
        tone: this.section() === 'aisle' ? undefined : aisleTone(article.aisle),
      };
    }),
  );
}
