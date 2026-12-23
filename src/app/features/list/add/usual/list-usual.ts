import { Component, computed, input, output } from '@angular/core';

import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Article } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';

import { SameRowClick } from '../../same-row/same-row-click';
import { ListStaysCheckedDirective } from './list-stays-checked-directive';

@Component({
  selector: 'app-list-usual',
  imports: [ListStaysCheckedDirective, SameRowClick, TranslocoPipe, UiCard, UiItemRow],
  templateUrl: './list-usual.html',
  host: { class: 'block' },
})
export class ListUsual {
  readonly articles = input.required<readonly { article: Article; added: boolean }[]>();

  readonly picked = output<Article>();

  protected readonly rows = computed(() =>
    this.articles().map(({ article, added }) => ({
      article,
      added,
      tone: aisleTone(article.aisle),
      aisle: aisleName(article.aisle),
      quantity: formatQuantity(article.usualQuantity, article.unit, article.packWord),
    })),
  );
}
