import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, type Signal, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import { Observable, filter, firstValueFrom, fromEvent, merge } from 'rxjs';

import type {
  Household,
  Session,
  SessionEnrolment,
  SessionMember,
  SessionState,
} from '@core/api-client/listoAPI.schemas';
import { SessionService } from '@core/api-client/session/session.service';
import { IS_PROBE } from '@core/interceptors/error-handler-interceptor';
import { delayOf } from '@core/shopping-list/retry-delays';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

import { environment } from '@environments/environment';

export type SessionStatus = SessionState | 'loading' | 'signed-out' | 'unreachable';

const TIMEOUT_MS = 10_000;
const SLOW_MS = 150;

@Injectable({
  providedIn: 'root',
})
export class SessionStore {
  #sessionService = inject(SessionService);
  #http = inject(HttpClient);
  #document = inject(DOCUMENT);
  #injector = inject(Injector);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);

  #attempts = 0;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #recalled: Session | undefined;

  readonly #asking = signal(true);
  readonly #failed = signal(false);

  #session = rxResource({ stream: () => this.#ask() });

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

  readonly answered: Signal<SessionStatus> = computed(() => (this.#owner.doubted() ? 'unreachable' : this.status()));

  readonly unanswered: Signal<boolean> = computed(() => this.#owner.doubted() && this.#failed());

  constructor() {
    merge(
      fromEvent(this.#document, 'visibilitychange').pipe(filter(() => this.#document.visibilityState === 'visible')),
      fromEvent(this.#document.defaultView!, 'online'),
    )
      .pipe(
        filter(() => this.status() === 'unreachable' || this.#doubted()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.reload());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.#retry));
  }

  reload(): void {
    if (this.#session.reload()) {
      this.#asking.set(true);
    }
  }

  settled(): Promise<SessionStatus> {
    return this.#first(this.#answer);
  }

  confirmed(): Promise<SessionStatus> {
    const real = computed(() => (this.#asking() ? 'loading' : this.#answer()));
    return this.#first(real).then((answer) => (this.#doubted() ? 'unreachable' : answer));
  }

  refresh(): Promise<SessionStatus> {
    this.reload();
    return this.confirmed();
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
    await this.#owner.forget();
    await this.refresh();
    return true;
  }

  #first(answer: Signal<SessionStatus>): Promise<SessionStatus> {
    return firstValueFrom(
      toObservable(answer, { injector: this.#injector }).pipe(filter((status) => status !== 'loading')),
    );
  }

  #doubted(): boolean {
    return this.#owner.doubted();
  }

  #ask(): Observable<Session> {
    return new Observable<Session>((subscriber) => {
      let kept: Session | undefined;
      let read = false;
      let slow = false;
      let failure: { error: unknown } | undefined;

      const answerFromKept = (): void => {
        if (kept) {
          this.#recalled = kept;
          this.#owner.recall({ member: kept.member!, household: kept.household });
          subscriber.next(kept);
        }
      };
      const settle = (): void => {
        if (subscriber.closed) {
          return;
        }
        if (!failure) {
          if (slow) {
            answerFromKept();
          }
        } else if (kept) {
          answerFromKept();
          subscriber.complete();
          this.#askLater();
        } else if (read) {
          subscriber.error(failure.error);
        }
      };
      const patience = setTimeout(() => {
        slow = true;
        settle();
      }, SLOW_MS);

      void this.#storage.session().then((found) => {
        const remembered = this.#doubted() ? this.#recalled : undefined;
        kept = found ? { state: 'ready', ...found } : remembered;
        read = true;
        settle();
      });

      const request = this.#sessionService
        .getSession({ context: new HttpContext().set(IS_PROBE, true), timeout: TIMEOUT_MS })
        .subscribe({
          next: (session) => {
            this.#asking.set(false);
            this.#failed.set(false);
            this.#learn(session);
            subscriber.next(session);
            subscriber.complete();
          },
          error: (error: unknown) => {
            this.#asking.set(false);
            if (error instanceof HttpErrorResponse && error.status === 401) {
              this.#attempts = 0;
              void this.#owner.forget();
              subscriber.error(error);
              return;
            }
            this.#failed.set(true);
            failure = { error };
            settle();
          },
        });

      return () => {
        clearTimeout(patience);
        request.unsubscribe();
      };
    });
  }

  #learn({ state, member, household }: Session): void {
    this.#attempts = 0;
    if (state === 'ready') {
      this.#owner.claim({ member: member!, household });
    } else if (state === 'enrolling' || state === 'without-household') {
      void this.#owner.forget();
    }
  }

  #askLater(): void {
    clearTimeout(this.#retry);
    this.#attempts += 1;
    this.#retry = setTimeout(() => {
      if (this.#document.visibilityState === 'visible' && this.#doubted()) {
        this.reload();
      }
    }, delayOf(this.#attempts));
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
