import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Platform } from '@core/platform/platform';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony } from '@core/webauthn/passkey-ceremony';

import { fakeApi } from '@shared/testing/fake-api';

import { AccountStore } from './account-store';
import { AccountDeleteDialogStore } from './delete-dialog/account-delete-dialog-store';
import { AccountInviteDialogStore } from './invite-dialog/account-invite-dialog-store';
import { AccountPasskeysStore } from './passkeys/account-passkeys-store';

describe('account stores', () => {
  const never = (): Promise<never> => new Promise(() => undefined);
  const signOut = vi.fn(never);
  const register = vi.fn(never);

  beforeEach(() => {
    signOut.mockClear();
    register.mockClear();
    TestBed.configureTestingModule({
      providers: [
        AccountStore,
        AccountDeleteDialogStore,
        AccountInviteDialogStore,
        AccountPasskeysStore,
        provideHttpClient(),
        { provide: PasskeyCeremony, useValue: { register, isSupported: () => true } },
        { provide: DeviceLabel, useValue: { for: (name: string) => name } },
        { provide: Platform, useValue: {} },
        {
          provide: SessionStore,
          useValue: { signOut, member: () => undefined, household: () => undefined, unanswered: () => false },
        },
      ],
    });
    fakeApi().hold('DELETE /api/passkeys/k1');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should read and add nothing until the session is confirmed', async () => {
    const api = fakeApi();
    for (const route of ['GET /api/household/members', 'GET /api/stores', 'GET /api/passkeys']) {
      api.on(route, { body: [] });
    }
    TestBed.inject(DeviceOwner).doubted.set(true);
    TestBed.inject(AccountStore);
    const passkeys = TestBed.inject(AccountPasskeysStore);
    TestBed.tick();

    await passkeys.add();

    expect(api.routes()).toEqual([]);
    expect(register).not.toHaveBeenCalled();
    expect(passkeys.addError()).toBe('failed');
    TestBed.inject(DeviceOwner).doubted.set(false);
    TestBed.tick();
    await vi.waitFor(() => expect(api.routes()).toHaveLength(3));
  });

  it('should ignore a second sign-out', async () => {
    const store = TestBed.inject(AccountStore);
    void store.signOut();

    await expect(store.signOut()).resolves.toBe(false);
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('should ignore a second deletion', async () => {
    const store = TestBed.inject(AccountDeleteDialogStore);
    void store.remove('k1');

    await expect(store.remove('k1')).resolves.toBe(false);
  });

  it('should ignore a second passkey or code request', async () => {
    const store = TestBed.inject(AccountPasskeysStore);
    void store.add();
    void store.replaceCode();

    await store.add();
    await store.replaceCode();

    expect(register).toHaveBeenCalledOnce();
  });

  it('should ask for one invitation at a time', async () => {
    const api = fakeApi();
    api.hold('POST /api/household/invitations');
    const store = TestBed.inject(AccountInviteDialogStore);
    void store.create();

    await store.create();

    expect(api.routes()).toEqual(['POST /api/household/invitations']);
  });
});
