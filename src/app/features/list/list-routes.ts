import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';

import { ListPage } from './list-page';

export const LIST_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('list')],
    resolve: { translations: preloadScope('list') },
    children: [
      {
        path: '',
        component: ListPage,
        title: 'pageTitle.list',
      },
    ],
  },
];
