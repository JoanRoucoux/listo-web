import { editAction, removeAction } from './row-actions';

describe('row actions', () => {
  it('changes in ink and removes in red', () => {
    expect(editAction('Modifier')).toEqual({ id: 'edit', label: 'Modifier', icon: 'pencil' });
    expect(removeAction('Retirer')).toEqual({ id: 'remove', label: 'Retirer', icon: 'trash', tone: 'danger' });
  });
});
