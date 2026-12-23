import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { PastListDetailPage } from './detail/past-list-detail-page';
import { isHistoryOpen } from './history-access-guard';
import { PastListListPage } from './list/past-list-list-page';

export const HISTORY_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('history', 'cupboard', 'notebook')],
    resolve: {
      translations: preloadScope('history'),
      cupboard: preloadScope('cupboard'),
      notebook: preloadScope('notebook'),
    },
    canMatch: [sessionGuard(isHistoryOpen)],
    children: [
      { path: '', pathMatch: 'full', component: PastListListPage, title: 'pageTitle.pastLists' },
      { path: ':listId', component: PastListDetailPage, title: 'pageTitle.recap' },
    ],
  },
];
