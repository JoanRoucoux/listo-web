import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent } from 'rxjs';

import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { DeviceOwner } from '@core/storage/device-owner';

import { KitchenBell } from './kitchen-bell';

export type TimerRequest = {
  recipeId: string;
  recipeName: string;
  servings: number;
  text: string;
  number: number;
  slot: number;
  mealId?: string;
};

export type KitchenTimer = TimerRequest & { id: string; endsAt: number; left: number };

type Running = Omit<KitchenTimer, 'left'>;

const TICK_MS = 250;
const HELD_AFTER_END_MS = 60_000;

export const clockOf = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const two = (value: number): string => String(value).padStart(2, '0');
  const rest = `${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
};

export const lengthOf = (seconds: number): string => {
  const parts: [number, string][] = [
    [Math.floor(seconds / 3600), 'h'],
    [Math.floor(seconds / 60) % 60, 'min'],
    [seconds % 60, 's'],
  ];
  return parts
    .filter(([value]) => value)
    .map(([value, unit]) => `${value} ${unit}`)
    .join(' ');
};

const leftOf = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000));

@Injectable({ providedIn: 'root' })
export class KitchenTimers {
  #bell = inject(KitchenBell);
  #sessionStore = inject(SessionStore);
  #owner = inject(DeviceOwner);
  #updateHold = inject(UpdateHold);

  readonly #running = signal<readonly Running[]>([]);
  readonly #stopped = signal<Running | undefined>(undefined);
  readonly #now = signal(Date.now());
  readonly #rang = signal<readonly string[]>([]);

  readonly all = computed<KitchenTimer[]>(() =>
    this.#running()
      .map((timer) => ({ ...timer, left: leftOf(timer.endsAt, this.#now()) }))
      .sort((one, other) => one.endsAt - other.endsAt),
  );
  readonly stopped = this.#stopped.asReadonly();
  readonly rang = this.#rang.asReadonly();

  #interval: ReturnType<typeof setInterval> | undefined;
  #told = new Set<string>();
  #member: string | undefined;

  constructor() {
    const document = inject(DOCUMENT);
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.#bell.resume();
        this.#look();
      });

    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      untracked(() => {
        if (!ready || (this.#member && this.#member !== member)) {
          this.#clear();
        }
        this.#member = ready ? member : undefined;
      });
    });

    const busy = computed(() => this.#running().some(({ endsAt }) => this.#now() - endsAt < HELD_AFTER_END_MS));
    effect((onCleanup) => {
      if (busy()) {
        onCleanup(this.#updateHold.acquire());
      }
    });

    inject(DestroyRef).onDestroy(() => clearInterval(this.#interval));
  }

  start(request: TimerRequest, seconds: number): void {
    this.#bell.arm();
    this.#now.set(Date.now());
    this.#rang.set([]);
    const timer = { ...request, id: crypto.randomUUID(), endsAt: Date.now() + seconds * 1000 };
    this.#running.update((running) => [...running.filter((other) => !this.#same(other, request)), timer]);
    const stopped = this.#stopped();
    if (stopped && this.#same(stopped, request)) {
      this.#stopped.set(undefined);
    }
    this.#watch();
  }

  stop(id: string): void {
    const timer = this.#running().find((other) => other.id === id);
    this.#stopped.set(timer && leftOf(timer.endsAt, Date.now()) ? timer : undefined);
    this.#running.update((running) => running.filter((other) => other.id !== id));
    this.#rest();
  }

  restore(): void {
    const timer = this.#stopped();
    if (timer) {
      this.#stopped.set(undefined);
      this.#now.set(Date.now());
      this.#running.update((running) => [...running, timer]);
      this.#watch();
    }
  }

  forgetStopped(): void {
    this.#stopped.set(undefined);
  }

  stopRecipe(recipeId: string): void {
    this.#running.update((running) => running.filter((timer) => timer.recipeId !== recipeId));
    if (this.#stopped()?.recipeId === recipeId) {
      this.#stopped.set(undefined);
    }
    this.#rest();
  }

  #same(timer: Running, { recipeId, text, number, slot }: TimerRequest): boolean {
    return timer.recipeId === recipeId && timer.text === text && timer.number === number && timer.slot === slot;
  }

  #watch(): void {
    this.#interval ??= setInterval(() => this.#look(), TICK_MS);
  }

  #look(): void {
    this.#now.set(Date.now());
    const ended = this.all().filter(({ left, id }) => !left && !this.#told.has(id));
    if (ended.length) {
      ended.forEach(({ id }) => this.#told.add(id));
      this.#rang.set(ended.map(({ id }) => id));
      this.#bell.ring();
    }
    this.#rest();
  }

  #rest(): void {
    if (this.#running().every(({ endsAt }) => Date.now() - endsAt >= HELD_AFTER_END_MS)) {
      clearInterval(this.#interval);
      this.#interval = undefined;
    }
  }

  #clear(): void {
    this.#running.set([]);
    this.#stopped.set(undefined);
    this.#rang.set([]);
    this.#told.clear();
    this.#rest();
  }
}
