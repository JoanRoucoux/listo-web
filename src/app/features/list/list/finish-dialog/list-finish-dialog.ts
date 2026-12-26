import { Component, computed, effect, inject, output, signal, untracked } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiAvatar } from '@joanroucoux/listo-ui/avatar';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { UiRecipePill } from '@joanroucoux/listo-ui/recipe-pill';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { UpdateHoldDirective } from '@core/pwa/update-hold-directive';
import { SessionStore } from '@core/session/session-store';

import { ListFinishDialogStore } from './list-finish-dialog-store';

@Component({
  selector: 'app-list-finish-dialog',
  imports: [
    TranslocoPipe,
    UiAlert,
    UiAvatar,
    UiButton,
    UiCard,
    UiItemRow,
    UiRecipePill,
    UiSheet,
    UiSheetActions,
    UiTag,
    UpdateHoldDirective,
  ],
  providers: [ListFinishDialogStore],
  templateUrl: './list-finish-dialog.html',
  host: { class: 'contents' },
})
export class ListFinishDialog {
  #store = inject(ListFinishDialogStore);
  #sessionStore = inject(SessionStore);
  #translocoService = inject(TranslocoService);

  readonly closed = output<void>();
  readonly finished = output<string>();

  #listId = this.#store.list()!.id;
  readonly #forgotten = signal<ReadonlySet<string>>(new Set());

  protected readonly pending = this.#store.pending;
  protected readonly failed = this.#store.failed;
  protected readonly offline = this.#store.offline;
  protected readonly takenCount = computed(() => this.#store.trolley().length);

  protected readonly takers = computed(() => {
    const me = this.#sessionStore.member()?.id;
    const takers = this.#store.trolley().map(({ takenBy }) => takenBy!);
    const others = new Map(takers.filter(({ id }) => id !== me).map((taker) => [taker.id, taker.firstName]));
    const mine = takers.some(({ id }) => id === me);

    return [
      ...[...others.values()].map((name) => ({ name, label: name, self: false })),
      ...(mine
        ? [
            {
              name: this.#sessionStore.member()!.firstName,
              label: this.#translocoService.translate('list.finish.you'),
              self: true,
            },
          ]
        : []),
    ];
  });

  protected readonly takerNames = computed(() => {
    const names = this.takers().map(({ label }) => label);
    const last = names.pop();
    return names.length ? this.#translocoService.translate('list.finish.and', { first: names.join(', '), last }) : last;
  });

  protected readonly rest = computed(() =>
    this.#store.sections().flatMap(({ items }) =>
      items.map((item) => ({
        id: item.id,
        name: item.name,
        tone: aisleTone(item.aisle),
        aisle: aisleName(item.aisle),
        quantity: formatQuantity(item.quantity, item.unit, item.packWord),
        kept: !this.#forgotten().has(item.id),
      })),
    ),
  );

  protected readonly leftKey = computed(() => {
    const carried = this.rest().filter(({ kept }) => kept).length;
    return {
      key: `list.finish.${carried === 0 ? 'noneLeft' : carried === 1 ? 'oneLeft' : 'left'}`,
      params: { count: carried },
    };
  });

  protected readonly recipes = computed(() =>
    this.#store.recipes().map(({ recipeId, name, total, missing }) => ({
      recipeId,
      name,
      total,
      missing: missing.length
        ? {
            key: missing.length > 2 ? 'list.recipes.missingCount' : 'list.recipes.missing',
            params: { name, items: missing.join(', '), count: missing.length },
          }
        : undefined,
    })),
  );

  constructor() {
    effect(() => {
      const current = this.#store.list()?.id;
      const stale = current !== this.#listId || this.#store.trolley().length === 0;
      if (stale && !untracked(this.pending)) {
        this.closed.emit();
      }
    });
  }

  protected toggle(itemId: string): void {
    this.#forgotten.update((current) => {
      const next = new Set(current);
      if (!next.delete(itemId)) {
        next.add(itemId);
      }
      return next;
    });
  }

  protected async confirm(): Promise<void> {
    const forgotten = this.rest()
      .filter(({ kept }) => !kept)
      .map(({ id }) => id);
    if (await this.#store.finish(this.#listId, forgotten)) {
      this.finished.emit(this.#listId);
    }
  }
}
