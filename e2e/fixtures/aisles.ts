import type { Page } from '@playwright/test';

const EVERY = ['fruits-vegetables', 'fresh', 'grocery', 'frozen', 'hygiene', 'bakery', 'drinks', 'cleaning'];

export const unfoldAisles = (page: Page): Promise<void> =>
  page.addInitScript((aisles) => {
    if (!localStorage.getItem('listo.aisles-open')) {
      localStorage.setItem('listo.aisles-open', JSON.stringify(aisles));
    }
  }, EVERY);
