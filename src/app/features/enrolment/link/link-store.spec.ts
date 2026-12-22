import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { vi } from 'vitest';

import { Platform } from '@core/platform/platform';
import { SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { LinkStore } from './link-store';

describe('LinkStore', () => {
  const never = (): Promise<never> => new Promise(() => undefined);
  const authenticate = vi.fn(never);
  let api: FakeApi;

  const createStore = (): LinkStore => {
    TestBed.configureTestingModule({
      providers: [
        LinkStore,
        provideHttpClient(),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'secret' } } },
        { provide: PasskeyCeremony, useValue: { authenticate, register: never, isSupported: () => true } },
        { provide: DeviceLabel, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: SessionStore, useValue: { enrolment: signal(undefined) } },
      ],
    });
    return TestBed.inject(LinkStore);
  };

  beforeEach(() => {
    authenticate.mockClear();
    api = fakeApi();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should ignore every other action while one is running', async () => {
    const store = createStore();
    void store.signInInstead();

    await store.create('Sam');
    await store.finish();

    await expect(store.signInInstead()).resolves.toBeUndefined();
    expect(api.calls).toEqual([]);
    expect(authenticate).toHaveBeenCalledOnce();
  });
});
