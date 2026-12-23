import accountFrench from '../../../../public/i18n/account/fr.json';
import enrolmentFrench from '../../../../public/i18n/enrolment/fr.json';
import french from '../../../../public/i18n/fr.json';
import listFrench from '../../../../public/i18n/list/fr.json';
import onboardingFrench from '../../../../public/i18n/onboarding/fr.json';
import storesFrench from '../../../../public/i18n/stores/fr.json';

const paths = (texts: object, prefix = ''): string[] =>
  Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : paths(value, `${prefix}${key}.`),
  );

describe('translations', () => {
  it.each(Object.entries({ french, accountFrench, enrolmentFrench, listFrench, onboardingFrench, storesFrench }))(
    'should override for an iPhone only texts that exist: %s',
    (_, texts) => {
      const { iphone = {}, ...base } = texts as { iphone?: object };

      expect(paths(base)).toEqual(expect.arrayContaining(paths(iphone)));
    },
  );
});
