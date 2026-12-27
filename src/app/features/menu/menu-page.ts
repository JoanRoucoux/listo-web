import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { UiWeekStrip } from '@joanroucoux/listo-ui/week-strip';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Meal } from '@core/api-client/listoAPI.schemas';
import { MenuCupboard } from '@core/cupboard-sheet/menu/menu-cupboard';
import { menuPortions } from '@core/cupboard-sheet/menu/menu-lines';
import { mealsToShop } from '@core/menu/meals-to-shop';
import { MenuStore, slotKey } from '@core/menu/menu-store';
import { Today } from '@core/menu/today';
import {
  addDays,
  dayLabel,
  daysBetween,
  mondayOf,
  parseWeek,
  slotIndex,
  weekName,
  weekSpan,
  weekTitle,
} from '@core/menu/week';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { listedRecipes } from '@core/shopping-list/listed-recipes';
import { ShoppingListStore } from '@core/shopping-list/shopping-list-store';
import { TabBar } from '@core/tab-bar/tab-bar';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { MENU_PATHS } from './contract/menu-paths';
import { MenuEveningDialog } from './evening/menu-evening-dialog';
import { MenuHint } from './hint/menu-hint';
import { type Loose, looseRecipes } from './loose/loose-recipes';
import { MenuLoose } from './loose/menu-loose';
import { type SlotView, freeEvenings, menuDays, stripDays, takenSlots } from './menu-days';
import { focusFirst } from './menu-focus';
import { MenuPlanningStore } from './menu-planning-store';
import { MenuPastDays } from './past/menu-past-days';
import { MenuPickDialog } from './pick-dialog/menu-pick-dialog';
import { MenuRedo } from './redo/menu-redo';
import { redoRecipes } from './redo/redo-recipes';
import { MenuReuse } from './reuse/menu-reuse';
import { MenuSend } from './send/menu-send';
import { MenuSlot } from './slot/menu-slot';
import { MenuStreak } from './streak/menu-streak';
import { MenuWeekNav } from './week-nav/menu-week-nav';
import { MenuWeeksDialog } from './weeks-dialog/menu-weeks-dialog';

@Component({
  selector: 'app-menu-page',
  imports: [
    MenuCupboard,
    MenuEveningDialog,
    MenuHint,
    MenuLoose,
    MenuPastDays,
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
    UiWeekStrip,
  ],
  providers: [MenuPlanningStore],
  templateUrl: './menu-page.html',
  host: {
    class:
      'mx-auto block max-w-(--column) pb-(--tabbar-clearance) [&_[data-slot]]:scroll-mt-28 [&_[data-slot]_:is(a,button)]:scroll-mt-28',
  },
})
export class MenuPage {
  #menus = inject(MenuStore);
  #planning = inject(MenuPlanningStore);
  #recipes = inject(RecipesStore);
  #shoppingList = inject(ShoppingListStore);
  #translocoService = inject(TranslocoService);
  #router = inject(Router);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #destroyRef = inject(DestroyRef);
  #today = inject(Today);
  readonly #params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  protected readonly createPath = RECIPES_PATHS.create;
  protected readonly today = this.#today.day;
  protected readonly week = computed(() => parseWeek(this.#params().get(MENU_PATHS.weekParam), this.today()));
  readonly #current = computed(() => mondayOf(this.today()));
  protected readonly past = computed(() => this.week() < this.#current());
  protected readonly name = computed(() => weekName(this.week(), this.today()));
  protected readonly span = computed(() => weekSpan(this.week(), this.today()));
  protected readonly away = computed(() => this.week() !== this.#current());
  protected readonly previous = computed(() => weekTitle(addDays(this.week(), -7), this.today()));
  protected readonly next = computed(() => weekTitle(addDays(this.week(), 7), this.today()));

  protected readonly meals = computed(() => this.#menus.meals(this.week()));
  readonly #meals = computed(() => this.meals() ?? []);
  protected readonly failed = computed(
    () => this.#menus.failed(this.week()) || (this.offline() && this.meals() === undefined),
  );
  protected readonly recipes = this.#recipes.recipes;
  protected readonly offline = this.#shoppingList.offline;
  protected readonly shownOffline = this.#shoppingList.shownOffline;
  protected readonly aisles = computed(() => this.#shoppingList.store()?.aisles ?? []);
  readonly #listed = computed<ReadonlySet<string>>(
    () => new Set(listedRecipes(this.#shoppingList.list()).map(({ recipeId }) => recipeId)),
  );
  protected readonly empty = computed(
    () => this.#recipes.loaded() && !this.recipes().length && !this.meals()?.length && !this.past(),
  );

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
        listed: this.#listed(),
        cooked: (meal) => this.#menus.cooked(meal),
        wanted: (meal) => this.#menus.wanted(meal),
      })
    );
  });
  protected readonly settled = computed(() => !!this.days() || this.empty() || this.failed());

  protected readonly strip = computed(() =>
    stripDays(this.days()!, this.today(), (day, meals) =>
      this.#translocoService.translate(`menu.strip.${meals > 1 ? 'many' : meals ? 'one' : 'none'}`, {
        day,
        count: meals,
      }),
    ),
  );
  protected readonly pastDays = computed(() =>
    this.away() ? [] : this.days()!.filter(({ day }) => day < this.today()),
  );
  protected readonly shownDays = computed(() => this.days()!.filter((view) => !this.pastDays().includes(view)));

