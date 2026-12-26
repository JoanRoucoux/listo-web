import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiSortHandle } from '@joanroucoux/listo-ui/sort-handle';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { EVERY_AISLE, aisleName, namedAisle } from '@core/catalogue/aisle-tones';
import { followSession } from '@core/session/follow-session';
import { AislesLater } from '@core/shopping-list/aisles-later';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';
import { PickPill } from '@shared/pick-pill/pick-pill';

import { LIST_PATHS } from '../contract/list-paths';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListDeleteStoreDialog } from './delete-dialog/list-delete-store-dialog';
import { ListStoreStore } from './list-store-store';
import { ListRenameStoreDialog } from './rename-dialog/list-rename-store-dialog';

@Component({
  selector: 'app-list-store-page',
  imports: [
    HeadingFocus,
    ListDeleteStoreDialog,
    ListRenameStoreDialog,
    ListUnreachable,
    PickPill,
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiCard,
    UiIconButton,
    UiSortHandle,
  ],
  providers: [ListStoreStore],
  templateUrl: './list-store-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-9' },
})
export class ListStorePage {
  #store = inject(ListStoreStore);
  #router = inject(Router);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #aislesLater = inject(AislesLater);

  protected readonly listPath = LIST_PATHS.home;
  protected readonly name = this.#store.name;
  protected readonly failed = this.#store.failed;
  protected readonly unreachable = this.#store.unreachable;
  protected readonly only = this.#store.only;
  protected readonly left = this.#store.left;
  protected readonly storeId = this.#store.storeId;
  protected readonly renaming = signal(false);
  protected readonly removing = signal(false);
  protected readonly moved = signal<{ name: string; position: number; count: number } | undefined>(undefined);

  protected readonly rows = computed(() => this.#store.aisles().map(namedAisle));
  protected readonly others = computed(() => {
    const aisles = this.#store.aisles();
    return aisles.length ? EVERY_AISLE.filter((id) => !aisles.includes(id)).map(namedAisle) : [];
  });

  constructor() {
    followSession();
    if (this.#aislesLater.store() === this.storeId) {
      this.#aislesLater.forget();
    }
    effect(() => {
      if (this.#store.gone() && !this.removing()) {
        untracked(() => this.#leave());
      }
    });
  }

  protected removed(): void {
    this.#leave();
    this.#store.forget();
  }

  #leave(): void {
    void this.#router.navigateByUrl(this.listPath, { replaceUrl: true });
  }

  protected async reload(): Promise<void> {
    await this.#store.load();
    this.#element.nativeElement.querySelector('h1')?.focus();
  }

  protected add(aisle: Aisle): void {
    this.#store.order([...this.#store.aisles(), aisle]);
    this.#focus(aisle);
    this.#arrive(aisle);
  }

  protected drop(aisle: Aisle): void {
    this.#store.order(this.#store.aisles().filter((other) => other !== aisle));
    this.#focus(this.#store.aisles()[0]!);
  }

  protected move(aisle: Aisle, by: number): void {
    const next = [...this.#store.aisles()];
    const from = next.indexOf(aisle);
    next.splice(from, 1);
    next.splice(from + by, 0, aisle);
    this.#store.order(next);
    this.moved.set({ name: aisleName(aisle), position: next.indexOf(aisle) + 1, count: next.length });
  }

  protected settled(event: Event): void {
    (event.target as Element).classList.remove('rise');
  }

  #arrive(aisle: Aisle): void {
    afterNextRender(
      () => {
        const row = this.#element.nativeElement.querySelector<HTMLElement>(`[data-row="${aisle}"]`)!;
        row.classList.add('rise');
      },
      { injector: this.#injector },
    );
  }

  #focus(aisle: Aisle): void {
    afterNextRender(
      () => this.#element.nativeElement.querySelector<HTMLElement>(`[data-control="${aisle}:drop"]`)?.focus(),
      { injector: this.#injector },
    );
  }
}
