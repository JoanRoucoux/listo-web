import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom } from 'rxjs';

import {
  ErrorCode,
  type Meal,
  type MealDraft,
  type Menu,
  type UnplannedRecipe,
} from '@core/api-client/listoAPI.schemas';
import { MenuService } from '@core/api-client/menu/menu.service';
import { problemCode } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
import { CookingOutbox } from '@core/recipes/cooking-outbox';
import { RecipesStore } from '@core/recipes/recipes-store';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { answerMayBeLost } from '@core/shopping-list/server-list';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';

import { Today } from './today';
import { addDays, coveredSlots, mondayOf } from './week';

export type MenuFailure = 'offline' | 'unreachable' | 'slot' | 'meal' | 'recipe' | 'refused';

export type MealPlanning = Omit<MealDraft, 'mutationId'>;

type Week = { meals: readonly Meal[]; unplanned: readonly UnplannedRecipe[] };

type Menus = Readonly<Record<string, Week>>;

type Stretch = {
  timer: ReturnType<typeof setTimeout> | undefined;
  release: () => void;
  answered: Promise<boolean>;
  answer: (sent: boolean) => void;
};

const REQUEST = { timeout: 10_000 };
const KEPT_WEEKS = 12;
const DEBOUNCE_MS = 400;

const REFUSALS: Partial<Record<ErrorCode, MenuFailure>> = {
  [ErrorCode['slot-taken']]: 'slot',
  [ErrorCode['meal-not-found']]: 'meal',
  [ErrorCode['recipe-not-found']]: 'recipe',
};

export const slotKey = ({ day, slot }: Pick<Meal, 'day' | 'slot'>): string => `${day} ${slot}`;

const contentKey = ({ day, slot, recipeId, meals }: Pick<Meal, 'day' | 'slot' | 'recipeId' | 'meals'>): string =>
  `${slotKey({ day, slot })} ${recipeId} ${meals}`;

const pendingStretch = (release: () => void): Stretch => {
  let answer!: Stretch['answer'];
  const answered = new Promise<boolean>((resolve) => (answer = resolve));
  return { timer: undefined, release, answered, answer };
};

@Injectable({ providedIn: 'root' })
export class MenuStore {
  #menuService = inject(MenuService);
  #outbox = inject(CookingOutbox);
  #recipes = inject(RecipesStore);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #today = inject(Today);
  #document = inject(DOCUMENT);

  readonly #menus = signal<Menus>({});
  readonly #failed = signal<ReadonlySet<string>>(new Set());
  readonly #busy = signal<ReadonlySet<string>>(new Set());
  readonly #wanted = signal<ReadonlyMap<string, number>>(new Map());
  readonly #restoring = signal(false);
  readonly #failure = signal<{ key: string; reason: MenuFailure } | undefined>(undefined);

  #shown: string | undefined;
  readonly #queued = new Set<string>();
  readonly #stretches = new Map<string, Stretch>();
  readonly #attempts = new Map<string, string>();
  #lane: Promise<unknown> = Promise.resolve();
  #generation = 0;
  #member: string | undefined;

  readonly failure = this.#failure.asReadonly();
  readonly #current = computed(() => mondayOf(this.#today.day()));

  constructor() {
    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      const doubted = this.#owner.doubted();
      this.#current();
      untracked(() => this.#follow(ready, member, doubted));
    });

