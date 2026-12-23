import { render } from '@testing-library/angular';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import { RecipeEditorBar } from './recipe-editor-bar';

describe('RecipeEditorBar', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should give the page its height, as it changes, and take it back', async () => {
    let resize = (): void => undefined;
    const disconnect = vi.fn<() => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          resize = changed;
        }
        observe(): void {
          resize();
        }
        disconnect = disconnect;
      },
    );
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(219);
    const view = await render(RecipeEditorBar, {
      imports: [getTranslocoTestingModule()],
      inputs: { outdated: false, label: 'save', disabled: false },
    });

    expect(document.documentElement.style.getPropertyValue('--editor-bar')).toBe('219px');
    view.fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue('--editor-bar')).toBe('');
  });
});
