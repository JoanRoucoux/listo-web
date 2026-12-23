import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subject, fromEvent } from 'rxjs';

import type { ListEvent } from '@core/api-client/listoAPI.schemas';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

import { environment } from '@environments/environment';

import { delayOf } from './retry-delays';

export type StreamSignal = { kind: 'opened' } | { kind: 'refused' } | { kind: 'message'; event: ListEvent };

const URL = `${environment.apiBaseUrl}/list/events?ngsw-bypass=true`;
const SILENCE_MS = 60_000;
const CLOSED = 2;

@Injectable({ providedIn: 'root' })
export class ListEvents {
  #sessionStore = inject(SessionStore);
  #document = inject(DOCUMENT);
  #owner = inject(DeviceOwner);

  readonly #signals = new Subject<StreamSignal>();
  readonly #visible = signal(this.#document.visibilityState === 'visible');
  readonly #wanted = computed(
    () => this.#sessionStore.status() === 'ready' && !this.#owner.doubted() && this.#visible(),
  );

  #source: EventSource | undefined;
  #silence: ReturnType<typeof setTimeout> | undefined;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #refusals = 0;

  readonly signals = this.#signals.asObservable();

  constructor() {
    fromEvent(this.#document, 'visibilitychange')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.#visible.set(this.#document.visibilityState === 'visible'));

    fromEvent(this.#document.defaultView!, 'online')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.#reopen());

    effect((onCleanup) => {
      if (this.#wanted() && typeof EventSource !== 'undefined') {
        untracked(() => this.#open());
        onCleanup(() => {
          this.#close();
          this.#source = undefined;
        });
      }
    });
  }

  #open(): void {
    const source = new EventSource(URL);
    this.#source = source;
    source.onopen = (): void => {
      this.#refusals = 0;
      this.#heard();
      this.#signals.next({ kind: 'opened' });
    };
    source.onmessage = ({ data }: MessageEvent<string>): void => {
      this.#heard();
      this.#signals.next({ kind: 'message', event: JSON.parse(data) as ListEvent });
    };
    source.addEventListener('ping', () => this.#heard());
    source.onerror = (): void => {
      if (source.readyState === CLOSED) {
        this.#refused();
      }
    };
    this.#heard();
  }

  #heard(): void {
    clearTimeout(this.#silence);
    this.#silence = setTimeout(() => this.#reopen(), SILENCE_MS);
  }

  #reopen(): void {
    if (this.#source) {
      this.#close();
      this.#open();
    }
  }

  #refused(): void {
    this.#close();
    this.#refusals += 1;
    this.#retry = setTimeout(() => this.#open(), delayOf(this.#refusals));
    this.#signals.next({ kind: 'refused' });
  }

  #close(): void {
    clearTimeout(this.#silence);
    clearTimeout(this.#retry);
    this.#source?.close();
  }
}
