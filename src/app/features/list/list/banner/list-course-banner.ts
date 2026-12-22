import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

import { UiCourseBanner } from '@joanroucoux/listo-ui/course-banner';

const TICK_MS = 30_000;

const elapsed = (minutes: number): string => {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}` : `${minutes / 60} h`;
};

@Component({
  selector: 'app-list-course-banner',
  imports: [UiCourseBanner],
  template: `<ui-course-banner [shopper]="shopper()" [since]="since()" />`,
  host: { class: 'block' },
})
export class ListCourseBanner {
  readonly startedAt = input.required<string>();
  readonly shopper = input<string>();

  readonly #now = signal(Date.now());

  protected readonly since = computed(() =>
    elapsed(Math.max(1, Math.floor((this.#now() - Date.parse(this.startedAt())) / 60_000))),
  );

  constructor() {
    const timer = setInterval(() => this.#now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
