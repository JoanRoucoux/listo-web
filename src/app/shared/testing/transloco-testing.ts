import type { ModuleWithProviders } from '@angular/core';

import { TranslocoTestingModule, type TranslocoTestingOptions } from '@jsverse/transloco';

export const getTranslocoTestingModule = (
  options: TranslocoTestingOptions = {},
): ModuleWithProviders<TranslocoTestingModule> => {
  return TranslocoTestingModule.forRoot({
    langs: { fr: {}, 'list/fr': {} },
    translocoConfig: {
      availableLangs: ['fr'],
      defaultLang: 'fr',
    },
    preloadLangs: true,
    ...options,
  });
};
