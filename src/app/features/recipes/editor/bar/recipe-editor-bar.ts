import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterNextRender, inject, input, output } from '@angular/core';

import { UiActionBar } from '@joanroucoux/listo-ui/action-bar';
import { UiAlert } from '@joanroucoux/listo-ui/alert';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { TranslocoPipe } from '@jsverse/transloco';

import type { RecipeFailure } from '@core/recipes/recipes-store';

@Component({
  selector: 'app-recipe-editor-bar',
  imports: [TranslocoPipe, UiActionBar, UiAlert, UiButton],
  templateUrl: './recipe-editor-bar.html',
  host: { class: 'contents' },
})
export class RecipeEditorBar {
  readonly failure = input<RecipeFailure>();
  readonly missing = input<string>();
  readonly outdated = input.required<boolean>();
  readonly label = input.required<string>();
  readonly disabled = input.required<boolean>();

  readonly save = output<void>();
  readonly read = output<void>();

  constructor() {
    const document = inject(DOCUMENT);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const Observer = document.defaultView!.ResizeObserver;
      if (!Observer) {
        return;
      }
      const bar = host.querySelector<HTMLElement>('ui-action-bar')!;
      const root = document.documentElement;
      const observer = new Observer(() => root.style.setProperty('--editor-bar', `${bar.offsetHeight}px`));
      observer.observe(bar);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        root.style.removeProperty('--editor-bar');
      });
    });
  }
}
