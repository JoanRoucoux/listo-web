import { Component, computed, inject, input, linkedSignal, output, untracked } from '@angular/core';

import { UiAisleTag } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleTone } from '@core/catalogue/aisle-tones';
import { ArticleMatchName } from '@core/catalogue/article-match-name/article-match-name';
import type { ArticleMatch } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';

import { ListQuantityPicker } from '../../quantity-picker/list-quantity-picker';

const MOST = 99_999;

export type Addition = { article: Article; quantity: number };

@Component({
  selector: 'app-list-suggestions',
  imports: [
    ArticleMatchName,
    ListQuantityPicker,
    TranslocoPipe,
    UiAisleTag,
    UiButton,
    UiCard,
    UiIconButton,
    UiListRow,
    UiTag,
  ],
  templateUrl: './list-suggestions.html',
  host: { class: 'block' },
})
export class ListSuggestions {
  #translocoService = inject(TranslocoService);

  readonly query = input.required<string>();
  readonly matches = input.required<ArticleMatch[]>();
  readonly items = input.required<ListItem[]>();
  readonly added = input.required<ReadonlyMap<string, number>>();
  readonly newName = input<string>();

  readonly picked = output<Addition>();
  readonly edited = output<ListItem>();
  readonly created = output<void>();
  readonly corrected = output<Article>();

  protected readonly openId = linkedSignal<string, string | undefined>({
    source: this.query,
    computation: () => undefined,
  });
  protected readonly quantity = linkedSignal<string | undefined, number>({
    source: this.openId,
    computation: (openId) =>
      untracked(() => this.matches().find(({ article }) => article.id === openId)?.article.usualQuantity ?? 1),
  });

  protected readonly rows = computed(() =>
    this.matches().map(({ article, before, match, after }) => {
      const format = (quantity: number): string => formatQuantity(quantity, article.unit, article.packWord);
      const item = this.items().find(({ articleId, takenAt }) => articleId === article.id && !takenAt);
      const added = this.added().get(article.id);
      return {
        article,
        before,
        match,
        after,
        item,
        tone: aisleTone(article.aisle),
        onList: item && added === undefined ? format(item.quantity) : undefined,
        added: added === undefined ? undefined : format(added),
        open: added === undefined && this.openId() === article.id,
        line: item
          ? this.#translocoService.translate('list.add.already', { quantity: format(item.quantity) })
          : this.#translocoService.translate('list.add.usual', { quantity: format(article.usualQuantity) }),
        cta: this.#translocoService.translate(item ? 'list.add.ctaTotal' : 'list.add.cta', {
          quantity: format(Math.min(MOST, (item?.quantity ?? 0) + this.quantity())),
        }),
      };
    }),
  );

  protected toggle(articleId: string): void {
    this.openId.update((open) => (open === articleId ? undefined : articleId));
  }

  protected add(article: Article): void {
    this.picked.emit({ article, quantity: this.quantity() });
  }
}
