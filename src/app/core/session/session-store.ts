import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, type Signal, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { SessionService } from '@core/api-client/session/session.service';
import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';

export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'unreachable';

const TIMEOUT_MS = 10_000;

@Injectable({
  providedIn: 'root',
})
export class SessionStore {
  #sessionService = inject(SessionService);

  #session = rxResource({
    stream: () =>
      this.#sessionService.getSession({ context: new HttpContext().set(IS_PROBE, true), timeout: TIMEOUT_MS }),
  });

  readonly status: Signal<SessionStatus> = computed(() => {
    if (this.#session.isLoading()) {
      return 'loading';
    }
    const error: unknown = this.#session.error();
    if (!error) {
      return 'signed-in';
    }
    return error instanceof HttpErrorResponse && error.status === 401 ? 'signed-out' : 'unreachable';
  });

  reload(): void {
    this.#session.reload();
  }
}
