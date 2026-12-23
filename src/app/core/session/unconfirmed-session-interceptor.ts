import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { throwError } from 'rxjs';

import { DeviceOwner } from '@core/storage/device-owner';

import { needsSession } from './session-over-interceptor';

export const unconfirmedSessionInterceptor: HttpInterceptorFn = (request, next) =>
  inject(DeviceOwner).doubted() && needsSession(request)
    ? throwError(() => new HttpErrorResponse({ status: 0, url: request.url }))
    : next(request);
