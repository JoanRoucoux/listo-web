import { DOCUMENT } from '@angular/common';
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

  afterEach(() => {
    Reflect.deleteProperty(TestBed.inject(DOCUMENT), 'visibilityState');
    vi.unstubAllGlobals();
  });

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

  const changeVisibility = (visibility: DocumentVisibilityState): void => {
    const document = TestBed.inject(DOCUMENT);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  const heldAnswer = (): { respond: () => Promise<Response>; release: (response: Promise<Response>) => void } => {
    let release: (response: Promise<Response>) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => (release = resolve));
    return { respond: () => pending, release };
  };

  it('should stay unreachable until the answer to reload() arrives', async () => {
    const retry = heldAnswer();
    fetchStub.mockImplementationOnce(() => answer(503, '')).mockImplementation(retry.respond);
    const store = createStore();
    await settledStatus(store, 'unreachable');

    store.reload();
    TestBed.tick();

    await vi.waitFor(() => expect(fetchStub).toHaveBeenCalledTimes(2));
    expect(store.status()).toBe('unreachable');
    retry.release(signedOut());
    await settledStatus(store, 'signed-out');
  });

  it('should ask again when the app comes back while unreachable', async () => {
    fetchStub.mockImplementationOnce(() => answer(503, '')).mockImplementation(signedOut);
    const store = createStore();
    await settledStatus(store, 'unreachable');

    changeVisibility('hidden');
    TestBed.tick();
    expect(fetchStub).toHaveBeenCalledOnce();
    changeVisibility('visible');

    await settledStatus(store, 'signed-out');
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['signed-in', signedIn],
    ['signed-out', signedOut],
  ])('should not ask again when the app comes back while %s', async (status, respond) => {
    fetchStub.mockImplementation(respond);
    const store = createStore();
    await settledStatus(store, status);

    changeVisibility('visible');
    TestBed.tick();

    expect(fetchStub).toHaveBeenCalledOnce();
    expect(store.status()).toBe(status);
  });
});
