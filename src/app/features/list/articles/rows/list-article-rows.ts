import { Component, computed, inject, input, linkedSignal, model, output, untracked } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { ArticleMatchName } from '@core/catalogue/article-match-name/article-match-name';
import type { ArticleMatch } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';

import { ListQuantityPicker } from '../../quantity-picker/list-quantity-picker';

const MOST = 99_999;

export type Addition = { key: string; article: Article; quantity: number; listed: number | undefined };

export const itemToTake = (items: readonly ListItem[] | undefined, id: string): ListItem | undefined =>
  items?.find(({ articleId, takenAt }) => articleId === id && !takenAt);

export const listedQuantity = (
  items: readonly ListItem[] | undefined,
  sent: ReadonlyMap<string, number>,
  id: string,
): number | undefined => (items ? itemToTake(items, id)?.quantity : sent.get(id));

@Component({
  selector: 'app-list-article-rows',
  imports: [ArticleMatchName, ListQuantityPicker, TranslocoPipe, UiAisleTag, UiButton, UiIconButton, UiTag],
  templateUrl: './list-article-rows.html',
  host: { class: 'block' },
})
export class ListArticleRows {
  #translocoService = inject(TranslocoService);

  readonly section = input.required<'usual' | 'aisle' | 'match'>();
  readonly matches = input.required<readonly ArticleMatch[]>();
  readonly items = input.required<readonly ListItem[] | undefined>();
  readonly sent = input.required<ReadonlyMap<string, number>>();
  readonly openKey = model<string>();

  readonly added = output<Addition>();
  readonly edited = output<ListItem>();
  readonly corrected = output<Article>();

  protected readonly quantity = linkedSignal<string | undefined, number>({
    source: this.openKey,
    computation: (openKey) =>
      untracked(() => this.matches().find(({ article }) => this.#key(article) === openKey)?.article.usualQuantity ?? 1),
  });

  protected readonly rows = computed(() =>
    this.matches().map((match) => {
      const { article } = match;
      const format = (quantity: number): string => formatQuantity(quantity, article.unit, article.packWord);
      const listed = listedQuantity(this.items(), this.sent(), article.id);
      const key = this.#key(article);
      return {
        key,
        article,
        match,
        item: itemToTake(this.items(), article.id),
        fresh: this.sent().has(article.id),
        tone: aisleTone(article.aisle),
        usual: format(article.usualQuantity),
        listed: listed === undefined ? undefined : format(listed),
        open: this.openKey() === key,
        line: listed
          ? this.#translocoService.translate('list.add.already', { quantity: format(listed) })
          : this.#translocoService.translate('list.add.usual', { quantity: format(article.usualQuantity) }),
        cta: this.#translocoService.translate(listed ? 'list.add.ctaTotal' : 'list.add.cta', {
          quantity: format(Math.min(MOST, (listed ?? 0) + this.quantity())),
        }),
      };
    }),
  );

  protected toggle(key: string): void {
    this.openKey.update((open) => (open === key ? undefined : key));
  }

  protected addUsual(article: Article): void {
    if (this.items()) {
      this.#add(article, article.usualQuantity);
    } else {
      this.toggle(this.#key(article));
    }
  }

  protected addChosen(article: Article): void {
    this.#add(article, this.quantity());
  }

  #add(article: Article, quantity: number): void {
    const listed = listedQuantity(this.items(), this.sent(), article.id);
    this.added.emit({ key: this.#key(article), article, quantity, listed });
  }

  #key({ id }: Article): string {
    return `${this.section()}:${id}`;
  }
}
