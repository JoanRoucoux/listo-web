import { type Routes } from '@angular/router';

import { NavigationErrorPage } from '@core/navigation-error-page/navigation-error-page';
import { NAVIGATION_ERROR_PATH } from '@core/navigation-error-page/navigation-error-path';
import { NotFoundPage } from '@core/not-found-page/not-found-page';

import { LIST_PATHS } from '@features/list/contract/list-paths';
import { LIST_ROUTES } from '@features/list/list-routes';

export const routes: Routes = [
  {
    path: LIST_PATHS.segment,
    children: LIST_ROUTES,
  },
  {
    path: NAVIGATION_ERROR_PATH,
    component: NavigationErrorPage,
    title: 'pageTitle.navigationError',
  },
  {
    path: '**',
    component: NotFoundPage,
    title: 'pageTitle.notFound',
  },
];
