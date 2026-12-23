import { Component, input } from '@angular/core';

import type { ArticleMatch } from '@core/catalogue/article-search';

@Component({
  selector: 'app-article-match-name',
  template: `<span class="text-(--muted)">{{ match().before }}</span
    >{{ match().match }}<span class="text-(--muted)">{{ match().after }}</span>`,
  host: { class: 'type-item' },
})
export class ArticleMatchName {
  readonly match = input.required<Pick<ArticleMatch, 'before' | 'match' | 'after'>>();
}