    inject(ListEvents)
      .signals.pipe(
        filter((heard) => heard.kind === 'opened' || (heard.kind === 'message' && heard.event.type === 'menu-changed')),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.#refresh());

    inject(DestroyRef).onDestroy(() => this.#clear());
  }

  meals(week: string): readonly Meal[] | undefined {
    return this.#menus()[week]?.meals;
  }

  unplanned(week: string): readonly UnplannedRecipe[] {
    return this.#menus()[week]?.unplanned ?? [];
  }

  failed(week: string): boolean {
    const unread = this.meals(week) === undefined && !this.#restoring();
    return unread && (this.#failed().has(week) || this.#owner.doubted());
  }

  busy(key: string): boolean {
    return this.#busy().has(key);
  }

  wanted(meal: Meal): number {
    return this.#wanted().get(slotKey(meal)) ?? meal.meals;
  }

  cooked(meal: Meal): boolean {
    return !!meal.cookedAt || this.#outbox.covers(meal.id);
  }

  dismiss(): void {
    this.#failure.set(undefined);
  }

  watch(week: string): void {
    this.#shown = week;
    void this.#load(week);
  }

  read(week: string): void {
    void this.#load(week);
  }

  retry(week: string): void {
    if (this.#owner.doubted()) {
      void this.#sessionStore.refresh();
    } else {
      this.watch(week);
    }
  }

  cook(meal: Meal): void {
    this.#outbox.add(meal.recipeId, meal.id);
  }

  async plan(planning: MealPlanning): Promise<boolean> {
    const content = contentKey(planning);
    const mutationId = this.#attempts.get(content) ?? crypto.randomUUID();
    const week = mondayOf(planning.day);
    this.#attempts.set(content, mutationId);
    const keys = coveredSlots(planning, planning.meals).map(slotKey);
    const failure = await this.#write(keys, week, async () => {
      const menu = await firstValueFrom(this.#menuService.planMeal({ ...planning, mutationId }, REQUEST));
      this.#attempts.delete(content);
      return menu;
    });
    if (failure && failure !== 'offline' && failure !== 'unreachable') {
      this.#attempts.delete(content);
    }
    return !failure;
  }

  stretch(meal: Meal, count: number, delay = DEBOUNCE_MS): Promise<boolean> {
    const key = slotKey(meal);
    const stretch = this.#stretches.get(key) ?? pendingStretch(this.#updateHold.acquire());
    clearTimeout(stretch.timer);
    this.#failure.set(undefined);
    this.#wanted.update((wanted) => new Map(wanted).set(key, count));
    stretch.timer = setTimeout(() => void this.#sendStretch(meal), delay);
    this.#stretches.set(key, stretch);
    return stretch.answered;
  }

  async remove(meal: Meal): Promise<boolean> {
    const key = slotKey(meal);
    const week = mondayOf(meal.day);
    this.#settle(key);
    const failure = await this.#write([key], week, async () => {
      await firstValueFrom(this.#menuService.removeMeal(meal.id, REQUEST));
      this.#attempts.delete(contentKey(meal));
      const { meals, unplanned } = this.#menus()[week]!;
      return { week, meals: meals.filter(({ id }) => id !== meal.id), unplanned: [...unplanned] };
    });
    return !failure;
  }

  async copy(from: string, to: string): Promise<number | MenuFailure> {
    const before = this.meals(to)?.length ?? 0;
    const failure = await this.#write(['copy'], to, () =>
      firstValueFrom(this.#menuService.copyWeek({ from, to }, REQUEST)),
    );
    return failure ?? this.meals(to)!.length - before;
  }

  async #sendStretch(meal: Meal): Promise<void> {
    const key = slotKey(meal);
    const week = mondayOf(meal.day);
    const count = this.wanted(meal);
    const current = this.meals(week)?.find(({ id }) => id === meal.id);
    let sent = false;
    if (current && current.meals !== count) {
      sent = !(await this.#write([key], week, () =>
        firstValueFrom(this.#menuService.changeMeal(meal.id, { meals: count }, REQUEST)),
      ));
    }
    this.#settle(key, sent);
  }

