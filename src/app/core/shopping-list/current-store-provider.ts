import { type EnvironmentProviders, inject, provideEnvironmentInitializer } from '@angular/core';

import { CurrentStore } from './current-store';

export function provideCurrentStore(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => void inject(CurrentStore));
}
