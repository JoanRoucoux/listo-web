import { screen } from '@testing-library/angular';
import { vi } from 'vitest';

import { COOK, CURRY, api, click, open } from './recipe-cook-page-harness';

const AT = '2026-12-23T18:00:00.5Z';
const NOTEBOOK = 'GET /api/notebook';
const BOOK = {
  streak: 1,
  weekListDone: true,
  weekMenuDone: true,
  stickers: [
    { code: 'ten-cooked', earnedAt: AT, progress: 10, goal: 10 },
    { code: 'first-import', earnedAt: '2026-12-01T10:00:00Z', progress: 1, goal: 1 },
  ],
};

const finish = async (): Promise<void> => {
  await click('Suivant');
  await click('Suivant');
  await click('J’ai cuisiné');
};

describe('RecipeCookPage, the stickers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('should show the sticker this very cooking earned, and no older one', async () => {
    await open();
    api.on(COOK, { body: { ...CURRY, cookedCount: 4, lastCookedAt: AT } });
    api.on(NOTEBOOK, { body: BOOK });

    await finish();

    expect(await screen.findByText('Nouvel autocollant')).toBeInTheDocument();
    expect(screen.getAllByText('10 recettes cuisinées')).not.toHaveLength(0);
    expect(screen.queryByText('Premier import')).not.toBeInTheDocument();
  });

  it('should show no sticker on a cooking still waiting for the network', async () => {
    await open();
    api.on(COOK, 'offline');
    api.on(NOTEBOOK, { body: BOOK });

    await finish();
    await vi.waitFor(() => expect(api.routes()).toContain(COOK));

    expect(api.routes()).not.toContain(NOTEBOOK);
    expect(screen.queryByText('Nouvel autocollant')).not.toBeInTheDocument();
  });

  it('should not take an earlier cooking for one still waiting for the network', async () => {
    const before = '2026-12-01T10:00:00Z';
    await open({ recipes: [{ ...CURRY, lastCookedAt: before }] });
    api.on(COOK, 'offline');
    api.on(NOTEBOOK, { body: BOOK });

    await finish();
    await vi.waitFor(() => expect(api.routes()).toContain(COOK));

    expect(api.routes()).not.toContain(NOTEBOOK);
    expect(screen.queryByText('Premier import')).not.toBeInTheDocument();
  });

  it('should read the notebook once for one cooking', async () => {
    await open();
    api.on(COOK, { body: { ...CURRY, cookedCount: 4, lastCookedAt: AT } });
    api.on(NOTEBOOK, { body: BOOK });

    await finish();
    await screen.findByText('Nouvel autocollant');

    expect(api.routes().filter((route) => route === NOTEBOOK)).toHaveLength(1);
  });
});
