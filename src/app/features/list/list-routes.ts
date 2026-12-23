import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { ListAddPage } from './add/list-add-page';
import { ListArticlesPage } from './articles/list-articles-page';
import { LIST_PATHS } from './contract/list-paths';
import { ListFeedbackStore } from './feedback/list-feedback-store';
import { isListHomeOpen, isListOpen } from './list-access-guard';
import { ListPage } from './list/list-page';
import { ListStorePage } from './store/list-store-page';
import { toCurrentStore } from './store/list-store-redirect';

export const LIST_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('list'), ListFeedbackStore],
    resolve: { translations: preloadScope('list'), storeForm: preloadScope('stores') },
    children: [
      {
        path: '',
        pathMatch: 'full',
        component: ListPage,
        title: 'pageTitle.list',
        canMatch: [sessionGuard(isListHomeOpen)],
      },
      {
        path: LIST_PATHS.addSegment,
        component: ListAddPage,
        title: 'pageTitle.add',
        canMatch: [sessionGuard(isListOpen)],
      },
      {
        path: LIST_PATHS.articlesSegment,
        component: ListArticlesPage,
        title: 'pageTitle.articles',
        canMatch: [sessionGuard(isListOpen)],
      },
      {
        path: LIST_PATHS.aislesSegment,
        canMatch: [sessionGuard(isListOpen)],
        children: [{ path: '', canMatch: [toCurrentStore], children: [] }],
      },
      {
        path: `${LIST_PATHS.storesSegment}/:storeId`,
        component: ListStorePage,
        title: 'pageTitle.store',
        canMatch: [sessionGuard(isListOpen)],
      },
    ],
  },
];
