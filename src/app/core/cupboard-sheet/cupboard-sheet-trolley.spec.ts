import { screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { ALEX, listItem, takenBy } from '@shared/testing/list-fixtures';

import {
  ADDITION,
  LIME,
  RICE,
  amount,
  closed,
  cta,
  open,
  posted,
  row,
  servingsChanged,
} from './cupboard-sheet-harness';

describe('CupboardSheet and what is already there', () => {
  beforeEach(() => {
    closed.mockReset();
    servingsChanged.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('says that an article already in the trolley goes back to take', async () => {
    await open({
      lines: [LIME, RICE],
      items: [listItem('lime', { articleId: 'a-Citron', quantity: 5, recipeIds: ['curry'], ...takenBy(ALEX) })],
    });

    expect(row('Citron')).toHaveTextContent('Dans le caddie : ×5, sera à reprendre');
    expect(row('Citron')).toHaveAttribute('aria-pressed', 'true');
    expect(amount('Citron')).toHaveTextContent(/^×2$/);
    await userEvent.click(cta());

    expect(await screen.findByText(/1 nouvel article/)).toHaveTextContent('1 article à reprendre');
  });

  it('counts several articles to take back together', async () => {
    await open({
      lines: [LIME, RICE],
      items: [
        listItem('lime', { articleId: 'a-Citron', ...takenBy(ALEX) }),
        listItem('rice', { articleId: 'a-Riz', unit: 'weight', quantity: 500, ...takenBy(ALEX) }),
      ],
    });
    await userEvent.click(cta());

    expect(await screen.findByText(/2 articles à reprendre/)).toBeInTheDocument();
  });

  it('leaves no error behind when it is closed while the failure is on its way', async () => {
    let release: (reply?: { status: number }) => void = () => undefined;
    const view = await open({ before: (next) => (release = next.hold(ADDITION)) });
    await userEvent.click(cta());
    await vi.waitFor(() => expect(posted()).toHaveLength(1));

    view.fixture.destroy();
    release({ status: 503 });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
});
