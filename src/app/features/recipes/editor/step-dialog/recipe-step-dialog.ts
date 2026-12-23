import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { TranslocoPipe } from '@jsverse/transloco';

import { MAX_STEP } from '../../recipe-draft';
import { RecipeDiscardDialog } from '../discard-dialog/recipe-discard-dialog';

@Component({
  selector: 'app-recipe-step-dialog',
  imports: [RecipeDiscardDialog, TranslocoPipe, UiButton, UiSheet, UiSheetActions],
  templateUrl: './recipe-step-dialog.html',
  host: { class: 'contents' },
})
export class RecipeStepDialog {
  readonly number = input.required<number>();
  readonly text = input<string>();
  readonly held = input(false);

  readonly typing = output<string | undefined>();

  readonly kept = output<string>();
  readonly removed = output<void>();
  readonly closed = output<void>();

  #element = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly maxStep = MAX_STEP;
  protected readonly typed = linkedSignal(() => this.text() ?? '');
  protected readonly asking = signal(false);

  readonly #changed = computed(() => this.typed().trim() !== (this.text() ?? ''));

  constructor() {
    afterRenderEffect(() => {
      this.typed();
      const area = this.#element.nativeElement.querySelector('textarea')!;
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight}px`;
    });
  }

  protected type(event: Event): void {
    this.typed.set((event.target as HTMLTextAreaElement).value);
    this.typing.emit(this.#changed() ? this.typed().trim() : undefined);
  }

  protected keep(): void {
    this.kept.emit(this.typed().trim());
  }

  protected close(): void {
    if (this.#changed()) {
      this.asking.set(true);
    } else {
      this.closed.emit();
    }
  }

  protected answered(drop: boolean): void {
    this.asking.set(false);
    if (drop) {
      this.closed.emit();
    }
  }
}
