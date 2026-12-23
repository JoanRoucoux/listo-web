import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { sessionGuard } from './session-guard';
import { type SessionStatus, SessionStore } from './session-store';

@Component({ template: '' })
class Screen {}

describe('sessionGuard', () => {
  const enrolment = signal<{ kind: string; passkeyCreated: boolean } | undefined>(undefined);
  let status: SessionStatus;

  const visit = async (current: SessionStatus, url: string): Promise<string> => {
    status = current;
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: SessionStore, useValue: { enrolment, settled: () => Promise.resolve(status) } },
        provideRouter([
          { path: 'guarded', component: Screen, canMatch: [sessionGuard((value) => value === 'ready')] },
          { path: '**', component: Screen },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    return TestBed.inject(Router).url;
  };

  beforeEach(() => enrolment.set(undefined));

  it('should open the screen to the states it accepts', async () => {
    await expect(visit('ready', '/guarded')).resolves.toBe('/guarded');
  });

  it.each<[SessionStatus, string]>([
    ['signed-out', '/sign-in'],
    ['without-household', '/welcome'],
    ['unreachable', '/'],
  ])('should send a %s session to %s', async (current, expected) => {
    await expect(visit(current, '/guarded')).resolves.toBe(expected);
  });

  it('should wait for a real answer where the screen needs one', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: SessionStore,
          useValue: {
            enrolment,
            settled: () => Promise.resolve('ready'),
            confirmed: () => Promise.resolve('signed-out'),
          },
        },
        provideRouter([
          {
            path: 'i',
            component: Screen,
            canMatch: [sessionGuard((value) => value === 'signed-out', 'confirmed')],
          },
          { path: '**', component: Screen },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/i#token');

    expect(TestBed.inject(Router).url).toBe('/i#token');
  });

  it.each([
    ['founder', '/i'],
    ['invitation', '/i'],
    ['recovery', '/recovery'],
  ])('should send an enrolment by %s to %s', async (kind, expected) => {
    enrolment.set({ kind, passkeyCreated: false });

    await expect(visit('enrolling', '/guarded')).resolves.toBe(expected);
  });
});
