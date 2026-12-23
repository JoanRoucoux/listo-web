import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { vi } from 'vitest';

import { DeviceOwner } from '@core/storage/device-owner';

import { sessionOverInterceptor } from './session-over-interceptor';
import { type SessionStatus, SessionStore } from './session-store';

describe('sessionOverInterceptor', () => {
  const status = signal<SessionStatus>('ready');
  const refresh = vi.fn<() => Promise<SessionStatus>>();
  const navigateByUrl = vi.fn<(url: string) => Promise<boolean>>();

  const fail = (url: string, code = 401): void => {
    TestBed.inject(HttpClient)
      .post(url, null)
      .subscribe({ error: () => undefined });
    TestBed.inject(HttpTestingController).expectOne(url).flush(null, { status: code, statusText: 'Refused' });
  };
  const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    status.set('ready');
    refresh.mockReset().mockResolvedValue('signed-out');
    navigateByUrl.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([sessionOverInterceptor])),
        provideHttpClientTesting(),
        { provide: SessionStore, useValue: { status, refresh, enrolment: signal(undefined) } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
  });

  it.each<SessionStatus>(['ready', 'without-household'])(
    'should refresh and go to the home of the state when a %s session is refused',
    async (open) => {
      status.set(open);

      fail('/api/passkeys');
      await settle();

      expect(refresh).toHaveBeenCalledOnce();
      expect(navigateByUrl).toHaveBeenCalledWith('/sign-in');
    },
  );

  it('should wipe what is kept on the device before it asks who is here', async () => {
    const forget = vi.spyOn(TestBed.inject(DeviceOwner), 'forget');

    fail('/api/passkeys');
    await settle();

    expect(forget).toHaveBeenCalledOnce();
    expect(forget.mock.invocationCallOrder[0]!).toBeLessThan(refresh.mock.invocationCallOrder[0]!);
  });

  it('should handle several refusals at once a single time', async () => {
    fail('/api/store');
    fail('/api/passkeys');
    await settle();

    expect(refresh).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledOnce();
  });

  it('should handle a later refusal again after a refresh that failed', async () => {
    refresh.mockRejectedValueOnce(new Error('lost'));
    fail('/api/store');
    await settle();
    fail('/api/store');
    await settle();

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('should handle a later refusal again', async () => {
    fail('/api/store');
    await settle();
    fail('/api/store');
    await settle();

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a passkey sign-in', '/api/login/webauthn', 401],
    ['a sign-out', '/api/logout', 401],
    ['another failure', '/api/store', 500],
    ['another origin', 'https://example.org/api', 401],
  ])('should leave %s alone', async (_, url, code) => {
    fail(url, code);
    await settle();

    expect(refresh).not.toHaveBeenCalled();
  });

  it.each<SessionStatus>(['signed-out', 'enrolling', 'unreachable', 'loading'])(
    'should leave a %s session alone',
    async (closed) => {
      status.set(closed);

      fail('/api/recovery');
      await settle();

      expect(refresh).not.toHaveBeenCalled();
    },
  );
});
