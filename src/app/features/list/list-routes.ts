import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { ListPage } from './list-page';

export const LIST_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('list')],
    resolve: { translations: preloadScope('list') },
    children: [
      {
        path: '',
        pathMatch: 'full',
        component: ListPage,
        title: 'pageTitle.list',
        canMatch: [sessionGuard((status) => status === 'ready' || status === 'unreachable')],
      },
    ],
  },
];
