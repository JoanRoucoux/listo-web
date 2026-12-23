import { UiItemRow } from '@joanroucoux/listo-ui/item-row';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import { ListStaysCheckedDirective } from './list-stays-checked-directive';

describe('ListStaysCheckedDirective', () => {
  it('should let a row be checked but never unchecked by a touch', async () => {
    await render('<button appListStaysChecked mode="pick" type="button" ui-item-row name="Riz"></button>', {
      imports: [ListStaysCheckedDirective, UiItemRow],
    });
    const row = screen.getByRole('button', { name: /Riz/ });

    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(row);

    expect(row).toHaveAttribute('aria-pressed', 'true');
  });
});
