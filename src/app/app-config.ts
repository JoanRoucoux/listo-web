import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  RouteReuseStrategy,
  TitleStrategy,
  provideRouter,
  withNavigationErrorHandler,
  withRouterConfig,
} from '@angular/router';

import { AppTitleStrategy } from '@core/i18n/title-strategy';
import { provideTranslocoGlobal } from '@core/i18n/transloco-provider';
import { errorHandlerInterceptor } from '@core/interceptors/error-handler-interceptor';
import { provideMenu } from '@core/menu/menu-provider';
import { navigationErrorHandler } from '@core/navigation-error-page/navigation-error-handler';
import { providePwa } from '@core/pwa/pwa-provider';
import { RecipeReuseStrategy } from '@core/recipes/recipe-reuse-strategy';
import { provideRecipes } from '@core/recipes/recipes-provider';
import { sessionOverInterceptor } from '@core/session/session-over-interceptor';
import { unconfirmedSessionInterceptor } from '@core/session/unconfirmed-session-interceptor';
import { provideCurrentStore } from '@core/shopping-list/current-store-provider';
import { provideTheme } from '@core/theme/theme-provider';

import { routes } from './app-routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withNavigationErrorHandler(navigationErrorHandler),
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    provideHttpClient(
      withInterceptors([errorHandlerInterceptor, sessionOverInterceptor, unconfirmedSessionInterceptor]),
    ),
    provideTranslocoGlobal(),
    providePwa(),
    provideCurrentStore(),
    provideRecipes(),
    provideMenu(),
    provideTheme(),
    { provide: TitleStrategy, useExisting: AppTitleStrategy },
    { provide: RouteReuseStrategy, useClass: RecipeReuseStrategy },
  ],
};
