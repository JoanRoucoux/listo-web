import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { vi } from 'vitest';

import { Platform } from '@core/platform/platform';
import { SessionStore } from '@core/session/session-store';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';

import { WelcomeStore } from './welcome-store';

describe('WelcomeStore', () => {
  let api: FakeApi;

  beforeEach(() => {
    api = fakeApi();
    TestBed.configureTestingModule({
      providers: [
        WelcomeStore,
        provideHttpClient(),
        { provide: Platform, useValue: {} },
        { provide: SessionStore, useValue: {} },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should create the household once', async () => {
    api.hold('POST /api/household');
    const store = TestBed.inject(WelcomeStore);
    const creation = { name: 'Maison', storeName: 'Lidl', aisles: ['fresh' as const] };
    void store.create(creation);

    await store.create(creation);

    expect(api.routes()).toEqual(['POST /api/household']);
  });

  it('should ask for one invitation at a time', async () => {
    api.hold('POST /api/household/invitations');
    const store = TestBed.inject(WelcomeStore);
    void store.invite();

    await store.invite();

    expect(api.routes()).toEqual(['POST /api/household/invitations']);
  });
});
