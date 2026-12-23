import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { Article } from '@core/api-client/listoAPI.schemas';

import { article } from '@shared/testing/list-fixtures';
import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import french from '../../../../../../public/i18n/list/fr.json';
import { ListUsual } from './list-usual';

const RICE = article('rice', 'Riz', { aisle: 'grocery', unit: 'weight', usualQuantity: 500 }) as Article;

describe('ListUsual', () => {
  it('should stay checked when a row already added is touched again', async () => {
    const picked = vi.fn();
    await render(ListUsual, {
      imports: [getTranslocoTestingModule({ langs: { fr: {}, 'list/fr': french } })],
      inputs: { articles: [{ article: RICE, added: true }] },
      on: { picked },
    });
    const row = screen.getByRole('button', { name: /^Riz/ });
    expect(row).toHaveTextContent('500 g');

    await userEvent.click(row);

    expect(row).toHaveAttribute('aria-pressed', 'true');
  });
});
