import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { isLinkOpen, isRecoveryOpen, isSignInOpen } from './enrolment-access-guard';
import { LinkPage } from './link/link-page';
import { RecoveryPage } from './recovery/recovery-page';
import { SignInPage } from './sign-in/sign-in-page';

const feature = (routes: Routes): Routes => [
  {
    path: '',
    providers: [provideTranslocoScope('enrolment')],
    resolve: { translations: preloadScope('enrolment') },
    children: routes,
  },
];

export const SIGN_IN_ROUTES = feature([
  { path: '', component: SignInPage, title: 'pageTitle.signIn', canMatch: [sessionGuard(isSignInOpen, 'confirmed')] },
]);

export const LINK_ROUTES = feature([
  { path: '', component: LinkPage, title: 'pageTitle.link', canMatch: [sessionGuard(isLinkOpen, 'confirmed')] },
]);

export const RECOVERY_ROUTES = feature([
  {
    path: '',
    component: RecoveryPage,
    title: 'pageTitle.recovery',
    canMatch: [sessionGuard(isRecoveryOpen, 'confirmed')],
  },
]);
