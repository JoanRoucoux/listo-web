import { provideTranslocoScope } from '@jsverse/transloco';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../public/i18n/notebook/fr.json';
import { NotebookSheet } from './notebook-sheet';

describe('NotebookSheet', () => {
  it('should close from its button', async () => {
    const closed = vi.fn();
    await render(NotebookSheet, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'notebook/fr': french } })],
      providers: [provideTranslocoScope('notebook')],
      inputs: {
        sticker: {
          shape: 'round',
          tone: 'mark',
          earned: false,
          name: 'Express',
          title: 'Express (à débloquer)',
          rule: 'Faites vite.',
          when: 'Moins de 20 min',
        },
      },
      on: { closed },
    });

    await userEvent.click(screen.getAllByRole('button', { name: 'Fermer' }).at(-1)!);

    await userEvent.click(screen.getAllByRole('button', { name: 'Fermer' })[0]!);

    expect(closed).toHaveBeenCalledTimes(2);
  });
});
