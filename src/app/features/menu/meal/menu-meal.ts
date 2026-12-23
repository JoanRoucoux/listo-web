import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiStepper } from '@joanroucoux/listo-ui/stepper';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe } from '@jsverse/transloco';

import type { StretchRefusal } from '@core/menu/week';

import { RECIPES_PATHS } from '@features/recipes/contract/recipes-paths';

import type { SlotView } from '../menu-days';

@Component({
  selector: 'app-menu-meal',
  imports: [RouterLink, TranslocoPipe, UiButton, UiIconButton, UiStepper, UiTag],
  templateUrl: './menu-meal.html',
  host: { class: 'block' },
})
export class MenuMeal {
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  readonly view = input.required<SlotView>();
  readonly past = input.required<boolean>();
  readonly offline = input.required<boolean>();
  readonly busy = input.required<boolean>();

  readonly stretched = output<number>();
  readonly removed = output<void>();
  readonly cooked = output<void>();

  protected readonly meal = computed(() => this.view().meal!);
  protected readonly recipePath = RECIPES_PATHS.detail;
  protected readonly cookPath = RECIPES_PATHS.cook;
  protected readonly cookState = { fromMenu: true };
  protected readonly blocked = linkedSignal<string, StretchRefusal | undefined>({
    source: () => `${this.meal().id} ${this.view().most}`,
    computation: () => undefined,
  });

  protected change(asked: number, stepper: UiStepper): void {
    const { count, most, refusal } = this.view();
    if (asked === count) {
      return;
    }
    if (this.busy() || asked > most) {
      stepper.value.set(count);
      if (asked > most) {
        this.blocked.set(refusal);
      }
      return;
    }
    this.blocked.set(undefined);
    this.stretched.emit(asked);
    this.#keepFocus();
  }

  #keepFocus(): void {
    afterNextRender(
      () => {
        const host = this.#element.nativeElement;
        const { activeElement, body } = host.ownerDocument;
        if (activeElement === body || (activeElement as HTMLButtonElement).disabled) {
          host.querySelector<HTMLElement>('ui-stepper button:enabled')?.focus();
        }
      },
      { injector: this.#injector },
    );
  }
}
