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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { fromEvent, merge, take } from 'rxjs';

import { CatalogueStore } from '@core/catalogue/catalogue-store';
import { MenuCupboard } from '@core/cupboard-sheet/menu/menu-cupboard';
import { menuLines, menuPortions } from '@core/cupboard-sheet/menu/menu-lines';
import { MenuStore, slotKey } from '@core/menu/menu-store';
import { Today } from '@core/menu/today';
import {
  MOST_MEALS,
  SLOTS_A_WEEK,
  addDays,
  dayLabel,
  freeFrom,
  mondayOf,
  parseWeek,
  slotIndex,
  weekLabel,
  weekSlots,
} from '@core/menu/week';
import { NotebookStore } from '@core/notebook/notebook-store';
import { ofStore } from '@core/recipes/ingredient-groups';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { TabBar } from '@core/tab-bar/tab-bar';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { MENU_PATHS } from './contract/menu-paths';
import { type SlotView, menuDays } from './menu-days';
import { MenuPickDialog, type Pick } from './pick-dialog/menu-pick-dialog';
import { MenuRedo } from './redo/menu-redo';
import { type Redo, redoRecipes } from './redo/redo-recipes';
import { MenuReuse } from './reuse/menu-reuse';
import { MenuSend } from './send/menu-send';
import { MenuSlot } from './slot/menu-slot';
import { MenuStreak } from './streak/menu-streak';
import { MenuWeekNav } from './week-nav/menu-week-nav';
import { MenuWeeksDialog } from './weeks-dialog/menu-weeks-dialog';

const NOTEBOOK_WAIT_MS = 300;
const TOUCHES = ['pointerdown', 'touchstart', 'wheel', 'keydown'];

