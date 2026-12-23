import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import type { Notebook } from '@core/api-client/listoAPI.schemas';
import { NotebookStore } from '@core/notebook/notebook-store';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/menu/fr.json';
import { MenuStreak } from './menu-streak';

describe('MenuStreak', () => {
  const load = vi.fn();

  const notebook = signal<Partial<Notebook> | undefined>(undefined);

  const open = async (streak: number | undefined): Promise<void> => {
    notebook.set(streak === undefined ? undefined : { streak });
    await render(MenuStreak, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'menu/fr': french } })],
      providers: [provideTranslocoScope('menu'), { provide: NotebookStore, useValue: { notebook, load } }],
    });
    TestBed.tick();
  };

  it.each([
    [5, '5 semaines bouclées d’affilée', 'bouclées d’affilée'],
    [1, '1 semaine bouclée', 'bouclée'],
  ])('should tell a streak of %i', async (streak, label, words) => {
    await open(streak);

    expect(load).toHaveBeenCalled();
    expect(await screen.findByRole('img', { name: label })).toBeInTheDocument();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.getByText(/Une semaine est bouclée quand/)).toBeInTheDocument();
  });

  it('should encourage without any block of zero', async () => {
    await open(0);

    expect(await screen.findByText(/pour boucler cette semaine et lancer votre série/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText(/0/)).not.toBeInTheDocument();
  });

  it('should show nothing while the notebook is unknown', async () => {
    await open(undefined);

    expect(screen.queryByText(/boucl/)).not.toBeInTheDocument();
  });

  it.each([
    [0, 1],
    [400, 0],
  ])('should come late only on a page still at its top: scrolled by %i', async (scrollTop, blocks) => {
    const main = document.body.appendChild(document.createElement('main'));
    main.id = 'main-content';
    Object.defineProperty(main, 'scrollTop', { value: scrollTop });
    await open(undefined);

    notebook.set({ streak: 5 });
    TestBed.tick();

    expect(screen.queryAllByRole('img')).toHaveLength(blocks);
    main.remove();
  });

  it('should follow the streak it shows, even on a scrolled page', async () => {
    const main = document.body.appendChild(document.createElement('main'));
    main.id = 'main-content';
    Object.defineProperty(main, 'scrollTop', { value: 400 });
    await open(5);

    notebook.set({ streak: 6 });
    TestBed.tick();

    expect(await screen.findByRole('img', { name: '6 semaines bouclées d’affilée' })).toBeInTheDocument();
    main.remove();
  });
});
