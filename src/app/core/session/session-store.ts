import { DOCUMENT } from '@angular/common';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, type Signal, computed, inject, linkedSignal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import { SessionService } from '@core/api-client/session/session.service';
import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';

export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'unreachable';

const TIMEOUT_MS = 10_000;

@Injectable({
  providedIn: 'root',
})
export class SessionStore {
  #sessionService = inject(SessionService);
  #document = inject(DOCUMENT);

  #session = rxResource({
    stream: () =>
      this.#sessionService.getSession({ context: new HttpContext().set(IS_PROBE, true), timeout: TIMEOUT_MS }),
  });

  readonly #answer: Signal<SessionStatus> = computed(() => {
    if (this.#session.isLoading()) {
      return 'loading';
    }
    const error: unknown = this.#session.error();
    if (!error) {
      return 'signed-in';
    }
    return error instanceof HttpErrorResponse && error.status === 401 ? 'signed-out' : 'unreachable';
  });

  readonly status: Signal<SessionStatus> = linkedSignal<SessionStatus, SessionStatus>({
    source: this.#answer,
    computation: (answer, previous) => (answer === 'loading' ? (previous?.value ?? answer) : answer),
  }).asReadonly();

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
}
