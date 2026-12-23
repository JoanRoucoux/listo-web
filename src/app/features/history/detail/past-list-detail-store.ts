import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { filter, fromEvent, merge } from 'rxjs';

import { ListService } from '@core/api-client/list/list.service';
import { ErrorCode } from '@core/api-client/listoAPI.schemas';
import { problemCode } from '@core/api-problem/problem-code';
import { Today } from '@core/menu/today';
import { NotebookStore } from '@core/notebook/notebook-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { DeviceOwner } from '@core/storage/device-owner';

const REQUEST = { timeout: 10_000 };

@Injectable()
export class PastListDetailStore {
  #listService = inject(ListService);
  #owner = inject(DeviceOwner);
  #notebook = inject(NotebookStore);
  #document = inject(DOCUMENT);

  readonly #listId = inject(ActivatedRoute).snapshot.paramMap.get('listId')!;
  readonly #recap = rxResource({
    params: () => (this.#owner.doubted() ? undefined : this.#listId),
    stream: ({ params }) => this.#listService.getRecap(params, REQUEST),
  });

  readonly recap = computed(() => (this.#recap.hasValue() ? this.#recap.value() : undefined));
  readonly gone = computed(() => problemCode(this.#recap.error()) === ErrorCode['list-not-found']);
  readonly failed = computed(() => !!this.#recap.error() || this.#owner.doubted());
  readonly notebook = this.#notebook.notebook;
  readonly offline = computed(() => !!this.#recap.error() && !this.#document.defaultView!.navigator.onLine);
  readonly today = inject(Today).day;

  constructor() {
    this.#notebook.load();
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

  reload(): void {
    this.#recap.reload();
  }
}
