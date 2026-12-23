import { TestBed } from '@angular/core/testing';

import { TranslocoService } from '@jsverse/transloco';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

const FRENCH = {
  shelf: 'Rayon de {{ name }}',
  two: '{{first}} puis {{second}}',
  brand: 'Listo',
  welcome: 'Bienvenue dans {{brand}}',
  empty: '[{{nothing}}]',
  nested: { row: 'Ajouter {{name}}' },
};

describe('SinglePassTranspiler', () => {
  const open = (): TranslocoService => {
    TestBed.configureTestingModule({ imports: [getTranslocoTestingModule({ langs: { fr: FRENCH } })] });
    return TestBed.inject(TranslocoService);
  };

  it('should never read a value again for placeholders', () => {
    const translation = open();

    expect(translation.translate('shelf', { name: '{{name}}' })).toBe('Rayon de {{name}}');
    expect(translation.translate('two', { first: '{{second}}', second: '{{first}}' })).toBe(
      '{{second}} puis {{first}}',
    );
    expect(translation.translate('shelf', { name: '$& {{name}} $1' })).toBe('Rayon de $& {{name}} $1');
  });

  it('should still follow a key of the file, and drop an unknown placeholder', () => {
    const translation = open();

    expect(translation.translate('welcome')).toBe('Bienvenue dans Listo');
    expect(translation.translate('empty')).toBe('[]');
    expect(translation.translate('shelf', { name: 2 })).toBe('Rayon de 2');
    expect(translation.translateObject('nested', { row: { name: '{{name}}' } })).toEqual({
      row: 'Ajouter {{name}}',
    });
  });
});
