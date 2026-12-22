import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { Translation, TranslocoLoader } from '@jsverse/transloco';
import { Observable, map } from 'rxjs';

import { Platform } from '@core/platform/platform';

const overlay = (base: Translation, over: Translation): Translation => ({
  ...base,
  ...Object.fromEntries(
    Object.entries(over).map(([key, value]) => [key, typeof value === 'string' ? value : overlay(base[key], value)]),
  ),
});

@Injectable({ providedIn: 'root' })
export class TranslocoHttpLoader implements TranslocoLoader {
  #httpClient = inject(HttpClient);
  #platform = inject(Platform);

  getTranslation(lang: string): Observable<Translation> {
    return this.#httpClient
      .get<Translation>(`/i18n/${lang}.json`)
      .pipe(map(({ iphone, ...texts }) => (iphone && this.#platform.isIphone() ? overlay(texts, iphone) : texts)));
  }
}
