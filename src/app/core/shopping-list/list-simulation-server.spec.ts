import { ALEX, fakeHousehold } from './list-simulation-server';

describe('fakeHousehold', () => {
  it('should give a new pack article its word, on the line too', () => {
    const household = fakeHousehold(1);

    household.add(
      ALEX,
      { mutationId: 'k1', article: { name: 'Riz', aisle: 'fresh', unit: 'pack' }, quantity: 1 },
      's1',
    );
    household.add(
      ALEX,
      { mutationId: 'k2', article: { name: 'Ail', aisle: 'fresh', unit: 'pack', packWord: 'tête' }, quantity: 1 },
      's1',
    );

    expect(household.items('s1').map(({ packWord }) => packWord)).toEqual(['paquet', 'tête']);
    expect(household.articles().map(({ packWord }) => packWord)).toEqual([undefined, 'paquet', 'tête']);
  });

  it('should tell its listeners that the recipes changed', () => {
    const household = fakeHousehold(1);
    const heard: string[] = [];
    household.listeners.push(({ type }) => heard.push(type));

    household.recipesChanged(ALEX);

    expect(heard).toEqual(['recipes-changed']);
  });

  it('should add one more of an article that is already on the list', () => {
    const household = fakeHousehold(1);

    household.addSeveral(ALEX, 's1', ['art0']);
    household.addSeveral(ALEX, 's1', ['art0']);

    expect(household.items('s1').map(({ quantity }) => quantity)).toEqual([2]);
  });
});