  readonly #slots = computed(() => takenSlots(this.week(), this.#meals(), (key) => this.#menus.busy(key)));
  protected readonly evenings = computed(() => freeEvenings(this.days()!, this.#slots(), this.today()));

  readonly #toCome = computed(() =>
    this.#meals().filter(
      (meal) => meal.day >= this.today() && !this.#menus.cooked(meal) && !!this.#recipes.find(meal.recipeId),
    ),
  );
  protected readonly waiting = computed(() =>
    mealsToShop(this.#toCome(), {
      today: this.today(),
      cooked: (meal) => this.#menus.cooked(meal),
      listed: this.#listed(),
    }),
  );
  protected readonly waitingNames = computed(() =>
    menuPortions(this.waiting(), this.recipes()).map(({ recipe }) => recipe.name),
  );
  protected readonly allListed = computed(() =>
    this.#toCome().some((meal) => this.#listed().has(meal.recipeId) || meal.shopping === 'listed'),
  );

  protected readonly reusable = computed(() => !this.past() && !this.empty());
  protected readonly prominent = computed(
    () => this.reusable() && !!this.meals() && this.#recipes.loaded() && !this.#toCome().length,
  );

  protected readonly loose = computed(() =>
    this.away() || !this.days() ? [] : looseRecipes(this.#menus.unplanned(this.week()), this.recipes()),
  );
  protected readonly redo = computed(() => {
    const planned = [...this.#meals(), ...(this.#menus.meals(this.#current()) ?? [])];
    const loose = new Set(this.loose().map(({ recipeId }) => recipeId));
    return this.past()
      ? []
      : redoRecipes(
          this.recipes().filter(({ id }) => !loose.has(id)),
          planned,
          this.today(),
        );
  });

  protected readonly dating = signal<Pick<Loose, 'recipeId' | 'name'> | undefined>(undefined);
  protected readonly sending = signal<readonly Meal[] | undefined>(undefined);

  protected readonly picking = signal<SlotView | undefined>(undefined);
  protected readonly pickingSlot = computed(() => {
    const view = this.picking()!;
    const [weekday, moment] = view.when.split(' ');
    return `${weekday!.charAt(0).toUpperCase()}${weekday!.slice(1)} ${dayLabel(view.day)}, ${moment}`;
  });
  protected readonly free = computed(
    () => !this.#slots()[slotIndex(this.week(), this.picking()!)] || !!this.#planning.plannedAs(this.picking()!),
  );
  protected readonly reusing = signal(false);
  protected readonly copying = computed(() => this.#menus.busy('copy'));
  protected readonly said = signal('');

  constructor() {
    followSession();
    effect(() => {
      const week = this.week();
      untracked(() => {
        this.#menus.dismiss();
        this.said.set('');
        this.picking.set(undefined);
        this.reusing.set(false);
        this.sending.set(undefined);
        this.dating.set(undefined);
        this.#planning.dismiss();
        this.#menus.watch(week);
      });
    });
    effect(() => {
      const dating = this.dating();
      if (dating && this.#recipes.loaded() && !this.#recipes.find(dating.recipeId)) {
        untracked(() => {
          this.dating.set(undefined);
          this.#sayGone();
          this.#focus('[data-date]', 'h2[tabindex]');
        });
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

  protected goNow(): void {
    this.go(daysBetween(this.week(), this.#current()) / 7);
  }

  protected goTo(day: string): void {
    const host = this.#element.nativeElement;
    const still = host.ownerDocument.defaultView!.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    host.querySelector(`[data-day="${day}"]`)!.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    host.querySelector<HTMLElement>(`#day-${day}`)!.focus({ preventScroll: true });
  }

  protected busy({ key, meal }: SlotView): boolean {
    return this.#menus.busy(meal ? slotKey(meal) : key);
  }

  protected failureOf(key: string): string | undefined {
    const failure = this.#menus.failure();
    return failure?.key === key ? failure.reason : this.#planning.problem(key)?.reason;
  }

  protected formerOf(key: string): string | undefined {
    return this.#planning.problem(key)?.name;
  }

  protected reload(): void {
    this.#menus.retry(this.week());
  }

  protected async pick(recipeId: string): Promise<void> {
    const view = this.picking()!;
    this.closePick();
    await this.#plan(view, recipeId);
  }

  protected closePick(): void {
    const { key } = this.picking()!;
    this.picking.set(undefined);
    this.#focus(`[data-slot="${key}"] [data-choose]`, `[data-slot="${key}"]`);
  }

  protected date({ recipeId, name }: Pick<Loose, 'recipeId' | 'name'>): void {
    this.dating.set({ recipeId, name });
  }

  protected closeDating(): void {
    const { recipeId } = this.dating()!;
    this.dating.set(undefined);
    this.#focus(`[data-date="${recipeId}"]`);
  }

  protected async place(day: string): Promise<void> {
    const dating = this.dating();
    if (!dating) {
      return;
    }
    this.dating.set(undefined);
    const view = this.days()!.find((other) => other.day === day)!.slots[1]!;
    await this.#plan(view, dating.recipeId);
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
    const target = this.prominent() ? '[data-send]' : '[data-reuse]';
    this.closeWeeks();
    this.said.set('');
    const added = await this.#menus.copy(from, this.week());
    if (typeof added === 'number') {
      const key = added > 1 ? 'copiedMany' : added ? 'copiedOne' : 'copiedNone';
      this.said.set(this.#translocoService.translate(`menu.said.${key}`, { count: added }));
    }
    this.#focus(target, '[data-reuse]');
  }

  protected closeWeeks(): void {
    this.reusing.set(false);
    this.#focus('[data-reuse]');
  }

  protected closeSending(): void {
    this.sending.set(undefined);
    this.#focus('[data-send]', '[data-see]');
  }

  async #plan(view: SlotView, recipeId: string): Promise<void> {
    this.said.set('');
    const { added, gone } = await this.#planning.plan(view, recipeId);
    if (gone) {
      this.#sayGone();
    } else if (added) {
      this.#say('menu.said.added', added, view.when);
    }
    this.#focus(`[data-slot="${slotKey(view)}"] a`, `[data-slot="${slotKey(view)}"]`);
  }

  #say(key: string, name: string, when: string): void {
    this.said.set(this.#translocoService.translate(key, { name, when }));
  }

  #sayGone(): void {
    this.said.set(this.#translocoService.translate('menu.failure.recipe'));
  }

  #focus(...selectors: string[]): void {
    if (this.#destroyRef.destroyed) {
      return;
    }
    afterNextRender(() => focusFirst(this.#element.nativeElement, selectors), { injector: this.#injector });
  }
}
