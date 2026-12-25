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

export const MOST = 99_999;

export type Addition = { key: string; article: Article; quantity: number; listed: number | undefined };

export const listedQuantity = (
  items: readonly ListItem[] | undefined,
  sent: ReadonlyMap<string, number>,
  id: string,
): number | undefined =>
  items ? items.find(({ articleId, takenAt }) => articleId === id && !takenAt)?.quantity : sent.get(id);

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

  readonly #toTake = computed(
    () => new Map(this.items()?.flatMap((item) => (item.takenAt ? [] : [[item.articleId, item] as const]))),
  );
  readonly #open = computed(() => this.matches().find(({ article }) => this.#key(article) === this.openKey())?.article);
  readonly #openId = computed(() => this.#open()?.id);

  protected readonly quantity = linkedSignal<string | undefined, number>({
    source: this.#openId,
    computation: () => untracked(() => this.#open()?.usualQuantity ?? 1),
  });

  protected readonly rows = computed(() =>
    this.matches().map((match) => {
      const { article } = match;
      const listed = this.#listed(article);
      return {
        key: this.#key(article),
        article,
        match,
        fresh: this.sent().has(article.id),
        tone: aisleTone(article.aisle),
        usual: this.#format(article, article.usualQuantity),
        listed: listed === undefined ? undefined : this.#format(article, listed),
      };
    }),
  );

  protected readonly panel = computed(() => {
    const article = this.#open();
    if (!article) {
      return undefined;
    }
    const listed = this.#listed(article);
    return {
      key: this.#key(article),
      item: this.#toTake().get(article.id),
      line: this.#translocoService.translate(listed ? 'list.add.already' : 'list.add.usual', {
        quantity: this.#format(article, listed ?? article.usualQuantity),
      }),
      cta: this.#translocoService.translate(listed ? 'list.add.ctaTotal' : 'list.add.cta', {
        quantity: this.#format(article, Math.min(MOST, (listed ?? 0) + this.quantity())),
      }),
    };
  });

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
    this.added.emit({ key: this.#key(article), article, quantity, listed: this.#listed(article) });
  }

  #listed({ id }: Article): number | undefined {
    return this.items() ? this.#toTake().get(id)?.quantity : this.sent().get(id);
  }

  #format({ unit, packWord }: Article, quantity: number): string {
    return formatQuantity(quantity, unit, packWord);
  }

  #key({ id }: Article): string {
    return `${this.section()}:${id}`;
  }
}
