import { DOCUMENT, Location } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';

import { UiActionBar } from '@joanroucoux/listo-ui/action-bar';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { aisleTone } from '@core/catalogue/aisle-tones';
import { type KitchenTimer, KitchenTimers, clockOf, lengthOf } from '@core/cooking/kitchen-timers';
import { UpdateHold } from '@core/pwa/update-hold';
import { CookingOutbox } from '@core/recipes/cooking-outbox';
import { portionLabel, servingCount } from '@core/recipes/measure-format';
import { RecipesStore } from '@core/recipes/recipes-store';
import { followSession } from '@core/session/follow-session';
import { WakeLock } from '@core/wake-lock/wake-lock';

import { MENU_PATHS } from '@features/menu/contract/menu-paths';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';
import { PublishedHeight } from '@shared/published-height/published-height';

import { RECIPES_PATHS } from '../contract/recipes-paths';
import { RecipesUnreachable } from '../unreachable/recipes-unreachable';
import { durationsOf, namedIn } from './cooking-text';
import { CookDone } from './done/cook-done';
import { CookTimer } from './timer/cook-timer';

const MOST_SERVINGS = 20;
const MOST_OF_A_MEAL = 60;
const NTHS = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième'];

const nthOf = (count: number): string => NTHS[count - 1] ?? `${count}e`;

@Component({
  selector: 'app-recipe-cook-page',
  imports: [
    CookDone,
    CookTimer,
    HeadingFocus,
    PublishedHeight,
    RecipesUnreachable,
    TranslocoPipe,
    UiActionBar,
    UiButton,
    UiIconButton,
    UiTag,
  ],
  templateUrl: './recipe-cook-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-[calc(var(--cook-bar,7rem)+1rem)]' },
})
export class RecipeCookPage {
  #route = inject(ActivatedRoute);
  #router = inject(Router);
  #location = inject(Location);
  #recipes = inject(RecipesStore);
  #outbox = inject(CookingOutbox);
  #timers = inject(KitchenTimers);
  #translocoService = inject(TranslocoService);
  #title = inject(Title);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);
  #document = inject(DOCUMENT);
  #unhold = inject(UpdateHold).acquire();

  readonly #recipeId = this.#route.snapshot.paramMap.get('recipeId')!;
  readonly #asked = Number(this.#route.snapshot.queryParamMap.get('servings'));
  readonly #mealId = this.#route.snapshot.queryParamMap.get(RECIPES_PATHS.mealParam) ?? undefined;
  readonly #most = this.#mealId ? MOST_OF_A_MEAL : MOST_SERVINGS;
  protected readonly fromMenu = !!this.#mealId;

