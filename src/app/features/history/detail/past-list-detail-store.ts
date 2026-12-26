import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { filter, fromEvent, merge } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import { ErrorCode } from '@core/api-client/listoAPI.schemas';
import { problemCode } from '@core/api-problem/problem-code';
import { Today } from '@core/menu/today';
import { NotebookStore } from '@core/notebook/notebook-store';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { DeviceOwner } from '@core/storage/device-owner';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class PastListDetailStore {
  #listService = inject(ListService);
  #owner = inject(DeviceOwner);
  #notebook = inject(NotebookStore);
  #session = inject(SessionStore);
  #document = inject(DOCUMENT);

  readonly #listId = inject(ActivatedRoute).snapshot.paramMap.get('listId')!;
  readonly #recap = rxResource({
    params: () => (this.#owner.doubted() ? undefined : this.#listId),
    stream: ({ params }) => this.#listService.getRecap(params, REQUEST),
  });

  readonly recap = computed(() => (this.#recap.hasValue() ? this.#recap.value() : undefined));
  readonly gone = computed(() => {
    const error = this.#recap.error();
    return (
      problemCode(error) === ErrorCode['list-not-found'] ||
      (error instanceof HttpErrorResponse && error.status === HttpStatusCode.BadRequest)
    );
  });
  readonly failed = computed(() => !!this.#recap.error() || this.#owner.doubted());
  readonly notebook = this.#notebook.notebook;
  readonly stores = inject(ShoppingListStore).stores;
  readonly offline = computed(() => this.failed() && !this.#document.defaultView!.navigator.onLine);
  readonly today = inject(Today).day;

  constructor() {
    merge(
      fromEvent(this.#document.defaultView!, 'online'),
      inject(ListEvents).signals.pipe(filter(({ kind }) => kind === 'opened')),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.#recap.error()) {
          this.#recap.reload();
        }
      });
  }

  loadNotebook(): void {
    this.#notebook.load();
  }

  reload(): void {
    if (this.#owner.doubted()) {
      this.#session.reload();
    } else {
      this.#recap.reload();
    }
  }
}