@Component({
  selector: 'app-menu-page',
  imports: [
    MenuCupboard,
    MenuPickDialog,
    MenuRedo,
    MenuReuse,
    MenuSend,
    MenuSlot,
    MenuStreak,
    MenuWeekNav,
    MenuWeeksDialog,
    RouterLink,
    TabBar,
    TranslocoPipe,
    UiAlert,
    UiButton,
    UiCard,
    UiEmpty,
    UiTag,
  ],
  templateUrl: './menu-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-(--tabbar-clearance)' },
})
export class MenuPage {
  #menus = inject(MenuStore);
  #notebook = inject(NotebookStore);
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #catalogue = inject(CatalogueStore);
  #translocoService = inject(TranslocoService);
  #router = inject(Router);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #document = inject(DOCUMENT);
  #destroyRef = inject(DestroyRef);
  #today = inject(Today);
  readonly #placing = new Set<string>();
  readonly #params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  protected readonly createPath = RECIPES_PATHS.create;
  protected readonly today = this.#today.day;
  protected readonly week = computed(() => parseWeek(this.#params().get(MENU_PATHS.weekParam), this.today()));
  readonly #current = computed(() => mondayOf(this.today()));
  protected readonly past = computed(() => this.week() < this.#current());
  protected readonly label = computed(() => weekLabel(this.week(), this.today()));
  protected readonly heading = computed(() => this.label().replace(/^s/, 'S'));
  protected readonly previous = computed(() => weekLabel(addDays(this.week(), -7), this.today()));
  protected readonly next = computed(() => weekLabel(addDays(this.week(), 7), this.today()));

  protected readonly meals = computed(() => this.#menus.meals(this.week()));
  readonly #meals = computed(() => this.meals() ?? []);
  protected readonly failed = computed(
    () => this.#menus.failed(this.week()) || (this.offline() && this.meals() === undefined),
  );
  protected readonly recipes = this.#recipes.recipes;
  protected readonly offline = this.#shoppingList.offline;
  protected readonly shownOffline = this.#shoppingList.shownOffline;
  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  protected readonly storeName = computed(() => {
    const name = this.#shoppingList.store()?.name;
    return name ? ofStore(name) : '';
  });
  protected readonly empty = computed(
    () => this.#recipes.loaded() && !this.recipes().length && !this.meals()?.length && !this.past(),
  );

  protected readonly reusable = computed(() => !this.past() && !this.empty());
  protected readonly unavailable = computed(() => (this.offline() ? 'menu.notKept' : 'menu.unreachable'));

  protected readonly days = computed(() => {
    const meals = this.meals();
    return (
      meals &&
      menuDays({
        week: this.week(),
        today: this.today(),
        afternoon: this.#today.afternoon(),
        meals,
        recipes: this.recipes(),
        recipesLoaded: this.#recipes.loaded(),
        aisles: this.aisles(),
        cooked: (meal) => this.#menus.cooked(meal),
        wanted: (meal) => this.#menus.wanted(meal),
      })
    );
  });

  readonly #slots = computed<readonly unknown[]>(() => {
    const week = this.week();
    return weekSlots(week, this.#meals()).map((taken, index) => {
      const key = slotKey({ day: addDays(week, Math.floor(index / 2)), slot: index % 2 ? 'evening' : 'noon' });
      return taken || this.#menus.busy(key) || undefined;
    });
  });
  protected readonly redo = computed(() => {
    const planned = [...this.#meals(), ...(this.#menus.meals(this.#current()) ?? [])];
    return this.past() ? [] : redoRecipes(this.recipes(), planned, this.today());
  });
  protected readonly freeEvening = computed(() => {
    const slots = this.#slots();
    return Array.from({ length: 7 }, (_, index) => addDays(this.week(), index)).find(
      (day, index) => day >= this.today() && !slots[index * 2 + 1],
    );
  });
  protected readonly freeEveningName = computed(() => {
    const day = this.freeEvening();
    return day ? this.days()?.find((view) => view.day === day)?.slots[1]!.when : undefined;
  });

  protected readonly toSend = computed(() =>
    this.#meals().filter((meal) => meal.day >= this.today() && !this.#menus.cooked(meal)),
  );
  protected readonly sent = linkedSignal({
    source: () =>
      this.#meals()
        .map(({ id, recipeId, meals }) => `${this.week()} ${id} ${recipeId} ${meals}`)
        .join(),
    computation: () => false,
  });
  protected readonly sending = signal(false);
  protected readonly sendable = computed(() => menuPortions(this.toSend(), this.recipes()));
  protected readonly removedLeftOut = computed(
    () => this.#recipes.loaded() && this.toSend().some(({ recipeId }) => !this.#recipes.find(recipeId)),
  );
  protected readonly lineCount = computed(
    () =>
      menuLines(
        this.sendable(),
        (articleId) => this.#catalogue.articles().find(({ id }) => id === articleId)?.usualQuantity,
      ).filter(({ ticked }) => ticked).length,
  );

  protected readonly picking = signal<SlotView | undefined>(undefined);
  protected readonly pickingSlot = computed(() => {
    const view = this.picking()!;
    const [weekday, moment] = view.when.split(' ');
    return `${weekday!.charAt(0).toUpperCase()}${weekday!.slice(1)} ${dayLabel(view.day)}, ${moment}`;
  });
  protected readonly free = computed(() => freeFrom(this.#slots(), slotIndex(this.week(), this.picking()!)));
  protected readonly limit = computed(() => {
    const end = slotIndex(this.week(), this.picking()!) + this.free();
    if (!this.free() || this.free() === MOST_MEALS) {
      return undefined;
    }
    return end === SLOTS_A_WEEK ? 'sunday' : 'taken';
  });
  protected readonly reusing = signal(false);
  protected readonly copying = computed(() => this.#menus.busy('copy'));
  protected readonly said = signal('');

  protected readonly arrived = signal(false);
  readonly #loaded = computed(() => this.meals() !== undefined && (this.#recipes.loaded() || this.#recipes.failed()));
  readonly #waited = signal(false);
  readonly #settled = computed(() => this.#loaded() && (this.#notebook.settled() || this.#waited()));

  constructor() {
    followSession();
    merge(...TOUCHES.map((type) => fromEvent(this.#document, type, { capture: true, passive: true })))
      .pipe(take(1), takeUntilDestroyed())
      .subscribe(() => this.arrived.set(true));
    effect((onCleanup) => {
      if (this.#loaded()) {
        const timer = setTimeout(() => this.#waited.set(true), NOTEBOOK_WAIT_MS);
        onCleanup(() => clearTimeout(timer));
      }
    });
    effect(() => {
      const week = this.week();
      untracked(() => {
        this.#menus.dismiss();
        this.said.set('');
        this.picking.set(undefined);
        this.reusing.set(false);
        this.sending.set(false);
        this.#menus.watch(week);
      });
    });
    afterRenderEffect(() => {
      if (this.arrived()) {
        return;
      }
      if (this.week() !== this.#current()) {
        this.arrived.set(true);
      } else if (this.#settled()) {
        this.#showToday();
        this.arrived.set(true);
      }
    });
  }

  protected go(by: number): void {
    const week = addDays(this.week(), by * 7);
    void this.#router.navigate([MENU_PATHS.home], {
      queryParams: { [MENU_PATHS.weekParam]: week === this.#current() ? null : week },
      replaceUrl: true,
    });
  }

  protected busy({ key, meal }: SlotView): boolean {
    return this.#menus.busy(meal ? slotKey(meal) : key);
  }

  protected failureOf(key: string): string | undefined {
    const failure = this.#menus.failure();
    return failure?.key === key ? failure.reason : undefined;
  }

  protected reload(): void {
    this.#menus.retry(this.week());
  }

  protected async pick({ recipeId, meals }: Pick): Promise<void> {
    const view = this.picking()!;
    this.closePick();
    await this.#plan(view, recipeId, meals);
  }

  protected closePick(): void {
    const { key } = this.picking()!;
    this.picking.set(undefined);
    this.#focus(`[data-slot="${key}"] [data-choose]`, `[data-slot="${key}"]`);
  }

  protected async place({ recipeId }: Redo): Promise<void> {
    if (this.#placing.has(recipeId)) {
      return;
    }
    const day = this.freeEvening()!;
    const view = this.days()!.find((other) => other.day === day)!.slots[1]!;
    this.#placing.add(recipeId);
    await this.#plan(view, recipeId, 1);
    this.#placing.delete(recipeId);
  }

  protected stretch(view: SlotView, meals: number): void {
    void this.#menus.stretch(view.meal!, meals);
  }

  protected async shorten(view: SlotView): Promise<void> {
    if (await this.#menus.stretch(view.meal!, view.offset, 0)) {
      this.#say('menu.said.shortened', view.name, view.when);
      this.#focus(`[data-slot="${view.key}"] [data-choose]`);
    }
  }

  protected async remove(view: SlotView): Promise<void> {
    if (await this.#menus.remove(view.meal!)) {
      this.#say('menu.said.removed', view.name, view.when);
      this.#focus(`[data-slot="${view.key}"] [data-choose]`, `[data-slot="${view.key}"]`);
    }
  }

  protected cook(view: SlotView): void {
    this.#menus.cook(view.meal!);
    this.#say('menu.said.cooked', view.name, view.when);
    this.#focus(`[data-slot="${view.key}"]`);
  }

  protected async copy(from: string): Promise<void> {
    this.closeWeeks();
    this.said.set('');
    const added = await this.#menus.copy(from, this.week());
    if (typeof added === 'number') {
      const key = added > 1 ? 'copiedMany' : added ? 'copiedOne' : 'copiedNone';
      this.said.set(this.#translocoService.translate(`menu.said.${key}`, { count: added }));
    }
    this.#focus('[data-reuse]');
  }

  protected closeWeeks(): void {
    this.reusing.set(false);
    this.#focus('[data-reuse]');
  }

  protected closeSending(): void {
    this.sending.set(false);
    this.#focus('[data-send]', '[data-see]');
  }

  async #plan(view: SlotView, recipeId: string, meals: number): Promise<void> {
    const { name } = this.#recipes.find(recipeId)!;
    this.said.set('');
    const planned = await this.#menus.plan({ recipeId, day: view.day, slot: view.slot, meals });
    if (planned) {
      this.#say('menu.said.added', name, view.when);
    }
    this.#focus(`[data-slot="${slotKey(view)}"] a`, `[data-slot="${slotKey(view)}"]`);
  }

  #say(key: string, name: string, when: string): void {
    this.said.set(this.#translocoService.translate(key, { name, when }));
  }

  #showToday(): void {
    const today = this.#element.nativeElement.querySelector<HTMLElement>('[data-today]');
    if (today && this.today() !== this.week()) {
      today.scrollIntoView({ block: 'start' });
    } else {
      this.#document.getElementById('main-content')!.scrollTop = 0;
    }
  }

  #focus(...selectors: string[]): void {
    if (this.#destroyRef.destroyed) {
      return;
    }
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body) {
          selectors
            .map((selector) => host.querySelector<HTMLElement>(selector))
            .find((element) => element)
            ?.focus();
        }
      },
      { injector: this.#injector },
    );
  }
}
