import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

@Directive({ selector: '[appPublishedHeight]' })
export class PublishedHeight {
  readonly appPublishedHeight = input.required<string>();

  constructor() {
    const document = inject(DOCUMENT);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const Observer = document.defaultView!.ResizeObserver;
      if (!Observer) {
        return;
      }
      const property = this.appPublishedHeight();
      const root = document.documentElement;
      const observer = new Observer(() => root.style.setProperty(property, `${element.offsetHeight}px`));
      observer.observe(element);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        root.style.removeProperty(property);
      });
    });
  }
}
