import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { InstallPage } from './install/install-page';
import { iosBrowserOnly, isInstallOpen, isWelcomeOpen } from './onboarding-access-guard';
import { WelcomePage } from './welcome/welcome-page';

const feature = (routes: Routes): Routes => [
  {
    path: '',
    providers: [provideTranslocoScope('onboarding')],
    resolve: { translations: preloadScope('onboarding') },
    children: routes,
  },
];

export const WELCOME_ROUTES = feature([
  { path: '', component: WelcomePage, title: 'pageTitle.welcome', canMatch: [sessionGuard(isWelcomeOpen)] },
]);

export const INSTALL_ROUTES = feature([
  {
    path: '',
    component: InstallPage,
    title: 'pageTitle.install',
    canMatch: [sessionGuard(isInstallOpen), iosBrowserOnly],
  },
]);
