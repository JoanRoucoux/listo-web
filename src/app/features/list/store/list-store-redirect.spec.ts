import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { RedirectCommand, provideRouter } from '@angular/router';

import { vi } from 'vitest';

import { SessionStore } from '@core/session/session-store';

import { listApi, sessionStub, storeOverview } from '@shared/testing/list-fixtures';

import { toCurrentStore } from './list-store-redirect';

describe('toCurrentStore', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it.each([
    ['the chosen store', 's2', { body: [storeOverview('s1', 'Lidl'), storeOverview('s2', 'Marché')] }, '/stores/s2'],
    ['the oldest store', undefined, { body: [storeOverview('s1', 'Lidl')] }, '/stores/s1'],
    ['the list when the stores do not come', undefined, 'offline' as const, '/'],
  ])('should lead to %s', async (_case, chosen, reply, url) => {
    if (chosen) {
      localStorage.setItem('listo.store', chosen);
    }
    listApi([]).on('GET /api/stores', reply);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideRouter([]), { provide: SessionStore, useValue: sessionStub() }],
    });

    const answer = (await TestBed.runInInjectionContext(() => toCurrentStore({}, [], {} as never))) as RedirectCommand;

    expect(answer.redirectTo.toString()).toBe(url);
  });
});
