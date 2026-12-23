import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { Router } from '@angular/router';

import { tap } from 'rxjs';

import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';
import { DeviceOwner } from '@core/storage/device-owner';

import { environment } from '@environments/environment';

import { homeOf } from './session-home';
import { SessionStore } from './session-store';

const SELF_HANDLED = ['/login/webauthn', '/logout'].map((path) => `${environment.apiBaseUrl}${path}`);

const recovering = new WeakSet<Injector>();

export const needsSession = (request: HttpRequest<unknown>): boolean =>
  request.url.startsWith(environment.apiBaseUrl) &&
  !SELF_HANDLED.includes(request.url) &&
  !request.context.get(IS_PROBE);

const leaveClosedSession = async (injector: Injector): Promise<void> => {
  const sessionStore = injector.get(SessionStore);
  const status = sessionStore.status();

  if ((status !== 'ready' && status !== 'without-household') || recovering.has(injector)) {
    return;
  }
  recovering.add(injector);
  try {
    await injector.get(DeviceOwner).forget();
    const next = await sessionStore.refresh();
    await injector.get(Router).navigateByUrl(homeOf(next, sessionStore.enrolment()?.kind));
  } finally {
    recovering.delete(injector);
  }
};

export const sessionOverInterceptor: HttpInterceptorFn = (request, next) => {
  const injector = inject(Injector);
  const isWatched = needsSession(request);

  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        if (isWatched && error instanceof HttpErrorResponse && error.status === 401) {
          leaveClosedSession(injector).catch(() => undefined);
        }
      },
    }),
  );
};
