import { HttpClient, HttpContext, HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { throwError } from 'rxjs';
import { vi } from 'vitest';

import { Logger } from '@core/logger/logger';

import { IS_PROBE, errorHandlerInterceptor } from './error-handler-interceptor';

describe('errorHandlerInterceptor', () => {
  let httpClient: HttpClient;
  let httpTesting: HttpTestingController;
  let logger: Logger;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([errorHandlerInterceptor])), provideHttpClientTesting()],
    });

    httpClient = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    logger = TestBed.inject(Logger);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should log an error for a failed API request', () => {
    const errorSpy = vi.spyOn(logger, 'error');

    httpClient.get('/api/samples').subscribe({ error: () => undefined });
    httpTesting.expectOne('/api/samples').flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(errorSpy).toHaveBeenCalledWith('HttpInterceptor', 'API error on GET /api/samples', expect.anything());
  });

  it('should log the trace id the API answered with', () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

    httpClient.get('/api/samples').subscribe({ error: () => undefined });
    httpTesting
      .expectOne('/api/samples')
      .flush(null, { status: 502, statusText: 'Bad Gateway', headers: { 'X-Trace-Id': traceId } });

    expect(errorSpy).toHaveBeenCalledWith(
      'HttpInterceptor',
      `API error on GET /api/samples (trace ${traceId})`,
      expect.anything(),
    );
  });

  it('should not log errors for requests outside the API base URL', () => {
    const errorSpy = vi.spyOn(logger, 'error');

    httpClient.get('https://external.example.com/data').subscribe({ error: () => undefined });
    httpTesting.expectOne('https://external.example.com/data').flush(null, { status: 500, statusText: 'Server Error' });

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('should ignore errors that are not HTTP error responses', () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const request = new HttpRequest('GET', '/api/samples');
    const next = (): ReturnType<typeof errorHandlerInterceptor> => throwError(() => new Error('network down'));

    TestBed.runInInjectionContext(() => errorHandlerInterceptor(request, next)).subscribe({ error: () => undefined });

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('should stay silent when a probe is told that nobody is signed in', () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const warnSpy = vi.spyOn(logger, 'warn');

    httpClient
      .get('/api/session', { context: new HttpContext().set(IS_PROBE, true) })
      .subscribe({ error: () => undefined });
    httpTesting.expectOne('/api/session').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('should only warn when a probe fails, since its caller shows the failure', () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    httpClient
      .get('/api/session', { context: new HttpContext().set(IS_PROBE, true) })
      .subscribe({ error: () => undefined });
    httpTesting.expectOne('/api/session').flush(null, { status: 503, statusText: 'Service Unavailable' });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith('HttpInterceptor', 'API error on GET /api/session', expect.anything());
  });
});