  readonly #wanted = this.#timers
    .all()
    .find(({ id }) => id === this.#route.snapshot.queryParamMap.get(RECIPES_PATHS.timerParam));
  readonly #found = computed(() => !!this.recipe());
  readonly #index = linkedSignal<boolean, number>({
    source: () => this.#found(),
    computation: () => untracked(() => this.#stepOfWanted()),
  });
  readonly #cooked = signal<{ name: string; nth: string } | undefined>(undefined);
  readonly #release = inject(WakeLock).hold();
  readonly #cooking = signal<string | undefined>(undefined);
  protected readonly cookedAt = computed(() => this.#outbox.answeredAt(this.#cooking()!));
  #pageTitle: string | undefined;

  protected readonly recipe = computed(() => this.#recipes.find(this.#recipeId));
  protected readonly loaded = this.#recipes.loaded;
  protected readonly failed = this.#recipes.failed;
  protected readonly cooked = this.#cooked.asReadonly();
  protected readonly said = signal('');

  readonly #servings = computed(() =>
    Number.isInteger(this.#asked) && this.#asked >= 1 && this.#asked <= this.#most
      ? this.#asked
      : Math.min(MOST_SERVINGS, this.recipe()!.servings),
  );
  protected readonly portions = computed(() => servingCount(this.#servings()));

  protected readonly steps = computed(() => this.recipe()!.steps);
  protected readonly index = computed(() => Math.max(0, Math.min(this.#index(), this.steps().length - 1)));
  protected readonly step = computed(() => this.steps()[this.index()]);
  protected readonly position = computed(() => ({ number: this.index() + 1, count: this.steps().length }));
  protected readonly last = computed(() => this.index() >= this.steps().length - 1);

  protected readonly ingredients = computed(() => {
    const { ingredients, servings } = this.recipe()!;
    return namedIn(this.step()!, ingredients).map((ingredient) => ({
      name: ingredient.name,
      tone: aisleTone(ingredient.aisle),
      amount: ingredient.amount === undefined ? '' : portionLabel(ingredient, servings, this.#servings()),
    }));
  });

  protected readonly slots = computed(() =>
    durationsOf(this.step()!).map((seconds, slot) => {
      const running = this.#mine().find((timer) => this.#belongs(timer) && timer.slot === slot);
      return {
        slot,
        seconds,
        label: lengthOf(seconds),
        timer: running && { id: running.id, clock: running.left ? clockOf(running.left) : undefined },
      };
    }),
  );
  protected readonly others = computed(() => {
    const shown = new Set(this.slots().flatMap(({ timer }) => timer?.id ?? []));
    return this.#mine()
      .filter(({ id }) => !shown.has(id))
      .map(({ id, number, left }) => ({ id, number, clock: left ? clockOf(left) : undefined }));
  });
  readonly #mine = computed(() => this.#timers.all().filter(({ recipeId }) => recipeId === this.#recipeId));

  constructor() {
    followSession();
    effect(() => {
      const [first] = this.#timers.all();
      const ended = this.#timers.all().some(({ left }) => !left);
      untracked(() => this.#retitle(first && (ended ? undefined : clockOf(first.left)), !first));
    });
    effect(() => {
      const rang = this.#timers.rang();
      untracked(() => {
        const mine = this.#mine().filter(({ id }) => rang.includes(id));
        if (mine.length) {
          this.said.set(mine.map(({ number }) => this.#translate('recipes.cook.rang', { number })).join(' '));
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.#retitle(undefined, true);
      this.#release();
      this.#unhold();
    });
  }

  protected move(by: number, event: MouseEvent): void {
    if (event.detail > 1) {
      return;
    }
    this.#index.set(this.index() + by);
    this.#toTop();
    this.said.set(`${this.#translate('recipes.cook.step', this.position())}. ${this.step()}`);
    this.#focus('[data-next]');
  }

  protected start(slot: number): void {
    const { seconds, label } = this.slots()[slot]!;
    const { name } = this.recipe()!;
    this.#timers.start(
      {
        recipeId: this.#recipeId,
        recipeName: name,
        servings: this.#servings(),
        text: this.step()!,
        number: this.index() + 1,
        slot,
        mealId: this.#mealId,
      },
      seconds,
    );
    this.said.set(this.#translate('recipes.cook.started', { duration: label }));
    this.#focus(`[data-stop="${slot}"]`);
  }

  protected stop(id: string): void {
    this.#timers.stop(id);
    this.#focus('[data-timer]', '[data-next]');
  }

  protected done(event: MouseEvent): void {
    if (event.detail > 1) {
      return;
    }
    const { name, cookedCount } = this.recipe()!;
    const before = cookedCount + this.#outbox.waiting(this.#recipeId);
    this.#cooked.set({ name, nth: before ? nthOf(before + 1) : '' });
    this.#cooking.set(this.#outbox.add(this.#recipeId, this.#mealId));
    this.#timers.stopRecipe(this.#recipeId);
    this.#toTop();
    this.said.set('');
    this.#release();
  }

  protected ignoreRepeat(event: KeyboardEvent): void {
    if (event.repeat) {
      event.preventDefault();
    }
  }

  protected leave(): void {
    const state = this.#location.getState() as { fromDetail?: boolean; fromMenu?: boolean } | null;
    if (state?.fromDetail || state?.fromMenu) {
      this.#location.back();
    } else {
      const home = this.#mealId ? MENU_PATHS.home : RECIPES_PATHS.detail(this.#recipeId);
      void this.#router.navigateByUrl(home, { replaceUrl: true });
    }
  }

  protected reload(): void {
    void this.#recipes.load();
  }

  #stepOfWanted(): number {
    if (!this.#wanted) {
      return 0;
    }
    const { text, number } = this.#wanted;
    const steps = this.recipe()!.steps;
    const moved = steps.indexOf(text);
    return steps[number - 1] === text || moved < 0 ? number - 1 : moved;
  }

  #belongs({ text, number }: KitchenTimer): boolean {
    return text === this.step() && (number === this.index() + 1 || this.steps()[number - 1] !== text);
  }

  #toTop(): void {
    const main = this.#document.getElementById('main-content');
    if (main) {
      main.scrollTop = 0;
    }
  }

  #translate(key: string, params?: object): string {
    return this.#translocoService.translate(key, params);
  }

  #retitle(clock: string | undefined, idle: boolean): void {
    if (idle) {
      if (this.#pageTitle !== undefined) {
        this.#title.setTitle(this.#pageTitle);
        this.#pageTitle = undefined;
      }
      return;
    }
    this.#pageTitle ??= this.#title.getTitle();
    const shown = clock ?? this.#translate('recipes.cook.ended');
    this.#title.setTitle(`${shown} · ${this.#translate('recipes.cook.title')}`);
  }

  #focus(...selectors: string[]): void {
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const found = selectors
          .map((selector) => host.querySelector<HTMLElement>(`${selector}:enabled`))
          .find((element) => element);
        const { activeElement, body } = this.#document;
        if (activeElement === body || (activeElement as HTMLButtonElement).disabled) {
          found?.focus();
        }
      },
      { injector: this.#injector },
    );
  }
}
