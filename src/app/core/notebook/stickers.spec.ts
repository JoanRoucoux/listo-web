import type { Sticker } from '@core/api-client/listoAPI.schemas';

import french from '../../../../public/i18n/notebook/fr.json';
import { STICKER_LOOKS, earnedDay, earnedShortDay, freshAt, knownStickers } from './stickers';

const sticker = (code: string, earnedAt?: string): Sticker =>
  ({ code, earnedAt, progress: earnedAt ? 1 : 0, goal: 1 }) as Sticker;

describe('stickers', () => {
  it('should skip a code this version does not know and keep the order of the server', () => {
    const shown = knownStickers([sticker('express'), sticker('from-the-future'), sticker('first-list')]);

    expect(shown.map(({ code }) => code)).toEqual(['express', 'first-list']);
  });

  it('should keep as fresh the stickers earned at that very instant, however it is written', () => {
    const earned = [
      sticker('first-list', '2026-12-23T10:00:00.123456Z'),
      sticker('express', '2026-12-23T11:00:00.123456+01:00'),
      sticker('together', '2026-12-20T10:00:00Z'),
      sticker('well-ordered'),
    ];

    expect(freshAt(earned, '2026-12-23T10:00:00.123456Z').map(({ code }) => code)).toEqual(['first-list', 'express']);
    expect(freshAt(earned, '2026-12-23T10:00:00.124Z')).toEqual([]);
    expect(freshAt(earned, '2026-12-23T10:00:00.122Z')).toEqual([]);
    expect(freshAt(earned, '2026-12-23T10:00:01Z')).toEqual([]);
    expect(freshAt(earned, undefined)).toEqual([]);
  });

  it('should tell the local day in words, with the year when it is not this one', () => {
    expect(earnedDay('2026-12-01T12:00:00Z', '2026-12-23')).toBe('1er décembre');
    expect(earnedDay('2025-11-15T12:00:00Z', '2026-12-23')).toBe('15 novembre 2025');
    expect(earnedShortDay('2026-11-15T12:00:00Z', '2026-12-23')).toBe('15 nov.');
    expect(earnedShortDay('2025-12-01T12:00:00Z', '2026-12-23')).toBe('1er déc. 2025');
  });

  const TOLD = [
    [
      'first-list',
      'round',
      'mark',
      'r-fl',
      'Première liste',
      'Le foyer a terminé sa première liste de courses.',
      'Terminez une première liste de courses.',
      'Une liste à terminer',
    ],
    [
      'together',
      'pill',
      'mark',
      undefined,
      'Foyer réuni',
      'Une deuxième personne a rejoint le foyer.',
      'Invitez une deuxième personne dans le foyer.',
      '{{progress}} sur {{goal}} personnes',
    ],
    [
      'nothing-forgotten',
      'round',
      'mark',
      'r-frais',
      'Zéro oubli',
      'Une liste d’au moins 5 articles pris a été terminée sans aucun article reporté deux fois de suite.',
      'Prenez au moins 5 articles et terminez sans reporter deux fois de suite le même article.',
      'Sans report répété',
    ],
    [
      'ten-cooked',
      'pill',
      'mark',
      'r-epi',
      '10 recettes cuisinées',
      'Dix recettes ont été notées comme cuisinées par le foyer.',
      'Notez dix recettes comme cuisinées.',
      '{{progress}} sur {{goal}} cuisinées',
    ],
    [
      'menu-kept',
      'round',
      'accent',
      undefined,
      'Menu tenu',
      'Tous les repas prévus pour une semaine ont été cuisinés.',
      'Cuisinez tous les repas prévus pour une semaine.',
      'Une semaine de menu',
    ],
    [
      'second-store',
      'pill',
      'mark',
      'r-hyg',
      'Nouveau magasin',
      'Un deuxième magasin a sa propre liste.',
      'Créez un deuxième magasin.',
      '{{progress}} sur {{goal}} magasins',
    ],
    [
      'first-import',
      'round',
      'mark',
      'r-surg',
      'Premier import',
      'Une recette a été importée depuis un lien.',
      'Importez une recette depuis un lien.',
      'Une recette à importer',
    ],
    [
      'five-weeks',
      'pill',
      'mark',
      undefined,
      '5 semaines',
      'Cinq semaines d’affilée avec liste terminée et menu cuisiné.',
      'Bouclez la liste et le menu cinq semaines d’affilée.',
      '{{progress}} sur {{goal}} semaines',
    ],
    [
      'early-bird',
      'round',
      'mark',
      'r-boul',
      'Lève-tôt',
      'Des courses ont été terminées avant 9\u202fh.',
      'Terminez des courses avant 9\u202fh.',
      'Avant 9\u202fh',
    ],
    [
      'twenty-recipes',
      'pill',
      'mark',
      'r-fl',
      '20 recettes',
      'Le foyer a ajouté vingt recettes.',
      'Ajoutez vingt recettes.',
      '{{progress}} sur {{goal}} recettes',
    ],
    [
      'well-ordered',
      'round',
      'mark',
      'r-epi',
      'Rangé',
      'L’ordre des rayons a été réglé pour un magasin.',
      'Réglez l’ordre des rayons d’un magasin.',
      'Des rayons à ranger',
    ],
    [
      'clever-cupboard',
      'pill',
      'mark',
      'r-bois',
      'Placard malin',
      'Dix articles sont restés décochés en vérifiant le placard.',
      'Laissez dix articles décochés en vérifiant le placard.',
      '{{progress}} sur {{goal}} décochés',
    ],
    [
      'something-new',
      'round',
      'mark',
      'r-fl',
      'Du neuf',
      'Dix recettes différentes ont été cuisinées.',
      'Cuisinez dix recettes différentes.',
      '{{progress}} sur {{goal}} différentes',
    ],
    [
      'golden-menu',
      'pill',
      'accent',
      undefined,
      'Menu en or',
      'Le menu a été tenu quatre semaines de suite.',
      'Tenez le menu quatre semaines de suite.',
      '{{progress}} sur {{goal}} semaines',
    ],
    [
      'express',
      'round',
      'mark',
      'r-frais',
      'Express',
      'Des courses d’au moins 5 articles pris ont duré entre 5 et 20 minutes.',
      'Prenez au moins 5 articles et terminez vos courses entre 5 et 20 minutes.',
      'Entre 5 et 20 min',
    ],
    [
      'ten-weeks',
      'pill',
      'mark',
      undefined,
      '10 semaines',
      'Dix semaines d’affilée avec liste terminée et menu cuisiné.',
      'Bouclez la liste et le menu dix semaines d’affilée.',
      '{{progress}} sur {{goal}} semaines',
    ],
    [
      'bigger-household',
      'round',
      'mark',
      'r-hyg',
      'Foyer élargi',
      'Une troisième personne a rejoint le foyer.',
      'Invitez une troisième personne dans le foyer.',
      '{{progress}} sur {{goal}} personnes',
    ],
    [
      'three-stores',
      'pill',
      'mark',
      'r-surg',
      'Trois magasins',
      'Le foyer a eu trois magasins.',
      'Créez un troisième magasin.',
      '{{progress}} sur {{goal}} magasins',
    ],
    [
      'fifty-recipes',
      'round',
      'mark',
      'r-epi',
      '50 recettes',
      'Le foyer a ajouté cinquante recettes.',
      'Ajoutez cinquante recettes.',
      '{{progress}} sur {{goal}} recettes',
    ],
    [
      'fifty-lists',
      'pill',
      'mark',
      'r-boul',
      '50 listes',
      'Cinquante listes de courses ont été terminées.',
      'Terminez cinquante listes de courses.',
      '{{progress}} sur {{goal}} listes',
    ],
    [
      'favourites',
      'round',
      'accent',
      undefined,
      'Fétiches',
      'Cinq recettes ont été cuisinées au moins cinq fois chacune.',
      'Cuisinez cinq recettes au moins cinq fois chacune.',
      '{{progress}} sur {{goal}} recettes',
    ],
    [
      'morning-person',
      'pill',
      'mark',
      'r-boul',
      'Matinal',
      'Les courses ont été terminées cinq fois avant 9\u202fh.',
      'Terminez cinq fois les courses avant 9\u202fh.',
      '{{progress}} sur {{goal}} avant 9\u202fh',
    ],
    [
      'full-menu',
      'round',
      'mark',
      'r-bois',
      'Menu complet',
      'Les sept jours d’une semaine ont eu un repas prévu ou des restes.',
      'Prévoyez un repas ou des restes pour chacun des sept jours d’une semaine.',
      '{{progress}} sur {{goal}} jours',
    ],
    [
      'as-a-team',
      'pill',
      'mark',
      'r-entr',
      'À plusieurs',
      'Cinq listes ont été terminées avec plusieurs personnes au magasin.',
      'Terminez cinq listes avec plusieurs personnes du foyer au magasin.',
      '{{progress}} sur {{goal}} à plusieurs',
    ],
  ] as const;

  it.each(TOLD)('should word and draw %s as expected', (code, shape, tone, aisle, name, done, todo, note) => {
    expect(french.stickers[code]).toEqual({ name, done, todo, note });
    expect(STICKER_LOOKS[code]).toEqual(aisle ? { shape, tone, aisle } : { shape, tone });
  });

  it('should word and draw those and no other', () => {
    const codes = TOLD.map(([code]) => code).sort();

    expect(Object.keys(french.stickers).sort()).toEqual(codes);
    expect(Object.keys(STICKER_LOOKS).sort()).toEqual(codes);
  });
});
