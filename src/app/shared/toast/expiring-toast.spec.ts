import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ExpiringToast } from './expiring-toast';

describe('ExpiringToast', () => {
  const expired = vi.fn();

  const open = (): ReturnType<typeof render> =>
    render(
      `<div [appExpiringToast]="about" (expired)="expired()"><button>Annuler</button></div><button>Ailleurs</button>`,
      { imports: [ExpiringToast], componentProperties: { about: 'first', expired } },
    );

  beforeEach(() => {
    expired.mockReset();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => vi.useRealTimers());

  it('expires after twenty seconds left alone, counted again for another subject', async () => {
    const view = await open();
    await vi.advanceTimersByTimeAsync(19_000);
    await view.rerender({ componentProperties: { about: 'second', expired } });
    await vi.advanceTimersByTimeAsync(19_000);
    expect(expired).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(expired).toHaveBeenCalledOnce();
  });

  it('stays while it holds the focus or the pointer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await open();

    await user.tab();
    await vi.advanceTimersByTimeAsync(30_000);
    await user.hover(screen.getByRole('button', { name: 'Annuler' }));
    await user.tab();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(expired).not.toHaveBeenCalled();

    await user.unhover(screen.getByRole('button', { name: 'Annuler' }));
    await vi.advanceTimersByTimeAsync(21_000);
    expect(expired).toHaveBeenCalledOnce();
  });
});
