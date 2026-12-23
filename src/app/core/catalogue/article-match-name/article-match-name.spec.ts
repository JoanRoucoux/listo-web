import { render, screen } from '@testing-library/angular';

import { ArticleMatchName } from './article-match-name';

describe('ArticleMatchName', () => {
  it('should write the whole name, the part typed set apart', async () => {
    const match = { before: 'Huile ', match: 'd’ol', after: 'ive' };
    const { fixture } = await render(ArticleMatchName, { inputs: { match } });

    expect(fixture.nativeElement).toHaveTextContent('Huile d’olive');
    expect(screen.getByText('Huile')).toHaveClass('text-(--muted)');
    expect(screen.getByText('ive')).toHaveClass('text-(--muted)');
  });
});
