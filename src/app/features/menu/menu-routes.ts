import { type Routes } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';

import { preloadScope } from '@core/i18n/preload-scope';
import { sessionGuard } from '@core/session/session-guard';

import { isMenuOpen } from './menu-access-guard';
import { MenuPage } from './menu-page';

export const MENU_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('menu', 'cupboard')],
    resolve: { translations: preloadScope('menu'), cupboard: preloadScope('cupboard') },
    canMatch: [sessionGuard(isMenuOpen)],
    children: [{ path: '', pathMatch: 'full', component: MenuPage, title: 'pageTitle.menu' }],
  },
];
