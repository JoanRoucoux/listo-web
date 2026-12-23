import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, firstValueFrom, fromEvent, merge } from 'rxjs';

import { RecipeService } from '@core/api-client/recipe/recipe.service';
import { problemStatus } from '@core/api-problem/problem-code';
import { UpdateHold } from '@core/pwa/update-hold';
import { SessionStore } from '@core/session/session-store';
import { ListEvents } from '@core/shopping-list/list-events';
import { Backoff } from '@core/shopping-list/retry-delays';
import { UNANSWERED, answerMayBeLost } from '@core/shopping-list/server-list';
import { DeviceOwner } from '@core/storage/device-owner';
import { DeviceStorage } from '@core/storage/device-storage';
import { WritesLock } from '@core/storage/writes-lock';

import { RecipesStore } from './recipes-store';

export type Cooking = { recipeId: string; mutationId: string; at: string; mealId?: string };

const REQUEST = { timeout: 10_000 };
const REMEMBERED_MS = 29 * 86_400_000;
const SERVER_ERRORS = 3;

@Injectable({ providedIn: 'root' })
export class CookingOutbox {
  #recipeService = inject(RecipeService);
  #recipes = inject(RecipesStore);
  #sessionStore = inject(SessionStore);
  #updateHold = inject(UpdateHold);
  #owner = inject(DeviceOwner);
  #storage = inject(DeviceStorage);
  #lock = inject(WritesLock);
  #document = inject(DOCUMENT);

  readonly #queue = signal<readonly Cooking[]>([]);
  readonly #sent = signal<ReadonlySet<string>>(new Set());
  readonly #answers = signal<ReadonlyMap<string, string>>(new Map());
  readonly #retry = new Backoff();

  #generation = 0;
  #member: string | undefined;
  #restored = false;
  #sending = false;
  #serverErrors = 0;
  #stored: Promise<void> | undefined;

  constructor() {
    effect(() => {
      const ready = this.#sessionStore.status() === 'ready';
      const member = this.#owner.id();
      const doubted = this.#owner.doubted();
      untracked(() => this.#follow(ready, member, doubted));
    });

    const window = this.#document.defaultView!;
    merge(
      fromEvent(window, 'online'),
      fromEvent(this.#document, 'visibilitychange').pipe(filter(() => this.#document.visibilityState === 'visible')),
      inject(ListEvents).signals.pipe(filter(({ kind }) => kind === 'opened')),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.#send());

    inject(DestroyRef).onDestroy(() => this.#clear());
  }

  waiting(recipeId: string): number {
    return this.#queue().filter((cooking) => cooking.recipeId === recipeId).length;
  }

  covers(mealId: string): boolean {
    return this.#sent().has(mealId) || this.#queue().some((cooking) => cooking.mealId === mealId);
  }

  answeredAt(mutationId: string): string | undefined {
    return this.#answers().get(mutationId);
  }

  add(recipeId: string, mealId?: string): string {
    const cooking = { recipeId, mealId, mutationId: crypto.randomUUID(), at: new Date().toISOString() };
    this.#update((queue) => [...queue, cooking]);
    void this.#send();
    return cooking.mutationId;
  }

  #follow(ready: boolean, member: string | undefined, doubted: boolean): void {
    if (!ready || (this.#member && this.#member !== member)) {
      this.#clear();
    }
    if (!ready || !member) {
      return;
    }
    if (!this.#member) {
      this.#member = member;
      void this.#restore(member);
    } else if (!doubted) {
      void this.#send();
    }
  }

  async #restore(member: string): Promise<void> {
    const generation = this.#generation;
    const holds = await this.#lock.held;
    const kept = holds ? await this.#storage.read(member, 'cookings') : undefined;
    if (generation !== this.#generation) {
      return;
    }
    this.#restored = true;
    const fresh = (Array.isArray(kept) ? kept : []).filter(({ at }) => Date.now() - Date.parse(at) <= REMEMBERED_MS);
    this.#update((queue) => [...fresh, ...queue]);
    void this.#send();
  }

  #update(change: (queue: readonly Cooking[]) => readonly Cooking[]): void {
    this.#queue.update(change);
    if (this.#restored && this.#lock.holding() && this.#owner.id() === this.#member) {
      this.#stored = this.#storage.write(this.#member!, 'cookings', this.#queue());
    }
  }

  async #send(): Promise<void> {
    const generation = this.#generation;
    const own = this.#owner.id() === this.#member && !this.#owner.doubted();
    if (this.#sending || !this.#restored || !own || !this.#queue().length) {
      return;
    }
    this.#sending = true;
    this.#retry.cancel();
    await this.#stored;
    if (generation !== this.#generation) {
      return;
    }
    const { recipeId, mutationId, mealId } = this.#queue()[0]!;
    let answered = true;
    try {
      const recipe = await this.#updateHold.during(() =>
        firstValueFrom(this.#recipeService.cookRecipe(recipeId, { mutationId, mealId }, REQUEST)),
      );
      if (generation === this.#generation) {
        this.#recipes.put(recipe);
        const { lastCookedAt } = recipe;
        if (lastCookedAt) {
          this.#answers.update((answers) => new Map(answers).set(mutationId, lastCookedAt));
        }
        if (mealId) {
          this.#sent.update((sent) => new Set(sent).add(mealId));
        }
      }
    } catch (error) {
      answered = !answerMayBeLost(error);
      if (!UNANSWERED.includes(problemStatus(error)) && ++this.#serverErrors >= SERVER_ERRORS) {
        answered = true;
      }
    }
    if (generation !== this.#generation) {
      return;
    }
    this.#sending = false;
    if (answered) {
      this.#serverErrors = 0;
      this.#retry.reset();
      this.#update((queue) => queue.filter((cooking) => cooking.mutationId !== mutationId));
      void this.#send();
    } else {
      this.#retry.later(() => void this.#send());
    }
  }

  #clear(): void {
    this.#generation += 1;
    this.#member = undefined;
    this.#restored = false;
    this.#sending = false;
    this.#serverErrors = 0;
    this.#stored = undefined;
    this.#retry.reset();
    this.#queue.set([]);
    this.#sent.set(new Set());
    this.#answers.set(new Map());
  }
}
