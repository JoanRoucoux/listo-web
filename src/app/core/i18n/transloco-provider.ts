import {
  type EnvironmentProviders,
  inject,
  isDevMode,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';

import { TranslocoService, provideTransloco } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

import { TranslocoHttpLoader } from '@core/i18n/transloco-loader';

import { provideSinglePassTranspiler } from '@shared/i18n/single-pass-transpiler';

export const provideTranslocoGlobal = (): EnvironmentProviders => {
  return makeEnvironmentProviders([
    provideTransloco({
      config: {
        availableLangs: ['fr'],
        defaultLang: 'fr',
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
    provideSinglePassTranspiler(),
    provideAppInitializer(() => {
      const translocoService = inject(TranslocoService);
      return firstValueFrom(translocoService.load(translocoService.getActiveLang()));
    }),
  ]);
};
