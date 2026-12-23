import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { type SessionStatus, SessionStore } from '@core/session/session-store';

import { fakeApi } from '@shared/testing/fake-api';

import { CurrentStore, STORE_KEY } from './current-store';
import { provideCurrentStore } from './current-store-provider';

describe('CurrentStore, with no list on screen', () => {
  const status = signal<SessionStatus>('loading');

  const start = (first: SessionStatus): void => {
    status.set(first);
    localStorage.setItem(STORE_KEY, 'b');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideCurrentStore(), { provide: SessionStore, useValue: { status } }],
    });
    TestBed.tick();
  };

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('should drop the chosen store when the first answer is that nobody is signed in', () => {
    start('signed-out');

    expect(localStorage.getItem(STORE_KEY)).toBeNull();
  });

  it.each(['loading', 'unreachable', 'ready'] as const)('should keep the chosen store while %s', (first) => {
    start(first);

    expect(localStorage.getItem(STORE_KEY)).toBe('b');
  });

  it('should drop it when the member signs out, having sent nothing by itself', () => {
    const api = fakeApi();
    start('ready');
    expect(api.calls).toEqual([]);

    status.set('signed-out');
    TestBed.tick();

    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    expect(TestBed.inject(CurrentStore).id()).toBeUndefined();
  });
});
