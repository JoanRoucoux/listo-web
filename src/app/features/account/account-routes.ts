import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { isAccountOpen } from './account-access-guard';
import { AccountPage } from './account-page';

export const ACCOUNT_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('account')],
    resolve: { translations: preloadScope('account'), storeForm: preloadScope('stores') },
    children: [
      { path: '', component: AccountPage, title: 'pageTitle.account', canMatch: [sessionGuard(isAccountOpen)] },
    ],
  },
];
