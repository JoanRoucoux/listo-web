import { signal } from '@angular/core';

import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import type { Aisle } from '@core/api-client/listoAPI.schemas';

import { AisleChoice } from './aisle-choice';

describe('AisleChoice', () => {
  it('should offer every aisle, those of the store first, and keep the choice', async () => {
    const aisle = signal<Aisle | undefined>(undefined);
    await render('<app-aisle-choice [order]="[\'drinks\']" [(aisle)]="aisle" />', {
      imports: [AisleChoice],
      componentProperties: { aisle },
    });

    const options = screen.getAllByRole('button');
    expect(options).toHaveLength(8);
    expect(options[0]).toHaveAccessibleName('Boissons');
    await userEvent.click(screen.getByRole('button', { name: 'Frais' }));

    expect(aisle()).toBe('fresh');
    expect(screen.getByRole('button', { name: 'Frais' })).toHaveAttribute('aria-pressed', 'true');
    expect(options[0]).toHaveAttribute('aria-pressed', 'false');
  });
});
