import { provideTranslocoScope } from '@jsverse/transloco';
import { type RenderResult, fireEvent, render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import type { ListItem } from '@core/api-client/listoAPI.schemas';

import { listItem } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../../public/i18n/list/fr.json';
import { ListSections } from './list-sections';

const LEARNED = 'listo-swipe-lessons';

describe('ListSections teaching the swipe', () => {
  const animate = vi.fn(() => ({ finished: new Promise(() => undefined), cancel: vi.fn() }));

  const show = async (inputs: { shopping?: boolean; names?: string[] } = {}): Promise<RenderResult<ListSections>> => {
    const items = (inputs.names ?? ['Lait', 'Pain']).map((name) => listItem(name, { name })) as ListItem[];
    const view = await render(ListSections, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      providers: [provideTranslocoScope('list')],
      inputs: { sections: [{ aisle: 'fresh', items }], shopping: !!inputs.shopping },
    });
    await vi.advanceTimersByTimeAsync(1000);
    return view;
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
  });

  afterEach(() => {
    animate.mockClear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  });

  it('should show once what the first row hides', async () => {
    const { fixture } = await show();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LEARNED)).toBe('1');

    fixture.destroy();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['while shopping', { shopping: true }],
    ['without a row', { names: [] }],
  ])('should show nothing %s', async (_, inputs) => {
    await show(inputs);

    expect(animate).not.toHaveBeenCalled();
    expect(localStorage.getItem(LEARNED)).toBeNull();
  });

  it('should stop teaching once a row was opened', async () => {
    const { fixture } = await show();

    const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 };
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Lait/ }), finger);
    await vi.advanceTimersByTimeAsync(600);
    fixture.detectChanges();

    expect(localStorage.getItem(LEARNED)).toBe('3');
  });
});
