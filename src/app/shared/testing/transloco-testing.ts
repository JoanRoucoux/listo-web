import type { ModuleWithProviders } from '@angular/core';

import { TranslocoTestingModule, type TranslocoTestingOptions } from '@jsverse/transloco';

import { provideSinglePassTranspiler } from '@shared/i18n/single-pass-transpiler';

export const getTranslocoTestingModule = (
  options: TranslocoTestingOptions = {},
): ModuleWithProviders<TranslocoTestingModule> => {
  const testing = TranslocoTestingModule.forRoot({
    langs: { fr: {}, 'list/fr': {} },
    translocoConfig: {
      availableLangs: ['fr'],
      defaultLang: 'fr',
    },
    preloadLangs: true,
    ...options,
  });
  return {
    ngModule: testing.ngModule,
    providers: [...testing.providers!, provideSinglePassTranspiler()],
  };
};
