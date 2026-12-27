import { type Page } from '@playwright/test';

type Kept = Record<string, unknown>;

export const kept = (page: Page): Promise<Kept> =>
  page.evaluate(
    () =>
      new Promise<Kept>((resolve) => {
        const opening = indexedDB.open('listo');
        opening.onsuccess = () => {
          const database = opening.result;
          const store = database.transaction('kept').objectStore('kept');
          const keys = store.getAllKeys();
          const values = store.getAll();
          values.onsuccess = () => {
            database.close();
            resolve(Object.fromEntries(keys.result.map((key, at) => [String(key), values.result[at].value])));
          };
        };
      }),
  );
