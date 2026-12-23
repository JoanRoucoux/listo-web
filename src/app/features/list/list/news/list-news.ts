import { Component, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';

import { UiToast } from '@joanroucoux/listo-ui/toast';
import { TranslocoPipe } from '@jsverse/transloco';

import { aisleName, aisleTone } from '@core/catalogue/aisle-tones';
import { type News, ShoppingListStore } from '@core/shopping-list/shopping-list-store';

import { ListFeedbackStore } from '../../feedback/list-feedback-store';

const SHOWN_MS = 4_000;

@Component({
  selector: 'app-list-news',
  imports: [TranslocoPipe, UiToast],
  templateUrl: './list-news.html',
  host: { class: 'contents' },
})
export class ListNews {
  #shoppingList = inject(ShoppingListStore);
  #feedback = inject(ListFeedbackStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #old = this.#shoppingList.news();

  readonly muted = input(false);
  readonly closed = output<void>();

  readonly #latest = signal<News | undefined>(undefined);

  protected readonly shown = computed(() => {
    const news = this.#latest();
    if (!news || this.muted() || this.#feedback.removal() || this.#feedback.notice()) {
      return undefined;
    }
    return {
      by: news.by,
      name: news.item.name,
      title: news.type === 'item-added' ? 'list.news.added' : 'list.news.taken',
      tone: aisleTone(news.item.aisle),
      aisle: aisleName(news.item.aisle),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const news = this.#shoppingList.news();
      if (!news) {
        this.#latest.set(undefined);
      } else if (news !== this.#old) {
        this.#latest.set(news);
        const timer = setTimeout(() => this.#leave(), SHOWN_MS);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  #leave(): void {
    const { nativeElement } = this.#element;
    if (nativeElement.contains(nativeElement.ownerDocument.activeElement)) {
      this.close();
    } else {
      this.#latest.set(undefined);
    }
  }

  protected close(): void {
    this.#latest.set(undefined);
    this.closed.emit();
  }
}
