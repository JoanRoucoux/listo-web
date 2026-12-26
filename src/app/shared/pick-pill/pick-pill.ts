import { Component, input, output } from '@angular/core';

import { UiIcon } from '@joanroucoux/listo-ui/icon';

@Component({
  selector: 'app-pick-pill',
  imports: [UiIcon],
  template: `
    <button
      class="press type-label flex min-h-(--control) max-w-full cursor-pointer items-center gap-2 rounded-(--radius-pill) border-0 py-1 pr-4 pl-1 text-left wrap-anywhere text-(--r-ink) shadow-(--lift)"
      type="button"
      [attr.aria-pressed]="pressed() ?? null"
      [style.background]="'var(--' + tone() + ')'"
      (click)="picked.emit()"
    >
      <span
        aria-hidden="true"
        class="grid size-(--disc) shrink-0 place-items-center rounded-(--radius-round)"
        [class]="pressed() ? 'bg-(--mark) text-(--mark-ink)' : 'bg-(--r-ink) text-(--die)'"
      >
        <ui-icon [name]="pressed() ? 'check' : 'plus'" [size]="16" [strokeWidth]="3" />
      </span>
      {{ label() }}
    </button>
  `,
  host: { class: 'flex max-w-full' },
})
export class PickPill {
  readonly tone = input.required<string>();
  readonly label = input.required<string>();
  readonly pressed = input<boolean>();

  readonly picked = output<void>();
}
