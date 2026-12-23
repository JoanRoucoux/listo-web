import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import type { Notebook, Sticker } from '@core/api-client/listoAPI.schemas';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/notebook/fr.json';
import { NotebookStore } from '../notebook-store';
import { FreshStickers } from './fresh-stickers';

const AT = '2026-12-23T10:00:00.5Z';

const sticker = (code: string, earnedAt?: string): Sticker => ({ code, earnedAt, progress: 1, goal: 1 }) as Sticker;

describe('FreshStickers', () => {
  const notebook = signal<Notebook | undefined>(undefined);
  const load = vi.fn();

  const open = async (at: string | undefined): Promise<Awaited<ReturnType<typeof render<FreshStickers>>>> => {
    const view = await render(FreshStickers, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'notebook/fr': french } })],
      providers: [
        provideRouter([]),
        provideTranslocoScope('notebook'),
        { provide: NotebookStore, useValue: { notebook, load } },
      ],
      inputs: { at },
    });
    TestBed.tick();
    return view;
  };

  beforeEach(() => {
    load.mockClear();
    notebook.set({
      streak: 0,
      weekListDone: false,
      weekMenuDone: false,
      stickers: [sticker('first-list', AT), sticker('express', '2026-12-01T10:00:00Z'), sticker('from-the-future', AT)],
    });
  });

  it('should show only the stickers earned at that moment and lead to the notebook', async () => {
    await open(AT);

    expect(load).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Nouvel autocollant')).toBeInTheDocument();
    expect(screen.getByText('Le foyer a terminé sa première liste de courses.')).toBeInTheDocument();
    expect(screen.queryByText(/moins de 20 minutes/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir le carnet' })).toHaveAttribute('href', '/notebook');
  });

  it('should ask for nothing and show nothing without a moment', async () => {
    await open(undefined);

    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText('Nouvel autocollant')).not.toBeInTheDocument();
  });

  it('should show nothing before the notebook is read', async () => {
    notebook.set(undefined);

    await open(AT);

    expect(screen.queryByText('Nouvel autocollant')).not.toBeInTheDocument();
  });

  it('should show every sticker of the same instant under one title, with one way to the notebook', async () => {
    notebook.set({
      streak: 0,
      weekListDone: false,
      weekMenuDone: false,
      stickers: [sticker('first-list', AT), sticker('express', AT), sticker('together', AT)],
    });

    await open(AT);

    expect(await screen.findAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByText('Nouveaux autocollants')).toHaveLength(1);
    expect(screen.queryByText('Nouvel autocollant')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Voir le carnet' })).toHaveLength(1);
  });
});
