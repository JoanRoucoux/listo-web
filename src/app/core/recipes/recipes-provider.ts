import { type EnvironmentProviders, inject, provideEnvironmentInitializer } from '@angular/core';

import { RecipesStore } from './recipes-store';

export function provideRecipes(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => void inject(RecipesStore));
}
