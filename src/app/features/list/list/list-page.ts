import { DOCUMENT } from '@angular/common';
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
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { filter, fromEvent } from 'rxjs';

import type { ListItem, Meal } from '@core/api-client/listoAPI.schemas';
import { MenuCupboard } from '@core/cupboard-sheet/menu/menu-cupboard';
import { RecipeCupboard } from '@core/cupboard-sheet/recipe/recipe-cupboard';
import { mealsToShop } from '@core/menu/meals-to-shop';
import { MenuStore } from '@core/menu/menu-store';
import { Today } from '@core/menu/today';
import { mondayOf } from '@core/menu/week';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { SessionStore } from '@core/session/session-store';
import { listedRecipes } from '@core/shopping-list/listed-recipes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { TabBar } from '@core/tab-bar/tab-bar';
import { WakeLock } from '@core/wake-lock/wake-lock';

import { HISTORY_PATHS } from '@features/history/contract/history-paths';

import { Fold } from '@shared/fold/fold';
import { Stillness } from '@shared/stillness/stillness';

import { ListArticleSheet } from '../article-sheet/list-article-sheet';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore, type Removal, type TakenOff } from '../feedback/list-feedback-store';
import { ListStoresSheet } from '../stores-sheet/list-stores-sheet';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListAddBar } from './add-bar/list-add-bar';
import { ListFinishDialog } from './finish-dialog/list-finish-dialog';
import { ListHeader } from './header/list-header';
import { ListLinks } from './links/list-links';
import { ListMenuRow } from './menu-row/list-menu-row';
import { ListNews } from './news/list-news';
import { ListOffline } from './offline/list-offline';
import { plannedRecipes } from './planned-recipes';
import { ListPresence } from './presence/list-presence';
import { ListRecipeSheet } from './recipe-sheet/list-recipe-sheet';
import { ListRecipes } from './recipes/list-recipes';
import { ListSections } from './sections/list-sections';
import { ListSplash } from './splash/list-splash';
import { ListStarters } from './starters/list-starters';
import { ListTitle } from './title/list-title';
import { ListTrolley } from './trolley/list-trolley';

const ROWS = 'ui-swipe-row:not([data-leaving]):not([data-leaving] *)';
const PARTS = { round: 'button[aria-pressed]', name: 'button:not([aria-pressed])' } as const;

type Part = keyof typeof PARTS;

