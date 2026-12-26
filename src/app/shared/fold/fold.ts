import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

import { playMotion, sendOff } from '@joanroucoux/listo-ui/motion';

const MOTION = { duration: '--dur-medium', easing: '--ease-move' } as const;
const CLIP = 'inset(-8px -8px 0)';
const QUIET = 450;

@Directive({ selector: '[appFold]' })
export class Fold {
  readonly appFold = input.required<string>();
  readonly appFoldOpens = input(false);
  readonly appFoldWaits = input(false);

  readonly #closing = new Set<Animation>();
  #pressed = false;
  #quiet: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observer = new MutationObserver((changes) => this.#follow(changes));
    observer.observe(host, { childList: true, subtree: true });
    const document = host.ownerDocument;
    const press = (): void => this.#press();
    const release = (): void => this.#release();
    document.addEventListener('pointerdown', press);
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      clearTimeout(this.#quiet);
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
    });
  }

  #press(): void {
    this.#pressed = true;
    clearTimeout(this.#quiet);
    this.#closing.forEach((animation) => animation.pause());
  }

  #release(): void {
    if (this.#pressed) {
      this.#pressed = false;
      this.#rest();
    }
  }

  #rest(): void {
    clearTimeout(this.#quiet);
    this.#quiet = setTimeout(() => this.#closing.forEach((animation) => animation.play()), QUIET);
  }

  #wait(animation: Animation | undefined): Animation | undefined {
    if (animation && this.appFoldWaits()) {
      const drop = (): boolean => this.#closing.delete(animation);
      animation.finished.then(drop, drop);
      this.#closing.add(animation);
      this.#closing.forEach((other) => other.pause());
      if (!this.#pressed) {
        this.#rest();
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
        return this.#wait(playMotion(node, [open, this.#shut(gap)], MOTION));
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