  #settle(key: string, sent = false): void {
    const stretch = this.#stretches.get(key);
    clearTimeout(stretch?.timer);
    stretch?.release();
    stretch?.answer(sent);
    this.#stretches.delete(key);
    this.#wanted.update((wanted) => {
      const rest = new Map(wanted);
      rest.delete(key);
      return rest;
    });
  }

  async #write(keys: string[], week: string, send: () => Promise<Menu>): Promise<MenuFailure | undefined> {
    const key = keys[0]!;
    const generation = this.#generation;
    this.#failure.set(undefined);
    if (this.#owner.doubted()) {
      this.#failure.set({ key, reason: 'offline' });
      return 'offline';
    }
    this.#busy.update((busy) => new Set([...busy, ...keys]));
    try {
      const sendIfStillMine = (): Promise<Menu> =>
        generation === this.#generation ? send() : Promise.reject(new Error('The session changed'));
      const menu = await this.#updateHold.during(() => this.#inTurn(sendIfStillMine));
      if (generation === this.#generation) {
        this.#set(menu);
      }
      return undefined;
    } catch (error) {
      const reason = this.#reasonOf(error);
      if (generation === this.#generation) {
        this.#failure.set({ key, reason });
        if (reason === 'recipe') {
          void this.#recipes.load();
        }
        void this.#load(week);
      }
      return reason;
    } finally {
      if (generation === this.#generation) {
        this.#busy.update((busy) => {
          const rest = new Set(busy);
          for (const done of keys) {
            rest.delete(done);
          }
          return rest;
        });
      }
    }
  }

  #reasonOf(error: unknown): MenuFailure {
    if (answerMayBeLost(error)) {
      return this.#document.defaultView!.navigator.onLine ? 'unreachable' : 'offline';
    }
    return REFUSALS[problemCode(error)!] ?? 'refused';
  }

  #inTurn<T>(task: () => Promise<T>): Promise<T> {
    const turn = this.#lane.then(task);
    this.#lane = turn.catch(() => undefined);
    return turn;
  }

  #load(week: string): Promise<void> {
    if (this.#sessionStore.status() !== 'ready' || this.#owner.doubted() || this.#queued.has(week)) {
      return Promise.resolve();
    }
    const generation = this.#generation;
    this.#queued.add(week);
    return this.#inTurn(async () => {
      this.#queued.delete(week);
      try {
        const menu = await firstValueFrom(this.#menuService.getMenu({ week }, REQUEST));
        if (generation === this.#generation) {
          this.#set({ ...menu, week });
          this.#mark(week, false);
        }
      } catch {
        if (generation === this.#generation) {
          this.#mark(week, true);
        }
      }
    });
  }

  #mark(week: string, failed: boolean): void {
    this.#failed.update((weeks) => {
      const next = new Set(weeks);
      if (failed) {
        next.add(week);
      } else {
        next.delete(week);
      }
      return next;
    });
  }

  #set({ week, meals, unplanned }: Menu): void {
    for (const meal of meals) {
      this.#attempts.delete(contentKey(meal));
    }
    const entries = Object.entries(this.#menus()).filter(([other]) => other !== week);
    entries.push([week, { meals, unplanned }]);
    const current = this.#current();
    const near = this.#shown ? [-7, 0, 7].map((days) => addDays(this.#shown!, days)) : [];
    const held = new Set([current, ...near]);
    while (entries.length > KEPT_WEEKS) {
      entries.splice(
        entries.findIndex(([other]) => !held.has(other)),
        1,
      );
    }
    const menus = Object.fromEntries(entries);
    this.#menus.set(menus);
    const owner = this.#owner.id();
    if (owner) {
      void this.#storage.write(owner, 'menu', menus);
    }
  }

  #refresh(): void {
    void this.#load(this.#current());
    if (this.#shown) {
      void this.#load(this.#shown);
    }
  }

  async #restore(member: string): Promise<void> {
    const generation = this.#generation;
    this.#restoring.set(true);
    const kept = await this.#storage.read(member, 'menu');
    if (generation === this.#generation) {
      this.#restoring.set(false);
      if (typeof kept === 'object') {
        this.#menus.update((menus) => ({ ...kept, ...menus }));
      }
    }
  }

  #follow(ready: boolean, member: string | undefined, doubted: boolean): void {
    if (!ready || (this.#member && this.#member !== member)) {
      this.#clear();
    }
    if (!ready) {
      return;
    }
    if (!this.#member && member) {
      this.#member = member;
      void this.#restore(member);
    }
    if (!doubted) {
      this.#refresh();
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#member = undefined;
    this.#lane = Promise.resolve();
    this.#shown = undefined;
    this.#restoring.set(false);
    this.#queued.clear();
    this.#attempts.clear();
    for (const key of [...this.#stretches.keys()]) {
      this.#settle(key);
    }
    this.#menus.set({});
    this.#failed.set(new Set());
    this.#busy.set(new Set());
    this.#failure.set(undefined);
  }
}
