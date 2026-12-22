import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { ListAddPage } from './add/list-add-page';
import { ListAislesPage } from './aisles/list-aisles-page';
import { LIST_PATHS } from './contract/list-paths';
import { ListFeedbackStore } from './feedback/list-feedback-store';
import { isListHomeOpen, isListOpen } from './list-access-guard';
import { ListPage } from './list/list-page';

export const LIST_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('list'), ListFeedbackStore],
    resolve: { translations: preloadScope('list') },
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
        path: LIST_PATHS.aislesSegment,
        component: ListAislesPage,
        title: 'pageTitle.aisles',
        canMatch: [sessionGuard(isListOpen)],
      },
    ],
  },
];
