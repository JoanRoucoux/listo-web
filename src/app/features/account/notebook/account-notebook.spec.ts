import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import { vi } from 'vitest';

import type { Notebook, Sticker } from '@core/api-client/listoAPI.schemas';
import { NotebookStore } from '@core/notebook/notebook-store';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/account/fr.json';
import { AccountNotebook } from './account-notebook';

const sticker = (code: string, earned: boolean): Sticker =>
  ({ code, earnedAt: earned ? '2026-12-01T10:00:00Z' : undefined, progress: 1, goal: 1 }) as Sticker;

describe('AccountNotebook', () => {
  const load = vi.fn();

  const open = async (streak?: number, earned: string[] = []): Promise<void> => {
    const notebook = signal<Partial<Notebook> | undefined>(
      streak === undefined
        ? undefined
        : {
            streak,
            stickers: [...earned.map((code) => sticker(code, true)), sticker('express', false), sticker('later', true)],
          },
    );
    await render(AccountNotebook, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'account/fr': french } })],
      providers: [
        provideRouter([]),
        provideTranslocoScope('account'),
        { provide: NotebookStore, useValue: { notebook, load } },
      ],
    });
    TestBed.tick();
  };

  it.each([
    [5, ['first-list', 'together'], /2 autocollants/, '5 semaines d’affilée'],
    [1, ['first-list'], /1 autocollant/, '1 semaine bouclée'],
    [0, [], /0 autocollant(?!s)/, 'Une semaine bouclée lance la série'],
  ])('should count the stickers with a streak of %i', async (streak, earned, label, hint) => {
    await open(streak, earned);

    const link = await screen.findByRole('link', { name: label });
    expect(link).toHaveAttribute('href', '/notebook');
    expect(link).toHaveTextContent(hint);
    expect(load).toHaveBeenCalled();
  });

  it('should still lead to the notebook before it is read', async () => {
    await open();

    expect(await screen.findByRole('link', { name: /Les autocollants du foyer/ })).toHaveAttribute('href', '/notebook');
  });
});
