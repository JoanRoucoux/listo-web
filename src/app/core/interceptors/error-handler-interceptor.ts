import { HttpContextToken, HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { tap } from 'rxjs';

import { Logger } from '@core/logger/logger';

import { environment } from '@environments/environment';

export const IS_PROBE = new HttpContextToken(() => false);

const TRACE_ID_HEADER = 'X-Trace-Id';

export const errorHandlerInterceptor: HttpInterceptorFn = (req, next) => {
  const logger = inject(Logger);

  return next(req).pipe(
    tap({
      error: (error: unknown) => {
        if (!req.url.startsWith(environment.apiBaseUrl)) {
          return;
        }
        if (error instanceof HttpErrorResponse) {
          const isProbe = req.context.get(IS_PROBE);
          if (isProbe && error.status === 401) {
            return;
          }
          const traceId = error.headers.get(TRACE_ID_HEADER);
          const trace = traceId ? ` (trace ${traceId})` : '';
          logger[isProbe ? 'warn' : 'error']('HttpInterceptor', `API error on ${req.method} ${req.url}${trace}`, error);
        }
      },
    }),
  );
};
