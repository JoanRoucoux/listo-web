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
import { UiCheck } from '@joanroucoux/listo-ui/check';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { TranslocoPipe } from '@jsverse/transloco';

import type { Aisle } from '@core/api-client/listoAPI.schemas';
import { EVERY_AISLE, aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { followSession } from '@core/session/follow-session';

import { ACCOUNT_PATHS } from '@features/account/contract/account-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';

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
    RouterLink,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiCard,
    UiCheck,
    UiIconButton,
    UiListRow,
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

  #fromAccount = inject(Router).currentNavigation()?.previousNavigation?.finalUrl?.toString() === ACCOUNT_PATHS.home;

  protected readonly backPath = this.#fromAccount ? ACCOUNT_PATHS.home : LIST_PATHS.home;
  protected readonly backLabel = this.#fromAccount ? 'list.aisles.backToAccount' : 'list.aisles.backToList';
  protected readonly name = this.#store.name;
  protected readonly failed = this.#store.failed;
  protected readonly unreachable = this.#store.unreachable;
  protected readonly only = this.#store.only;
  protected readonly left = this.#store.left;
  protected readonly storeId = this.#store.storeId;
  protected readonly renaming = signal(false);
  protected readonly removing = signal(false);
  protected readonly moved = signal<{ name: string; position: number; count: number } | undefined>(undefined);

  protected readonly rows = computed(() => {
    const aisles = this.#store.aisles();
    return aisles.map((id, index) => ({
      id,
      name: aisleName(id),
      tone: aisleTone(id),
      only: aisles.length === 1,
      first: index === 0,
      last: index === aisles.length - 1,
    }));
  });
  protected readonly others = computed(() => {
    const aisles = this.#store.aisles();
    return aisles.length
      ? EVERY_AISLE.filter((id) => !aisles.includes(id)).map((id) => ({ id, name: aisleName(id) }))
      : [];
  });

  constructor() {
    followSession();
    effect(() => {
      if (this.#store.gone() && !this.removing()) {
        untracked(() => this.#leave(LIST_PATHS.home));
      }
    });
  }

  protected removed(): void {
    this.#leave(this.backPath);
    this.#store.forget();
  }

  #leave(path: string): void {
    void this.#router.navigateByUrl(path, { replaceUrl: true });
  }

  protected async reload(): Promise<void> {
    await this.#store.load();
    this.#element.nativeElement.querySelector('h1')?.focus();
  }

  protected add(aisle: Aisle): void {
    this.#store.order([...this.#store.aisles(), aisle]);
    this.#focus(aisle, 'check');
  }

  protected drop(aisle: Aisle): void {
    this.#store.order(this.#store.aisles().filter((other) => other !== aisle));
    this.#focus(this.#store.aisles()[0]!, 'check');
  }

  protected move(aisle: Aisle, step: -1 | 1): void {
    const next = [...this.#store.aisles()];
    const from = next.indexOf(aisle);
    next.splice(from, 1);
    next.splice(from + step, 0, aisle);
    this.#store.order(next);

    const position = from + step + 1;
    const atEnd = position === (step < 0 ? 1 : next.length);
    this.moved.set({ name: aisleName(aisle), position, count: next.length });
    this.#focus(aisle, step < 0 === atEnd ? 'down' : 'up');
    this.#arrive(aisle);
  }

  protected settled(event: Event): void {
    (event.target as Element).classList.remove('rise');
  }

  #arrive(aisle: Aisle): void {
    afterNextRender(
      () => {
        const row = this.#element.nativeElement.querySelector<HTMLElement>(`[data-row="${aisle}"]`)!;
        row.classList.remove('rise');
        void row.offsetWidth;
        row.classList.add('rise');
      },
      { injector: this.#injector },
    );
  }

  #focus(aisle: Aisle, control: 'check' | 'up' | 'down'): void {
    afterNextRender(
      () => this.#element.nativeElement.querySelector<HTMLElement>(`[data-control="${aisle}:${control}"]`)?.focus(),
      { injector: this.#injector },
    );
  }
}
