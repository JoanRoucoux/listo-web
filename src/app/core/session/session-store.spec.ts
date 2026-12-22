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

const member = '"member":{"id":"m1","firstName":"Alex"}';
const signedIn = (): Promise<Response> =>
  answer(200, `{"state":"ready",${member},"household":{"id":"h1","name":"Maison"}}`);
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

    await settledStatus(createStore(), 'ready');

    expect(timeouts).toEqual([10_000]);
  });

  it('should be signed in on a 200', async () => {
    fetchStub.mockImplementation(signedIn);

    await settledStatus(createStore(), 'ready');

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

  it.each([
    ['enrolling', 'enrolling'],
    ['without-household', 'without-household'],
    ['ready', 'ready'],
  ])('should follow the %s state of the session', async (state, status) => {
    fetchStub.mockImplementation(() => answer(200, `{"state":"${state}",${member}}`));

    await settledStatus(createStore(), status);
  });

  it('should be unreachable on an answer that names no state', async () => {
    fetchStub.mockImplementation(() => answer(200, '{}'));

    await settledStatus(createStore(), 'unreachable');
  });

  it('should expose the member, the household and the enrolment', async () => {
    fetchStub.mockImplementation(() =>
      answer(
        200,
        `{"state":"enrolling",${member},"household":{"id":"h1","name":"Maison"},"enrolment":{"kind":"recovery","passkeyCreated":true}}`,
      ),
    );
    const store = createStore();

    await settledStatus(store, 'enrolling');

    expect(store.member()?.firstName).toBe('Alex');
    expect(store.household()?.name).toBe('Maison');
    expect(store.enrolment()).toEqual({ kind: 'recovery', passkeyCreated: true });
  });

  it('should expose nobody when signed out', async () => {
    fetchStub.mockImplementation(signedOut);
    const store = createStore();

    await settledStatus(store, 'signed-out');

    expect(store.member()).toBeUndefined();
    expect(store.household()).toBeUndefined();
    expect(store.enrolment()).toBeUndefined();
  });

  it('should settle once the first answer is in', async () => {
    fetchStub.mockImplementation(signedIn);

    await expect(createStore().settled()).resolves.toBe('ready');
  });

  it('should settle on the new answer after a refresh', async () => {
    fetchStub.mockImplementationOnce(signedIn).mockImplementation(signedOut);
    const store = createStore();
    await store.settled();

    await expect(store.refresh()).resolves.toBe('signed-out');
  });

  it('should sign out on the server, then ask who is there', async () => {
    fetchStub
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => answer(200, ''))
      .mockImplementation(signedOut);
    const store = createStore();
    await store.settled();

    await expect(store.signOut()).resolves.toBe(true);

    expect(fetchStub.mock.calls[1]?.[0]).toBe('/api/logout');
    expect(store.status()).toBe('signed-out');
  });

  it('should stay signed in when the sign-out fails', async () => {
    fetchStub.mockImplementationOnce(signedIn).mockImplementation(() => Promise.reject(new TypeError('offline')));
    const store = createStore();
    await store.settled();

    await expect(store.signOut()).resolves.toBe(false);

    expect(store.status()).toBe('ready');
  });

  const failure = (status: number): Promise<Response> =>
    answer(status, `{"status":${status}}`, 'application/problem+json');
  const logouts = (): number => fetchStub.mock.calls.filter(([url]) => url === '/api/logout').length;

  const signedInStore = async (): Promise<SessionStore> => {
    const store = createStore();
    await store.settled();
    return store;
  };

  it('should count a session already over as signed out', async () => {
    fetchStub
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => failure(401))
      .mockImplementation(signedOut);
    const store = await signedInStore();

    await expect(store.signOut()).resolves.toBe(true);

    expect(store.status()).toBe('signed-out');
  });

  it('should refresh and try again once when the request token is stale', async () => {
    fetchStub
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => failure(403))
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => answer(200, '{}'))
      .mockImplementation(signedOut);
    const store = await signedInStore();

    await expect(store.signOut()).resolves.toBe(true);

    expect(logouts()).toBe(2);
    expect(store.status()).toBe('signed-out');
  });

  it('should not try again when the refresh finds no session', async () => {
    fetchStub
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => failure(403))
      .mockImplementation(signedOut);
    const store = await signedInStore();

    await expect(store.signOut()).resolves.toBe(true);

    expect(logouts()).toBe(1);
  });

  it('should give up after a second refusal', async () => {
    fetchStub
      .mockImplementationOnce(signedIn)
      .mockImplementationOnce(() => failure(403))
      .mockImplementationOnce(signedIn)
      .mockImplementation(() => failure(403));
    const store = await signedInStore();

    await expect(store.signOut()).resolves.toBe(false);

    expect(logouts()).toBe(2);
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
    ['ready', signedIn],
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
