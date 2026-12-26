import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import type { ListItem } from '@core/api-client/listoAPI.schemas';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { listedRecipes } from '@core/shopping-list/listed-recipes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { TabBar } from '@core/tab-bar/tab-bar';
import { WakeLock } from '@core/wake-lock/wake-lock';

import { ListArticleSheet } from '../article-sheet/list-article-sheet';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore, type Removal } from '../feedback/list-feedback-store';
import { ListStoresSheet } from '../stores-sheet/list-stores-sheet';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListAddBar } from './add-bar/list-add-bar';
import { ListFinishDialog } from './finish-dialog/list-finish-dialog';
import { ListHeader } from './header/list-header';
import { ListLinks } from './links/list-links';
import { ListNews } from './news/list-news';
import { ListOffline } from './offline/list-offline';
import { ListPresence } from './presence/list-presence';
import { ListRecipes } from './recipes/list-recipes';
import { ListSections } from './sections/list-sections';
import { ListSplash } from './splash/list-splash';
import { ListStarters } from './starters/list-starters';
import { ListTitle } from './title/list-title';
import { ListTrolley } from './trolley/list-trolley';

const SETTLED_MS = 350;
const ROWS = 'ui-item-row:not([data-leaving]):not([data-leaving] *)';
const PARTS = { round: 'button[aria-pressed]', name: 'button:not([aria-pressed])' } as const;

type Part = keyof typeof PARTS;

@Component({
  selector: 'app-list-page',
  imports: [
    TabBar,
    ListAddBar,
    ListHeader,
    ListLinks,
    ListNews,
    ListOffline,
    ListPresence,
    ListRecipes,
    ListArticleSheet,
    ListFeedback,
    ListFinishDialog,
    ListSections,
    ListStarters,
    ListStoresSheet,
    ListTitle,
    ListSplash,
    ListUnreachable,
    ListTrolley,
  ],
  templateUrl: './list-page.html',
  host: { class: 'block h-full', '(focusin)': 'remember($event)' },
})
export class ListPage {
  #sessionStore = inject(SessionStore);
  #shoppingList = inject(ShoppingListStore);
  #feedback = inject(ListFeedbackStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);
  #wakeLock = inject(WakeLock);
  #held: { element: Element; position: number; part: Part } | undefined;
  #editedAt = 0;
  #aisleOrder: string | undefined;

  protected readonly status = this.#sessionStore.status;
  protected readonly member = this.#sessionStore.member;
  protected readonly list = this.#shoppingList.list;
  protected readonly store = this.#shoppingList.store;
  protected readonly failure = this.#shoppingList.failure;
  protected readonly sections = this.#shoppingList.sections;
  protected readonly trolley = this.#shoppingList.trolley;
  protected readonly total = this.#shoppingList.total;
  protected readonly left = this.#shoppingList.left;
  protected readonly offline = this.#shoppingList.offline;
  protected readonly shownOffline = this.#shoppingList.shownOffline;
  protected readonly pending = this.#shoppingList.pending;
  protected readonly startedAt = computed(() => this.list()?.startedAt);
  protected readonly recipes = computed(() => listedRecipes(this.list()));
  readonly #shopping = computed(() => !!this.startedAt());

  protected readonly editing = signal<ListItem | undefined>(undefined);
  protected readonly finishing = signal(false);
  protected readonly choosing = signal(false);
  protected readonly present = computed(() => (this.shownOffline() ? [] : this.trolley()));
  protected readonly empty = computed(() => this.total() === 0);
  protected readonly unreachable = computed(() => this.failure() && !this.offline());
  protected readonly muted = computed(() => !!this.editing() || this.finishing() || this.choosing());
  protected readonly freshId = signal<string | undefined>(undefined);
  protected readonly settling = signal(false);
  protected readonly shopper = computed(
    () => this.trolley().find(({ takenBy }) => takenBy && takenBy.id !== this.member()?.id)?.takenBy?.firstName,
  );

  protected readonly count = computed(() => (this.list() ? { total: this.total(), left: this.left() } : undefined));

  constructor() {
    followSession();

    effect((onCleanup) => {
      if (this.#shopping()) {
        onCleanup(untracked(() => this.#wakeLock.hold()));
      }
    });

    afterRenderEffect(() => {
      this.list();
      const order = this.store()?.aisles.join();
      const reordered = order !== this.#aisleOrder;
      this.#aisleOrder = order;
      const held = this.#held;
      if (!held) {
        return;
      }
      if (!held.element.isConnected) {
        this.#held = undefined;
        this.#focusRow(held.position, held.part);
      } else if (reordered) {
        this.#refocusMoved(held.element as HTMLElement);
      }
    });
  }

  protected async reload(): Promise<void> {
    await this.#shoppingList.load();
    this.refocus(0);
  }

  protected edit(item: ListItem): void {
    this.#editedAt = this.#position(item);
    this.editing.set(item);
  }

  protected closeSheet(): void {
    this.editing.set(undefined);
    this.refocus(this.#editedAt, 'name');
  }

  protected closeFinishing(): void {
    this.finishing.set(false);
    this.refocus(0);
  }

  protected started(): void {
    this.settling.set(true);
    setTimeout(() => this.settling.set(false), SETTLED_MS);
    this.refocus(0);
  }

  protected refocus(position: number, part: Part = 'round'): void {
    if (this.#destroyRef.destroyed) {
      return;
    }
    afterNextRender(() => this.#focusRow(position, part), { injector: this.#injector });
  }

  protected remember({ target }: FocusEvent): void {
    const element = target as Element;
    const row = element.closest('ui-item-row, [ui-sticker]');
    const rows = [...this.#element.nativeElement.querySelectorAll(ROWS)];
    const part: Part = element.matches(PARTS.name) && !element.matches('[ui-sticker]') ? 'name' : 'round';
    this.#held = row ? { element, part, position: Math.max(0, rows.indexOf(row)) } : undefined;
  }

  protected take(item: ListItem): void {
    const position = this.#position(item);
    this.freshId.set(item.id);
    this.#shoppingList.take(item.id, true);
    this.refocus(position);
  }

  protected putBack(item: ListItem): void {
    this.#shoppingList.take(item.id, false);
    this.refocus(0);
  }

  protected removedFromSheet(removal: Removal): void {
    this.#feedback.itemRemoved(removal);
  }

  #refocusMoved(element: HTMLElement): void {
    if (element.ownerDocument.activeElement === element.ownerDocument.body) {
      element.focus({ preventScroll: true });
    }
  }

  #focusRow(position: number, part: Part): void {
    const host = this.#element.nativeElement;
    if (host.ownerDocument.activeElement === host.ownerDocument.body) {
      const rows = host.querySelectorAll<HTMLElement>(ROWS);
      const row = rows[Math.max(0, Math.min(position, rows.length - 1))];
      (row?.querySelector<HTMLElement>(PARTS[part]) ?? host.querySelector('h1')!).focus({ preventScroll: true });
    }
  }

  #position(item: ListItem): number {
    return this.sections()
      .flatMap(({ items }) => items)
      .findIndex(({ id }) => id === item.id);
  }
}
