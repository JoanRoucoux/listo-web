export const focusFirst = (host: HTMLElement, selectors: readonly string[]): void => {
  const { activeElement, body } = host.ownerDocument;
  if (activeElement === body) {
    selectors
      .map((selector) => host.querySelector<HTMLElement>(selector))
      .find((element) => element)
      ?.focus();
  }
};
