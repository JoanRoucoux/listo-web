import { Injectable, computed, inject } from '@angular/core';

import { CatalogueService } from '@core/api-client/catalogue/catalogue.service';
import { storeShelf } from '@core/storage/store-shelf';

import { CatalogueStore } from './catalogue-store';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class UsualArticles {
  #catalogue = inject(CatalogueStore);
  #catalogueService = inject(CatalogueService);
  #shelf = storeShelf('usual', (storeId) => this.#catalogueService.listUsualArticles({ storeId }, REQUEST));

  readonly settled = computed(() => !!this.#shelf.value() || this.#shelf.failed());
  readonly articles = computed(() =>
    (this.#shelf.value() ?? []).flatMap(
      ({ id }) => this.#catalogue.articles().find((article) => article.id === id) ?? [],
    ),
  );
}
