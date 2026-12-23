import {
  HttpClient,
  HttpContext,
  type HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';
import { DeviceOwner } from '@core/storage/device-owner';

import { unconfirmedSessionInterceptor } from './unconfirmed-session-interceptor';

describe('unconfirmedSessionInterceptor', () => {
  const failed = vi.fn<(error: HttpErrorResponse) => void>();

  const post = (url: string, context = new HttpContext()): void => {
    TestBed.inject(HttpClient).post(url, null, { context }).subscribe({ error: failed });
  };

  beforeEach(() => {
    failed.mockReset();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([unconfirmedSessionInterceptor])), provideHttpClientTesting()],
    });
    TestBed.inject(DeviceOwner).doubted.set(true);
  });

  it('should answer as without network while the session is not confirmed', () => {
    post('/api/stores');

    TestBed.inject(HttpTestingController).expectNone('/api/stores');
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ status: 0 }));
  });

  it.each([
    ['a sign out', '/api/logout', new HttpContext()],
    ['a sign in', '/api/login/webauthn', new HttpContext()],
    ['the question about the session', '/api/session', new HttpContext().set(IS_PROBE, true)],
    ['another origin', 'https://example.org/api', new HttpContext()],
  ])('should let %s through', (_case, url, context) => {
    post(url, context);

    TestBed.inject(HttpTestingController).expectOne(url);
  });

  it('should let everything through once the session is confirmed', () => {
    TestBed.inject(DeviceOwner).doubted.set(false);

    post('/api/stores');

    TestBed.inject(HttpTestingController).expectOne('/api/stores');
  });
});
