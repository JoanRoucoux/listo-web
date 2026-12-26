import { Component, Injector, afterNextRender, computed, inject, input, signal } from '@angular/core';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { type SegmentedValue, UiSegmented } from '@joanroucoux/listo-ui/segmented';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Meal } from '@core/api-client/listoAPI.schemas';
import { type MenuFailure, MenuStore } from '@core/menu/menu-store';
import { Today } from '@core/menu/today';
import { addDays, dayLabel, mondayOf, slotIndex, weekSlots, weekdayName } from '@core/menu/week';

const NO_DAY = '';
const SAID: readonly MenuFailure[] = ['offline', 'unreachable', 'slot', 'recipe'];

const capitalised = (word: string): string => word.charAt(0).toLocaleUpperCase('fr') + word.slice(1);

@Component({
  selector: 'app-cupboard-evening',
  imports: [TranslocoPipe, UiAlert, UiSegmented],
  templateUrl: './cupboard-evening.html',
})
export class CupboardEvening {
  #menu = inject(MenuStore);
  #today = inject(Today);
  #translocoService = inject(TranslocoService);
  #injector = inject(Injector);

  readonly recipeId = input.required<string>();

  readonly #week = computed(() => mondayOf(this.#today.day()));
  readonly #planned = signal<string | undefined>(undefined);
  readonly #asked = signal<ReadonlySet<string>>(new Set());
  protected readonly chosen = signal(NO_DAY);
  protected readonly failure = signal<string | undefined>(undefined);
  #sending = false;

  readonly #meals = computed(() => this.#menu.meals(this.#week()));
  readonly #mine = computed(() => this.#meals()?.find(({ id }) => id === this.#planned()));

  protected readonly already = computed(() => {
    const today = this.#today.day();
    const next = this.#menu.meals(addDays(this.#week(), 7)) ?? [];
    const meal = [...(this.#meals() ?? []), ...next]
      .filter((other) => other.recipeId === this.recipeId() && !this.#own(other))
      .filter((other) => other.day >= today && !this.#menu.cooked(other))
      .sort((one, other) => one.day.localeCompare(other.day))[0];
    return meal && this.#when(meal);
  });

  readonly #evenings = computed(() => {
    const week = this.#week();
    const today = this.#today.day();
    const meals = this.#meals();
    if (!meals) {
      return [];
    }
    const slots = weekSlots(
      week,
      meals.filter((meal) => !this.#own(meal)),
    );
    return Array.from({ length: 7 }, (_, offset) => addDays(week, offset)).filter(
      (day) => day >= today && !slots[slotIndex(week, { day, slot: 'evening' })],
    );
  });

  protected readonly options = computed(() => {
    const evenings = this.#evenings();
    return evenings.length
      ? [
          ...evenings.map((day) => ({ value: day, label: capitalised(weekdayName(day)) })),
          { value: NO_DAY, label: this.#translocoService.translate('cupboard.evening.none') },
        ]
      : [];
  });

  protected readonly hint = computed(() => {
    const day = this.chosen();
    return day ? { key: 'cupboard.evening.planned', when: this.#when({ day, slot: 'evening' }) } : undefined;
  });

  constructor() {
    afterNextRender(() => {
      this.#menu.watch(addDays(this.#week(), 7));
      this.#menu.watch(this.#week());
    });
  }

  protected async choose(value: SegmentedValue | undefined): Promise<void> {
    this.chosen.set(value as string);
    this.failure.set(undefined);
    if (this.#sending) {
      return;
    }
    this.#sending = true;
    while (this.chosen() !== (this.#mine()?.day ?? NO_DAY)) {
      if (!(await this.#move(this.chosen()))) {
        await this.#back();
        break;
      }
    }
    this.#sending = false;
  }

  async #move(day: string): Promise<boolean> {
    const before = this.#mine();
    let after: Meal | undefined;
    if (day) {
      const recipeId = this.recipeId();
      this.#asked.update((asked) => new Set(asked).add(day));
      if (!(await this.#menu.plan({ recipeId, day, slot: 'evening', meals: 1 }))) {
        return false;
      }
      after = this.#meals()!.find((meal) => meal.recipeId === recipeId && meal.day === day && meal.slot === 'evening');
    }
    if (before && !(await this.#menu.remove(before))) {
      this.#said();
      if (after) {
        await this.#menu.remove(after);
      }
      return false;
    }
    this.#planned.set(after?.id);
    return true;
  }

  #own({ recipeId, day, slot }: Meal): boolean {
    return recipeId === this.recipeId() && slot === 'evening' && this.#asked().has(day);
  }

  async #back(): Promise<void> {
    this.#said();
    await new Promise<void>((resolve) => afterNextRender(() => resolve(), { injector: this.#injector }));
    this.chosen.set(this.#mine()?.day ?? NO_DAY);
  }

  #said(): void {
    const reason = this.#menu.failure()?.reason;
    if (reason) {
      this.failure.set(SAID.includes(reason) ? reason : 'refused');
      this.#menu.dismiss();
    }
  }

  #when({ day, slot }: Pick<Meal, 'day' | 'slot'>): string {
    const named = mondayOf(day) === this.#week() ? weekdayName(day) : `${weekdayName(day)} ${dayLabel(day)}`;
    return this.#translocoService.translate(`cupboard.evening.${slot}`, { day: named });
  }
}
