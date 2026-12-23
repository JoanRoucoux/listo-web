import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom } from 'rxjs';

import { ErrorCode, type Meal, type MealDraft, type Menu } from '@core/api-client/listoAPI.schemas';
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
import { mondayOf } from './week';

export type MenuFailure = 'offline' | 'unreachable' | 'slot' | 'meal' | 'recipe' | 'refused';

export type MealPlanning = Omit<MealDraft, 'mutationId'>;

type Menus = Readonly<Record<string, readonly Meal[]>>;

type Stretch = { timer: ReturnType<typeof setTimeout> | undefined; release: () => void };

const REQUEST = { timeout: 10_000 };
const KEPT_WEEKS = 12;
const DEBOUNCE_MS = 400;

const REFUSALS: Partial<Record<ErrorCode, MenuFailure>> = {
  [ErrorCode['slot-taken']]: 'slot',
  [ErrorCode['meal-not-found']]: 'meal',
  [ErrorCode['recipe-not-found']]: 'recipe',
};

export const slotKey = ({ day, slot }: Pick<Meal, 'day' | 'slot'>): string => `${day} ${slot}`;

const contentKey = ({ day, slot, recipeId }: Pick<Meal, 'day' | 'slot' | 'recipeId'>): string =>
  `${slotKey({ day, slot })} ${recipeId}`;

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
  readonly #failure = signal<{ key: string; reason: MenuFailure } | undefined>(undefined);

  readonly #watched = new Set<string>();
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
      const week = this.#current();
      untracked(() => this.#follow(ready, member, doubted, week));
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
    return this.#menus()[week];
  }

  failed(week: string): boolean {
    return this.meals(week) === undefined && this.#failed().has(week);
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
    this.#watched.add(week);
    void this.#load(week);
  }

  cook(meal: Meal): void {
    this.#outbox.add(meal.recipeId, meal.id);
  }

  async plan(planning: MealPlanning): Promise<boolean> {
    const content = contentKey(planning);
    const mutationId = this.#attempts.get(content) ?? crypto.randomUUID();
    const week = mondayOf(planning.day);
    this.#attempts.set(content, mutationId);
    const failure = await this.#write(slotKey(planning), week, async () => {
      const menu = await firstValueFrom(this.#menuService.planMeal({ ...planning, mutationId }, REQUEST));
      this.#attempts.delete(content);
      return menu;
    });
    if (failure && failure !== 'offline' && failure !== 'unreachable') {
      this.#attempts.delete(content);
    }
    return !failure;
  }

  stretch(meal: Meal, count: number, delay = DEBOUNCE_MS): void {
    const key = slotKey(meal);
    const waiting = this.#stretches.get(key);
    clearTimeout(waiting?.timer);
    this.#failure.set(undefined);
    this.#wanted.update((wanted) => new Map(wanted).set(key, count));
    this.#stretches.set(key, {
      release: waiting?.release ?? this.#updateHold.acquire(),
      timer: setTimeout(() => void this.#sendStretch(meal), delay),
    });
  }

  async remove(meal: Meal): Promise<boolean> {
    const key = slotKey(meal);
    const week = mondayOf(meal.day);
    this.#settle(key);
    const failure = await this.#write(key, week, async () => {
      await firstValueFrom(this.#menuService.removeMeal(meal.id, REQUEST));
      this.#attempts.delete(contentKey(meal));
      return { week, meals: this.#menus()[week]!.filter(({ id }) => id !== meal.id) };
    });
    return !failure;
  }

  async copy(from: string, to: string): Promise<number | MenuFailure> {
    const before = this.#menus()[to]?.length ?? 0;
    const failure = await this.#write('copy', to, () =>
      firstValueFrom(this.#menuService.copyWeek({ from, to }, REQUEST)),
    );
    return failure ?? this.#menus()[to]!.length - before;
  }

  async #sendStretch(meal: Meal): Promise<void> {
    const key = slotKey(meal);
    const week = mondayOf(meal.day);
    const count = this.wanted(meal);
    const current = this.#menus()[week]?.find(({ id }) => id === meal.id);
    if (current && current.meals !== count) {
      await this.#write(key, week, () =>
        firstValueFrom(this.#menuService.changeMeal(meal.id, { meals: count }, REQUEST)),
      );
    }
    this.#settle(key);
  }

  #settle(key: string): void {
    const stretch = this.#stretches.get(key);
    clearTimeout(stretch?.timer);
    stretch?.release();
    this.#stretches.delete(key);
    this.#wanted.update((wanted) => {
      const rest = new Map(wanted);
      rest.delete(key);
      return rest;
    });
  }

  async #write(key: string, week: string, send: () => Promise<Menu>): Promise<MenuFailure | undefined> {
    const generation = this.#generation;
    this.#failure.set(undefined);
    if (this.#owner.doubted()) {
      this.#failure.set({ key, reason: 'offline' });
      return 'offline';
    }
    this.#busy.update((busy) => new Set(busy).add(key));
    try {
      const menu = await this.#updateHold.during(() => this.#inTurn(send));
      if (generation === this.#generation) {
        this.#set(menu.week, menu.meals);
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
          rest.delete(key);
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
        const { meals } = await firstValueFrom(this.#menuService.getMenu({ week }, REQUEST));
        if (generation === this.#generation) {
          this.#set(week, meals);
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

  #set(week: string, meals: readonly Meal[]): void {
    for (const meal of meals) {
      this.#attempts.delete(contentKey(meal));
    }
    const entries = Object.entries(this.#menus()).filter(([other]) => other !== week);
    entries.push([week, meals]);
    const current = this.#current();
    while (entries.length > KEPT_WEEKS) {
      entries.splice(
        entries.findIndex(([other]) => other !== current),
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
    for (const week of new Set([this.#current(), ...this.#watched])) {
      void this.#load(week);
    }
  }

  async #restore(member: string): Promise<void> {
    const generation = this.#generation;
    const kept = await this.#storage.read(member, 'menu');
    if (generation === this.#generation && typeof kept === 'object') {
      this.#menus.update((menus) => ({ ...kept, ...menus }));
    }
  }

  #follow(ready: boolean, member: string | undefined, doubted: boolean, week: string): void {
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
      void this.#load(week);
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#member = undefined;
    this.#lane = Promise.resolve();
    this.#watched.clear();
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
