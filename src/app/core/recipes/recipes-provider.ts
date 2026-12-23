import { type EnvironmentProviders, inject, provideEnvironmentInitializer } from '@angular/core';

import { CookingOutbox } from './cooking-outbox';

export function provideRecipes(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => void inject(CookingOutbox));
}
