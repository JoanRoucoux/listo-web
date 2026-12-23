import { type Routes } from '@angular/router';

import { NavigationErrorPage } from '@core/navigation-error-page/navigation-error-page';
import { NAVIGATION_ERROR_PATH } from '@core/navigation-error-page/navigation-error-path';
import { NotFoundPage } from '@core/not-found-page/not-found-page';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';
import { ENROLMENT_PATHS } from '@features/enrolment/contract/enrolment-paths';
import { HISTORY_PATHS } from '@features/history/contract/history-paths';
import { LIST_PATHS } from '@features/list/contract/list-paths';
import { MENU_PATHS } from '@features/menu/contract/menu-paths';
import { NOTEBOOK_PATHS } from '@features/notebook/contract/notebook-paths';
import { ONBOARDING_PATHS } from '@features/onboarding/contract/onboarding-paths';
import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

const enrolment = (): Promise<typeof import('@features/enrolment/enrolment-routes')> =>
  import('@features/enrolment/enrolment-routes');
const onboarding = (): Promise<typeof import('@features/onboarding/onboarding-routes')> =>
  import('@features/onboarding/onboarding-routes');

export const routes: Routes = [
  {
    path: ENROLMENT_PATHS.signInSegment,
    loadChildren: () => enrolment().then((feature) => feature.SIGN_IN_ROUTES),
  },
  {
    path: ENROLMENT_PATHS.linkSegment,
    loadChildren: () => enrolment().then((feature) => feature.LINK_ROUTES),
  },
  {
    path: ENROLMENT_PATHS.recoverySegment,
    loadChildren: () => enrolment().then((feature) => feature.RECOVERY_ROUTES),
  },
  {
    path: ONBOARDING_PATHS.welcomeSegment,
    loadChildren: () => onboarding().then((feature) => feature.WELCOME_ROUTES),
  },
  {
    path: ONBOARDING_PATHS.installSegment,
    loadChildren: () => onboarding().then((feature) => feature.INSTALL_ROUTES),
  },
  {
    path: ACCOUNT_PATHS.segment,
    loadChildren: () => import('@features/account/account-routes').then((feature) => feature.ACCOUNT_ROUTES),
  },
  {
    path: NAVIGATION_ERROR_PATH,
    component: NavigationErrorPage,
    title: 'pageTitle.navigationError',
  },
  {
    path: RECIPES_PATHS.segment,
    loadChildren: () => import('@features/recipes/recipes-routes').then((feature) => feature.RECIPES_ROUTES),
  },
  {
    path: MENU_PATHS.segment,
    loadChildren: () => import('@features/menu/menu-routes').then((feature) => feature.MENU_ROUTES),
  },
  {
    path: HISTORY_PATHS.segment,
    loadChildren: () => import('@features/history/history-routes').then((feature) => feature.HISTORY_ROUTES),
  },
  {
    path: NOTEBOOK_PATHS.segment,
    loadChildren: () => import('@features/notebook/notebook-routes').then((feature) => feature.NOTEBOOK_ROUTES),
  },
  {
    path: LIST_PATHS.segment,
    loadChildren: () => import('@features/list/list-routes').then((feature) => feature.LIST_ROUTES),
  },
  {
    path: '**',
    component: NotFoundPage,
    title: 'pageTitle.notFound',
  },
];
