import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { FormField, form, maxLength, pattern, required } from '@angular/forms/signals';

import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { TranslocoPipe } from '@jsverse/transloco';

import { StoreFormStore } from './store-form-store';
import { MAX_STORE_NAME } from './store-name';

const ELIDED = /^[aàâeéèêiîïoôuùûyh]/i;

@Component({
  selector: 'app-store-form',
  imports: [FormField, TranslocoPipe, UiAlert, UiButton, UiChip, UiField, UiInput],
  providers: [StoreFormStore],
  templateUrl: './store-form.html',
  host: { class: 'block' },
})
export class StoreForm {
  #store = inject(StoreFormStore);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #destroyRef = inject(DestroyRef);

  readonly created = output<void>();
  readonly cancelled = output<void>();
  readonly busy = output<boolean>();

  protected readonly copied = this.#store.copied;
  protected readonly suggestions = this.#store.suggestions;
  protected readonly pending = this.#store.pending;
  protected readonly refusal = this.#store.refusal;

  readonly #model = signal({ name: '' });
  protected readonly form = form(this.#model, (path) => {
    required(path.name);
    maxLength(path.name, MAX_STORE_NAME);
    pattern(path.name, /\S/);
  });
  protected readonly name = computed(() => this.#model().name.trim());
  protected readonly exists = computed(
    () => this.refusal() === 'exists' || (!this.pending() && this.#store.taken(this.name())),
  );
  protected readonly elided = computed(() => ELIDED.test(this.copied()!));

  constructor() {
    afterNextRender(() => this.#element.nativeElement.querySelector('input')!.focus());
  }

  protected suggest(name: string): void {
    this.#model.set({ name });
    this.refusal.set(undefined);
  }

  protected typed(): void {
    this.refusal.set(undefined);
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.form().valid() || this.pending() || this.exists()) {
      return;
    }
    this.busy.emit(true);
    const created = await this.#store.create(this.name());
    if (this.#destroyRef.destroyed) {
      return;
    }
    this.busy.emit(false);
    if (created) {
      this.created.emit();
    }
  }
}
