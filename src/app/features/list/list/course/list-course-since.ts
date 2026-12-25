import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

const TICK_MS = 30_000;

const elapsed = (minutes: number): string => {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}` : `${minutes / 60} h`;
};

@Component({
  selector: 'app-list-course-since',
  imports: [TranslocoPipe],
  template: `{{ (shopper() ? 'list.course.by' : 'list.course.since') | transloco: { name: shopper(), time: time() } }}`,
})
export class ListCourseSince {
  readonly startedAt = input.required<string>();
  readonly shopper = input<string>();

  readonly #now = signal(Date.now());

  protected readonly time = computed(() =>
    elapsed(Math.max(1, Math.floor((this.#now() - Date.parse(this.startedAt())) / 60_000))),
  );

  constructor() {
    const timer = setInterval(() => this.#now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
