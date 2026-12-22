import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { SignInStore } from './sign-in-store';

describe('SignInStore', () => {
  it('should ignore a second sign-in while one is running', async () => {
    const authenticate = vi.fn(() => new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        SignInStore,
        { provide: PasskeyCeremony, useValue: { authenticate, isSupported: () => true } },
        { provide: SessionStore, useValue: {} },
      ],
    });
    const store = TestBed.inject(SignInStore);

    void store.signIn();

    await expect(store.signIn()).resolves.toBeUndefined();
    expect(authenticate).toHaveBeenCalledOnce();
  });
});
