import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { RecoveryStore } from './recovery-store';

describe('RecoveryStore', () => {
  const never = (): Promise<never> => new Promise(() => undefined);
  const register = vi.fn(never);
  const signOut = vi.fn(never);
  const label = vi.fn((name: string) => `Mac de ${name}`);
  let api: FakeApi;

  const createStore = (): RecoveryStore => {
    TestBed.configureTestingModule({
      providers: [
        RecoveryStore,
        provideHttpClient(),
        { provide: PasskeyCeremony, useValue: { register, isSupported: () => true } },
        { provide: DeviceLabel, useValue: { for: label } },
        { provide: SessionStore, useValue: { signOut, member: () => undefined } },
      ],
    });
    return TestBed.inject(RecoveryStore);
  };

  beforeEach(() => {
    register.mockClear();
    signOut.mockClear();
    api = fakeApi();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should ignore every other action while a passkey is being created', async () => {
    const store = createStore();
    void store.create();

    await store.create();
    await store.submit('4F7K-2QMD-9XHT');
    await store.finish();

    await expect(store.leave()).resolves.toBe(false);
    expect(register).toHaveBeenCalledOnce();
    expect(label).toHaveBeenCalledWith('');
    expect(signOut).not.toHaveBeenCalled();
    expect(api.calls).toEqual([]);
  });
});
