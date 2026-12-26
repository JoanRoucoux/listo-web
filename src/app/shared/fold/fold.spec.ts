import { Component, signal } from '@angular/core';

import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { Fold } from './fold';

@Component({
  imports: [Fold],
  template: `
    <div appFold="[data-panel]" [appFoldOpens]="opens()" [appFoldWaits]="waits()">
      <ul style="row-gap: 16px">
        @for (name of names(); track name) {
          <li data-panel>{{ name }}</li>
        }
      </ul>
    </div>
  `,
})
class Host {
  readonly names = signal(['Lait', 'Pain', 'Beurre']);
  readonly opens = signal(false);
  readonly waits = signal(false);
}

type Played = {
  text: string;
  frames: Keyframe[];
  finish: () => void;
  cancel: ReturnType<typeof vi.fn>;
  running: boolean;
};

describe('Fold', () => {
  const { matchMedia } = window;
  let played: Played[];

  beforeEach(() => {
    played = [];
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    Element.prototype.animate = function (this: Element, frames) {
      const cancel = vi.fn();
      let one!: Played;
      const finished = new Promise<void>((finish) => {
        one = { text: this.textContent!, frames: frames as Keyframe[], finish, cancel, running: true };
        played.push(one);
      });
      const run = (running: boolean) => (): void => void (one.running = running);
      return { finished, cancel, pause: run(false), play: run(true) } as unknown as Animation;
    };
  });

  afterEach(() => {
    window.matchMedia = matchMedia;
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  const start = async (names: string[], opens = false): Promise<void> => {
    const { fixture } = await render(Host);
    fixture.componentInstance.opens.set(opens);
    await fixture.whenStable();
    fixture.componentInstance.names.set(names);
    await fixture.whenStable();
  };

  const texts = (): string[] => [...document.querySelectorAll('li')].map((item) => item.textContent!);

  it('should fold the removed element where it stood, out of reach, then drop it', async () => {
    await start(['Lait', 'Beurre']);

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(played.map(({ text }) => text)).toEqual(['Pain']);
    expect(played[0]!.frames[1]).toMatchObject({ height: '0px', marginBottom: '-16px', opacity: 0 });

    played[0]!.finish();
    await vi.waitFor(() => expect(texts()).toEqual(['Lait', 'Beurre']));
  });

  it('should fold the last element too', async () => {
    await start(['Lait', 'Pain']);

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
  });

  it.each([
    ['several removals', ['Lait']],
    ['one replaced by another', ['Lait', 'Pain', 'Riz']],
    ['a new order', ['Beurre', 'Lait', 'Pain']],
    ['another list', ['Riz', 'Thon', 'Sel']],
    ['an addition', ['Lait', 'Pain', 'Beurre', 'Riz']],
  ])('should play nothing for %s', async (_, names) => {
    await start(names);

    expect(played).toEqual([]);
    expect(texts()).toEqual(names);
  });

  it('should open an added element when asked, then give it its own height back', async () => {
    await start(['Lait', 'Pain', 'Beurre', 'Riz'], true);

    expect(played.map(({ text }) => text)).toEqual(['Riz']);
    expect(played[0]!.frames[0]).toMatchObject({ height: '0px', opacity: 0 });
    played[0]!.finish();
    await vi.waitFor(() => expect(played[0]!.cancel).toHaveBeenCalled());
  });

  it('should fold one panel while the other opens', async () => {
    await start(['Lait', 'Pain', 'Riz'], true);

    expect(played.map(({ text }) => text)).toEqual(['Beurre', 'Riz']);
  });

  it('should fold a second element while the first one still folds', async () => {
    const { fixture } = await render(Host);
    for (const names of [['Lait', 'Beurre'], ['Beurre']]) {
      fixture.componentInstance.names.set(names);
      await fixture.whenStable();
    }

    expect(texts()).toEqual(['Lait', 'Pain', 'Beurre']);
    expect(played.map(({ text }) => text)).toEqual(['Pain', 'Lait']);
    played.forEach(({ finish }) => finish());
    await vi.waitFor(() => expect(texts()).toEqual(['Beurre']));
  });

  describe('while it waits', () => {
    const running = (): boolean[] => played.map((one) => one.running);
    const point = (type: string): boolean => document.dispatchEvent(new Event(type));

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => vi.useRealTimers());

    const remove = async (...lists: string[][]): Promise<() => void> => {
      const { fixture } = await render(Host);
      fixture.componentInstance.waits.set(true);
      for (const names of lists) {
        fixture.componentInstance.names.set(names);
        fixture.detectChanges();
        await Promise.resolve();
        vi.advanceTimersByTime(300);
      }
      return () => fixture.destroy();
    };

    it('should keep the rows still until nothing has left for a moment, then fold them together', async () => {
      await remove(['Lait', 'Beurre'], ['Beurre']);

      expect(running()).toEqual([false, false]);
      vi.advanceTimersByTime(149);
      expect(running()).toEqual([false, false]);
      vi.advanceTimersByTime(1);
      expect(running()).toEqual([true, true]);
    });

    it.each(['pointerup', 'pointercancel'])('should stand still under a finger until %s', async (type) => {
      await remove(['Lait', 'Beurre']);
      vi.advanceTimersByTime(150);
      expect(running()).toEqual([true]);

      point('pointerdown');
      vi.advanceTimersByTime(2000);
      expect(running()).toEqual([false]);

      point(type);
      vi.advanceTimersByTime(449);
      expect(running()).toEqual([false]);
      vi.advanceTimersByTime(1);
      expect(running()).toEqual([true]);
    });

    it('should wait for the finger when an element leaves under it', async () => {
      const { fixture } = await render(Host);
      fixture.componentInstance.waits.set(true);
      point('pointerdown');
      fixture.componentInstance.names.set(['Lait', 'Beurre']);
      fixture.detectChanges();
      await Promise.resolve();
      vi.advanceTimersByTime(2000);

      expect(running()).toEqual([false]);
      point('pointerup');
      vi.advanceTimersByTime(450);
      expect(running()).toEqual([true]);
    });

    it('should let go of what has folded, and of the page once destroyed', async () => {
      const destroy = await remove(['Lait', 'Beurre']);
      vi.advanceTimersByTime(150);
      played[0]!.finish();
      await vi.waitFor(() => expect(texts()).toEqual(['Lait', 'Beurre']));

      point('pointerdown');
      expect(running()).toEqual([true]);
      point('pointerup');
      destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it.each([[['Lait', 'Beurre']], [['Lait', 'Pain', 'Beurre', 'Riz']]])(
    'should play nothing under reduced motion (%s)',
    async (names) => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true });

      await start(names, true);

      expect(played).toEqual([]);
      expect(texts()).toEqual(names);
    },
  );
});
