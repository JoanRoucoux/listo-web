import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, type Signal, computed, inject, linkedSignal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom, fromEvent } from 'rxjs';

import type {
  Household,
  Session,
  SessionEnrolment,
  SessionMember,
  SessionState,
} from '@core/api-client/listoAPI.schemas';
import { SessionService } from '@core/api-client/session/session.service';
import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';

import { environment } from '@environments/environment';

export type SessionStatus = SessionState | 'loading' | 'signed-out' | 'unreachable';

const TIMEOUT_MS = 10_000;

@Injectable({
  providedIn: 'root',
})
export class SessionStore {
  #sessionService = inject(SessionService);
  #http = inject(HttpClient);
  #document = inject(DOCUMENT);
  #injector = inject(Injector);

  #session = rxResource({
    stream: () =>
      this.#sessionService.getSession({ context: new HttpContext().set(IS_PROBE, true), timeout: TIMEOUT_MS }),
  });

  readonly #current: Signal<Session | undefined> = computed(() =>
    this.#session.hasValue() ? this.#session.value() : undefined,
  );

  readonly #answer: Signal<SessionStatus> = computed(() => {
    if (this.#session.isLoading()) {
      return 'loading';
    }
    const error: unknown = this.#session.error();
    if (!error) {
      return this.#current()?.state ?? 'unreachable';
    }
    return error instanceof HttpErrorResponse && error.status === 401 ? 'signed-out' : 'unreachable';
  });

  readonly status: Signal<SessionStatus> = linkedSignal<SessionStatus, SessionStatus>({
    source: this.#answer,
    computation: (answer, previous) => (answer === 'loading' ? (previous?.value ?? answer) : answer),
  }).asReadonly();

  readonly member: Signal<SessionMember | undefined> = computed(() => this.#current()?.member);
  readonly household: Signal<Household | undefined> = computed(() => this.#current()?.household);
  readonly enrolment: Signal<SessionEnrolment | undefined> = computed(() => this.#current()?.enrolment);

  constructor() {
    fromEvent(this.#document, 'visibilitychange')
      .pipe(
        filter(() => this.#document.visibilityState === 'visible' && this.status() === 'unreachable'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.reload());
  }

  reload(): void {
    this.#session.reload();
  }

  settled(): Promise<SessionStatus> {
    return firstValueFrom(
      toObservable(this.#answer, { injector: this.#injector }).pipe(filter((answer) => answer !== 'loading')),
    );
  }

  refresh(): Promise<SessionStatus> {
    this.reload();
    return this.settled();
  }

  async signOut(): Promise<boolean> {
    let refusal = await this.#logout();

    if (refusal === 403) {
      if ((await this.refresh()) === 'signed-out') {
        return true;
      }
      refusal = await this.#logout();
    }
    if (refusal !== undefined && refusal !== 401) {
      return false;
    }
    await this.refresh();
    return true;
  }

  async #logout(): Promise<number | undefined> {
    try {
      await firstValueFrom(this.#http.post(`${environment.apiBaseUrl}/logout`, null));
      return undefined;
    } catch (error) {
      return (error as HttpErrorResponse).status;
    }
  }
}
