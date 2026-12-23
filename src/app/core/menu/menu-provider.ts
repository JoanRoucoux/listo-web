import { type EnvironmentProviders, inject, provideEnvironmentInitializer } from '@angular/core';

import { MenuStore } from './menu-store';

export function provideMenu(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => void inject(MenuStore));
}
