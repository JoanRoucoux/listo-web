import { TestBed } from '@angular/core/testing';

import { TranslocoService } from '@jsverse/transloco';

import { getTranslocoTestingModule } from '@shared/testing/transloco-testing';

import accountFrench from '../../../../public/i18n/account/fr.json';
import enrolmentFrench from '../../../../public/i18n/enrolment/fr.json';
import french from '../../../../public/i18n/fr.json';
import listFrench from '../../../../public/i18n/list/fr.json';
import onboardingFrench from '../../../../public/i18n/onboarding/fr.json';
import recipesFrench from '../../../../public/i18n/recipes/fr.json';
import storesFrench from '../../../../public/i18n/stores/fr.json';

const paths = (texts: object, prefix = ''): string[] =>
  Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : paths(value, `${prefix}${key}.`),
  );

const EVERY = {
  french,
  accountFrench,
  enrolmentFrench,
  listFrench,
  onboardingFrench,
  recipesFrench,
  storesFrench,
};

const keysWithPlaceholders = (texts: object): [string, string[]][] =>
  paths(texts).flatMap((path) => {
    const text = path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], texts);
    const names = [...(text as string).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(([, name]) => name!);
    return names.length ? [[path, names]] : [];
  });

describe('translations', () => {
  it('should put a name made of braces into every sentence as it is', () => {
    const texts: object = Object.assign({}, ...Object.entries(EVERY).map(([scope, value]) => ({ [scope]: value })));
    TestBed.configureTestingModule({ imports: [getTranslocoTestingModule({ langs: { fr: texts } })] });
    const translation = TestBed.inject(TranslocoService);
    const sentences = keysWithPlaceholders(texts);

    expect(sentences.map(([key]) => key)).toEqual(
      expect.arrayContaining(['listFrench.article.removeTitle', 'recipesFrench.addedBy']),
    );
    for (const [key, names] of sentences) {
      const params = Object.fromEntries(names.map((name) => [name, '{{name}}']));
      expect(translation.translate(key, params)).toContain('{{name}}');
    }
  });

  it.each(Object.entries(EVERY))('should override for an iPhone only texts that exist: %s', (_, texts) => {
    const { iphone = {}, ...base } = texts as { iphone?: object };

    expect(paths(base)).toEqual(expect.arrayContaining(paths(iphone)));
  });
});
