import { type HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { errorHandlerInterceptor } from '@core/interceptors/error-handler-interceptor';
import { Logger } from '@core/logger/logger';

import { SessionStore } from './session-store';

const answer = (status: number, body: string, type = 'application/json'): Promise<Response> =>
  Promise.resolve(new Response(body, { status, headers: { 'Content-Type': type } }));

const signedIn = (): Promise<Response> => answer(200, '{"state":"ready"}');
const signedOut = (): Promise<Response> => answer(401, '{"status":401}', 'application/problem+json');

describe('SessionStore', () => {
  const fetchStub = vi.fn<typeof fetch>();
  let timeouts: (number | undefined)[];
  let logger: Logger;

  const createStore = (): SessionStore => {
    const spyTimeout: HttpInterceptorFn = (request, next) => {
      timeouts.push(request.timeout);
      return next(request);
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([spyTimeout, errorHandlerInterceptor])),
      ],
    });
    logger = TestBed.inject(Logger);
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    return TestBed.inject(SessionStore);
  };

  const settledStatus = async (store: SessionStore, expected: string): Promise<void> => {
    await vi.waitFor(() => expect(store.status()).toBe(expected));
  };

  beforeEach(() => {
    timeouts = [];
    fetchStub.mockReset();
    vi.stubGlobal('fetch', fetchStub);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should be loading until the API answers', () => {
    fetchStub.mockReturnValue(new Promise(() => undefined));

    expect(createStore().status()).toBe('loading');
  });

  it('should give up on a request the API never answers', async () => {
    fetchStub.mockImplementation(signedIn);

    await settledStatus(createStore(), 'signed-in');

    expect(timeouts).toEqual([10_000]);
  });

  it('should be signed in on a 200', async () => {
    fetchStub.mockImplementation(signedIn);

    await settledStatus(createStore(), 'signed-in');

    expect(fetchStub.mock.calls[0]?.[0]).toBe('/api/session');
  });

  it('should be signed out on a 401 without logging anything', async () => {
    fetchStub.mockImplementation(signedOut);

    await settledStatus(createStore(), 'signed-out');

    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a 503', (): Promise<Response> => answer(503, '')],
    ['a 404', (): Promise<Response> => answer(404, '')],
    ['a network error', (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'))],
    ['HTML answered with a 200', (): Promise<Response> => answer(200, '<!doctype html>', 'text/html')],
  ])('should be unreachable on %s', async (_, respond) => {
    fetchStub.mockImplementation(respond);

    await settledStatus(createStore(), 'unreachable');

    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('should ask again on reload()', async () => {
    fetchStub.mockImplementationOnce(() => answer(503, '')).mockImplementation(signedOut);
    const store = createStore();
    await settledStatus(store, 'unreachable');

    store.reload();

    expect(store.status()).toBe('loading');
    await settledStatus(store, 'signed-out');
  });
});
