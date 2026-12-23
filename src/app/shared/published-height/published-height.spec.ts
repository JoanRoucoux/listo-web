import { render } from '@testing-library/angular';
import { vi } from 'vitest';

import { PublishedHeight } from './published-height';

describe('PublishedHeight', () => {
  const open = (): ReturnType<typeof render> =>
    render('<div appPublishedHeight="--bar"></div>', { imports: [PublishedHeight] });

  afterEach(() => vi.unstubAllGlobals());

  it('publishes the height of its element while it lasts', async () => {
    const disconnected = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly measure: () => void) {}
        observe(element: HTMLElement): void {
          Object.defineProperty(element, 'offsetHeight', { value: 96 });
          this.measure();
        }
        disconnect = disconnected;
      },
    );

    const view = await open();
    expect(document.documentElement.style.getPropertyValue('--bar')).toBe('96px');

    view.fixture.destroy();
    expect(disconnected).toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue('--bar')).toBe('');
  });

  it('does without an observer', async () => {
    vi.stubGlobal('ResizeObserver', undefined);

    await open();

    expect(document.documentElement.style.getPropertyValue('--bar')).toBe('');
  });
});
