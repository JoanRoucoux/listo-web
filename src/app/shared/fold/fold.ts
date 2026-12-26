import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';

import { playMotion, sendOff } from '@joanroucoux/listo-ui/motion';

import { Stillness } from '@shared/stillness/stillness';

const MOTION = { duration: '--dur-medium', easing: '--ease-move' } as const;
const CLIP = 'inset(-8px -8px 0)';

@Directive({ selector: '[appFold]' })
export class Fold {
  readonly appFold = input.required<string>();
  readonly appFoldOpens = input(false);
  readonly appFoldWaits = input(false);

  readonly #closing = new Set<Animation>();
  #stillness = inject(Stillness);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observer = new MutationObserver((changes) => this.#follow(changes));
    observer.observe(host, { childList: true, subtree: true });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(() => {
      const pressed = this.#stillness.pressed();
      const touched = this.#stillness.touched();
      this.#closing.forEach((animation) =>
        pressed || (touched && !animation.currentTime) ? animation.pause() : animation.play(),
      );
    });
  }

  #wait(animation: Animation | undefined): Animation | undefined {
    if (animation && this.appFoldWaits()) {
      const drop = (): boolean => this.#closing.delete(animation);
      animation.finished.then(drop, drop);
      this.#closing.add(animation);
      if (this.#stillness.touched()) {
        animation.pause();
      }
    }
    return animation;
  }

  #follow(changes: MutationRecord[]): void {
    const removed = changes.filter(({ removedNodes: [node] }) => this.#matches(node) && !node.isConnected);
    const added = changes.flatMap(({ addedNodes }) => [...addedNodes]).filter((node) => this.#matches(node));

    if (removed.length === 1 && added.length <= Number(this.appFoldOpens())) {
      this.#close(removed[0]!);
    }
    if (this.appFoldOpens() && added.length === 1) {
      const [node] = added as HTMLElement[];
      const { height, paddingBlock, marginBottom } = getComputedStyle(node!);
      const open = { height, paddingBlock, marginBottom, opacity: 1, clipPath: CLIP };
      const played = playMotion(node!, [this.#shut(0), open], MOTION);
      played?.finished.then(
        () => played.cancel(),
        () => undefined,
      );
    }
  }

  #close({ removedNodes, target, nextSibling }: MutationRecord): void {
    const node = removedNodes[0] as HTMLElement;
    if (!target.isConnected || (nextSibling && nextSibling.parentNode !== target)) {
      return;
    }
    sendOff(
      node,
      () => target.insertBefore(node, nextSibling),
      () => {
        const { height, paddingBlock, marginBottom } = getComputedStyle(node);
        const gap = parseFloat(getComputedStyle(target as Element).rowGap) || 0;
        const open = { height, paddingBlock, marginBottom, opacity: 1, clipPath: CLIP };
        const played = playMotion(node, [open, this.#shut(gap)], MOTION);
        return node.matches('[data-at-once]') || node.querySelector('[data-at-once]') ? played : this.#wait(played);
      },
    );
  }

  #shut(gap: number): Keyframe {
    return { height: '0px', paddingBlock: '0px', marginBottom: `${-gap}px`, opacity: 0, clipPath: CLIP };
  }

  #matches(node: Node | undefined): node is HTMLElement {
    return node instanceof HTMLElement && !('leaving' in node.dataset) && node.matches(this.appFold());
  }
}
