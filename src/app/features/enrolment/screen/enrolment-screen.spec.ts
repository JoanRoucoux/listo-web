import { render, screen } from '@testing-library/angular';

import { EnrolmentScreen } from './enrolment-screen';

describe('EnrolmentScreen', () => {
  it('should show the logo alone without a heading', async () => {
    await render(EnrolmentScreen);

    expect(screen.getByRole('heading', { level: 1, name: 'Listo' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  });

  it('should introduce the step', async () => {
    await render(EnrolmentScreen, { inputs: { eyebrow: 'Bienvenue', heading: 'Titre', text: 'Texte' } });

    expect(screen.getByRole('heading', { level: 2, name: 'Titre' })).toBeInTheDocument();
    expect(screen.getByText('Bienvenue')).toBeInTheDocument();
    expect(screen.getByText('Texte')).toBeInTheDocument();
  });
});
