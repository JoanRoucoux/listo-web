import { DOCUMENT } from '@angular/common';
import { Component, Injector, afterNextRender, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map } from 'rxjs';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import { ExpiringToast } from '@shared/toast/expiring-toast';
import { ShownUndos } from '@shared/toast/shown-undos';

import { type KitchenTimer, KitchenTimers } from '../kitchen-timers';

@Component({
  selector: 'app-timer-alert',
  imports: [ExpiringToast, TranslocoPipe, UiToast],
  templateUrl: './timer-alert.html',
})
export class TimerAlert {
  #timers = inject(KitchenTimers);
  #router = inject(Router);
  #shownUndos = inject(ShownUndos);
  #document = inject(DOCUMENT);
  #injector = inject(Injector);

  readonly #url = toSignal(
    this.#router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(({ urlAfterRedirects }) => urlAfterRedirects),
    ),
    { initialValue: this.#router.url },
  );

  protected readonly ended = computed(() => {
    const path = this.#url().split('?')[0];
    return this.#timers.all().find(({ left, recipeId }) => !left && path !== RECIPES_PATHS.cook(recipeId));
  });
  protected readonly stopped = this.#timers.stopped;
  protected readonly covering = computed(() => this.#shownUndos.count() > 0);

  protected see({ id, recipeId, servings, mealId }: KitchenTimer): void {
    void this.#router.navigate([RECIPES_PATHS.cook(recipeId)], {
      queryParams: { servings, [RECIPES_PATHS.timerParam]: id, [RECIPES_PATHS.mealParam]: mealId },
    });
  }

  protected close({ id }: KitchenTimer): void {
    this.#timers.stop(id);
  }

  protected restore(): void {
    const { id } = this.stopped()!;
    this.#timers.restore();
    afterNextRender(() => this.#keepFocus(id), { injector: this.#injector });
  }

  protected forget(): void {
    this.#timers.forgetStopped();
  }

  #keepFocus(id: string): void {
    const { activeElement, body } = this.#document;
    if (activeElement === body) {
      const target =
        this.#document.querySelector<HTMLElement>(`#main-content [data-timer-id="${id}"]`) ??
        this.#document.querySelector<HTMLElement>('#main-content h1[tabindex]');
      target?.focus();
    }
  }
}
