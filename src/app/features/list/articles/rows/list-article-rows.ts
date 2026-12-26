import { Component, computed, input, output } from '@angular/core';

import { UiItemRow } from '@joanroucoux/listo-ui/item-row';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import type { ArticleMatch } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';

export type ArticleRow = { key: string; article: Article; item?: ListItem; listed: boolean };

@Component({
  selector: 'app-list-article-rows',
  imports: [UiItemRow],
  templateUrl: './list-article-rows.html',
  host: { class: 'block' },
})
export class ListArticleRows {
  readonly section = input.required<'usual' | 'aisle' | 'match'>();
  readonly matches = input.required<readonly ArticleMatch[]>();
  readonly items = input.required<readonly ListItem[] | undefined>();
  readonly sent = input.required<ReadonlyMap<string, number>>();

  readonly toggled = output<ArticleRow>();
  readonly opened = output<ArticleRow>();

  readonly #toTake = computed(
    () => new Map(this.items()?.flatMap((item) => (item.takenAt ? [] : [[item.articleId, item] as const]))),
  );

  protected readonly rows = computed(() =>
    this.matches().map(({ article, before, match }) => {
      const { id, unit, packWord, usualQuantity } = article;
      const item = this.#toTake().get(id);
      const quantity = this.items() ? item?.quantity : this.sent().get(id);
      return {
        key: `${this.section()}:${id}`,
        article,
        item,
        listed: quantity !== undefined,
        quantity: formatQuantity(quantity ?? usualQuantity, item?.unit ?? unit, item ? item.packWord : packWord),
        range: this.section() === 'match' ? ([before.length, before.length + match.length] as const) : undefined,
        tone: this.section() === 'aisle' ? undefined : aisleTone(article.aisle),
      };
    }),
  );
}
