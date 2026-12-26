import { focusFirst } from './menu-focus';

describe('focusFirst', () => {
  const host = document.createElement('div');

  beforeEach(() => {
    host.innerHTML = '<button id="one">one</button><button id="two">two</button>';
    document.body.append(host);
  });

  afterEach(() => host.remove());

  it('should give the focus to the first selector found, when nothing holds it', () => {
    focusFirst(host, ['#gone', '#two', '#one']);

    expect(document.activeElement).toHaveTextContent('two');
  });

  it('should leave the focus where it is', () => {
    host.querySelector<HTMLElement>('#one')!.focus();

    focusFirst(host, ['#two']);

    expect(document.activeElement).toHaveTextContent('one');
  });
});
