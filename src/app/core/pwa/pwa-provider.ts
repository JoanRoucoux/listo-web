import { type EnvironmentProviders, inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';

import { AppUpdate } from '@core/pwa/app-update';
import { serviceWorkerScript } from '@core/pwa/service-worker-script';

import { environment } from '@environments/environment';

export const providePwa = (): EnvironmentProviders =>
  makeEnvironmentProviders([
    provideServiceWorker(serviceWorkerScript(), {
      enabled: environment.production,
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => inject(AppUpdate).start()),
  ]);
