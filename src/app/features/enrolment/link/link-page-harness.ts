import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { SessionEnrolment, SessionMember } from '@core/api-client/listoAPI.schemas';
import { PageReload } from '@core/page-reload/page-reload';
import { Platform } from '@core/platform/platform';
import { type SessionStatus, SessionStore } from '@core/session/session-store';
import { DeviceLabel } from '@core/webauthn/device-label';
import { PasskeyCeremony, type PasskeyOutcome } from '@core/webauthn/passkey-ceremony';

import { type FakeApi, fakeApi } from '@shared/testing/fake-api';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/enrolment/fr.json';
import { LinkPage } from './link-page';

export const PREVIEW = 'POST /api/enrolments/preview';
export const START = 'POST /api/enrolments';
export const COMPLETION = 'POST /api/enrolments/completion';
export const UNUSABLE = { status: 422, body: { code: 'enrolment-link-unusable' } };
export const OFFLINE_TEXT = 'Listo ne répond pas. Réessayez dans un instant.';

export const linkPageHarness = (): LinkPageHarness => new LinkPageHarness();

export class LinkPageHarness {
  readonly register = vi.fn<(label: string) => Promise<PasskeyOutcome>>().mockResolvedValue('ok');
  readonly authenticate = vi.fn<() => Promise<PasskeyOutcome>>().mockResolvedValue('ok');
  readonly refresh = vi.fn<() => Promise<SessionStatus>>().mockResolvedValue('ready');
  readonly signOut = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  readonly copy = vi.fn<(text: string) => Promise<boolean>>().mockResolvedValue(true);
  readonly enrolment = signal<SessionEnrolment | undefined>(undefined);
  readonly status = signal<SessionStatus>('signed-out');
  readonly member = signal<SessionMember | undefined>({ id: 'm1', firstName: 'Sam' });
  readonly api: FakeApi = fakeApi();
  readonly reload = vi.fn();
  navigate: unknown;
  iosBrowser = false;
  passkeyIcon: 'face-id' | 'key' = 'key';

  constructor() {
    this.api.on(PREVIEW, { body: { kind: 'invitation', inviterFirstName: 'Alex', householdName: 'Maison' } });
    this.api.on(START, { status: 204 });
    this.api.on(COMPLETION, { body: { code: '4F7K-2QMD-9XHT' } });
  }

  async render(fragment: string | null = 'secret', supported = true): Promise<ComponentFixture<LinkPage>> {
    const { register, authenticate, refresh, signOut, copy, enrolment, status } = this;

    const { fixture } = await render(LinkPage, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'enrolment/fr': french } })],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslocoScope('enrolment'),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
        { provide: PasskeyCeremony, useValue: { register, authenticate, isSupported: () => supported } },
        { provide: DeviceLabel, useValue: { for: (name: string) => `iPhone de ${name}` } },
        {
          provide: Platform,
          useValue: { isIosBrowser: () => this.iosBrowser, passkeyIcon: () => this.passkeyIcon, copy },
        },
        { provide: PageReload, useValue: { reload: this.reload } },
        {
          provide: SessionStore,
          useValue: { enrolment, member: this.member, status, answered: status, refresh, signOut },
        },
      ],
      configureTestBed: (testBed) => {
        this.navigate = vi.spyOn(testBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      },
    });
    return fixture;
  }

  createButton(): Promise<HTMLElement> {
    return screen.findByRole('button', { name: 'Créer ma clé d’accès' });
  }

  firstName(): Promise<HTMLElement> {
    return screen.findByRole('textbox', { name: 'Votre prénom' });
  }

  async typeName(name: string): Promise<void> {
    await userEvent.clear(await this.firstName());
    await userEvent.type(await this.firstName(), name);
  }

  async submit(name = 'Sam'): Promise<void> {
    await this.typeName(name);
    await userEvent.click(await this.createButton());
  }

  expired(): Promise<HTMLElement> {
    return screen.findByRole('heading', { name: 'Ce lien ne sert plus' });
  }

  code(): Promise<HTMLElement> {
    return screen.findByText('4F7K-2QMD-9XHT');
  }
}