@Component({
  selector: 'app-list-page',
  imports: [
    Fold,
    TabBar,
    ListAddBar,
    ListHeader,
    ListLinks,
    ListMenuRow,
    ListRecipeSheet,
    MenuCupboard,
    RecipeCupboard,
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
  #stillness = inject(Stillness);
  #feedback = inject(ListFeedbackStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #document = inject(DOCUMENT);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);
  #wakeLock = inject(WakeLock);
  #router = inject(Router);
  #menu = inject(MenuStore);
  #recipesStore = inject(RecipesStore);
  #today = inject(Today);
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
  protected readonly shownOffline = this.#stillness.held(this.#shoppingList.shownOffline);
  protected readonly pending = this.#shoppingList.pending;
  protected readonly startedAt = computed(() => this.list()?.startedAt);
  protected readonly recipes = computed(() => listedRecipes(this.list()));
  readonly #shopping = computed(() => !!this.startedAt());

  protected readonly allRecipes = this.#recipesStore.recipes;
  protected readonly toShop = computed(() => {
    const today = this.#today.day();
    const known = new Set(this.allRecipes().map(({ id }) => id));
    return mealsToShop(this.#menu.meals(mondayOf(today)) ?? [], {
      today,
      cooked: (meal) => this.#menu.cooked(meal),
      listed: new Set(this.recipes().map(({ recipeId }) => recipeId)),
    }).filter(({ recipeId }) => known.has(recipeId));
  });
  protected readonly waiting = computed(() => plannedRecipes(this.toShop()).map(({ name }) => name));

  protected readonly editing = signal<ListItem | undefined>(undefined);
  protected readonly finishing = signal(false);
  protected readonly choosing = signal(false);
  protected readonly choosingRecipe = signal(false);
  protected readonly sentMeals = signal<readonly Meal[] | undefined>(undefined);
  readonly #adding = signal<string | undefined>(undefined);
  protected readonly addedRecipe = computed(() => this.allRecipes().find(({ id }) => id === this.#adding()));
  protected readonly servings = linkedSignal<string | undefined, number>({
    source: this.#adding,
    computation: (recipeId) => this.#recipesStore.find(recipeId!)!.servings,
  });
  protected readonly present = this.#stillness.held(computed(() => (this.shownOffline() ? [] : this.trolley())));
  protected readonly empty = computed(() => this.total() === 0);
  protected readonly proposing = linkedSignal<{ listId?: string; empty: boolean }, boolean>({
    source: () => ({ listId: this.list()?.id, empty: this.empty() }),
    computation: ({ listId, empty }, previous) => empty || (previous?.source.listId === listId && !!previous?.value),
  });
  protected readonly unreachable = computed(() => this.failure() && !this.offline());
  protected readonly muted = computed(
    () =>
      !!this.editing() ||
      this.finishing() ||
      this.choosing() ||
      this.choosingRecipe() ||
      !!this.sentMeals() ||
      !!this.addedRecipe(),
  );
  protected readonly freshId = signal<string | undefined>(undefined);
  protected readonly shopper = computed(
    () => this.trolley().find(({ takenBy }) => takenBy && takenBy.id !== this.member()?.id)?.takenBy?.firstName,
  );

  protected readonly count = computed(() => (this.list() ? { total: this.total(), left: this.left() } : undefined));

  constructor() {
    followSession();

    fromEvent(this.#document, 'visibilitychange')
      .pipe(
        filter(() => this.#document.visibilityState === 'visible' && !this.empty()),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.proposing.set(false));

    effect(() => {
      if (this.#adding() && !this.addedRecipe()) {
        untracked(() => {
          this.#adding.set(undefined);
          this.#feedback.recipeRemoved();
          this.refocus(0);
        });
      }
    });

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

  protected editFromRow(item: ListItem): void {
    this.#releaseFocus();
    this.edit(item);
  }

  protected remove(item: ListItem): void {
    const position = this.#position(item);
    const listId = this.list()!.id;
    this.#releaseFocus();
    this.#foldAtOnce(item);
    this.#shoppingList.remove(item.id);
    this.#feedback.itemRemoved({ item, listId });
    this.refocus(position, 'name');
  }

  protected takeOff({ item, usualQuantity }: TakenOff): void {
    this.#foldAtOnce(item);
    this.#feedback.itemTakenOff({ item, listId: this.list()!.id }, usualQuantity);
  }

  #foldAtOnce({ id }: ListItem): void {
    this.#element.nativeElement.querySelector(`ui-swipe-row[data-row="${id}"]`)?.setAttribute('data-at-once', '');
  }

  protected closeSheet(): void {
    this.editing.set(undefined);
    this.refocus(this.#editedAt, 'name');
  }

  protected closeFinishing(): void {
    this.finishing.set(false);
    this.refocus(0);
  }

  protected finished(listId: string): void {
    void this.#router.navigateByUrl(HISTORY_PATHS.detail(listId), { state: { [HISTORY_PATHS.finishedState]: true } });
  }

  protected shopMeals(): void {
    this.choosingRecipe.set(false);
    this.sentMeals.set(this.toShop());
  }

  protected pickRecipe(recipeId: string): void {
    this.choosingRecipe.set(false);
    this.#adding.set(recipeId);
  }

  protected closeRecipes(): void {
    this.choosingRecipe.set(false);
    this.sentMeals.set(undefined);
    this.#adding.set(undefined);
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
    const row = element.closest('ui-swipe-row, [ui-sticker]');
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
    this.#foldAtOnce(removal.item);
    this.#feedback.itemRemoved(removal);
  }

  #releaseFocus(): void {
    (this.#element.nativeElement.ownerDocument.activeElement as HTMLElement).blur();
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
