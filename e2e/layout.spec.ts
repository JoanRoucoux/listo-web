import { type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures/base-test';
import { type ListoApi, member, mockListoApi } from './fixtures/listo-api';
import { ME, catalogue, emptyList, itemOf, shopping } from './fixtures/listo-list';

test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });

const LONG_NAME = 'Carrefour Market Lyon Part-Dieu Centre !';

const open = async (page: Page, setup: (api: ListoApi) => void, path = '/'): Promise<void> => {
  const api = member();
  setup(api);
  await mockListoApi(page, api);
  await page.goto(path);
};

const boxOf = async (target: Locator): Promise<{ x: number; y: number; width: number; height: number }> => {
  await expect(target).toBeVisible();
  return (await target.boundingBox())!;
};

const sideways = (page: Page): Promise<boolean> =>
  page.locator('main').evaluate((main) => main.scrollWidth > main.clientWidth);

const long = (api: ListoApi): void => {
  const at = new Date().toISOString();
  const items = Array.from({ length: 30 }, (_, index) => ({
    ...itemOf(catalogue()[index % 10]!, 1),
    id: `item-${index}`,
  }));
  Object.assign(items[0]!, { takenAt: at, takenBy: ME });
  api.list = emptyList({ first: false, startedAt: at, items });
};

test('keeps the sheet at the bottom of the screen over a long list', async ({ page }) => {
  await open(page, long);
  await expect(page.getByRole('button', { name: 'Terminer les courses' })).toBeAttached();

  expect(await page.evaluate(() => document.body.scrollHeight - document.body.clientHeight)).toBe(0);

  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = await boxOf(page.getByRole('dialog'));

  expect(Math.round(sheet.y + sheet.height)).toBe(page.viewportSize()!.height);
  expect(await page.evaluate(() => document.body.scrollTop)).toBe(0);
});

test('keeps the whole finish sheet on a phone held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, long);
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });

  for (const part of [
    sheet.getByRole('heading', { name: 'Terminer les courses ?' }),
    sheet.getByRole('button', { name: 'Fermer' }),
  ]) {
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  await sheet.getByRole('button', { name: 'Terminer et archiver' }).click();
  await expect(page.getByRole('dialog', { name: 'Liste archivée' })).toBeVisible();
});

type Tick = { row: string; hit: string | undefined };

const ticksAt = (sheet: Locator, share: number): Promise<{ reach: number; ticks: Tick[] }> =>
  sheet.evaluate((panel, part) => {
    const rows = [...panel.querySelectorAll('button[aria-pressed]')];
    let scroller = rows[0].parentElement!;
    while (scroller !== panel && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement!;
    }
    const reach = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTop = reach * part;
    const frame = scroller.getBoundingClientRect();

    const ticks = rows.flatMap((row) => {
      const box = row.querySelector('[ui-check]')!.getBoundingClientRect();
      const y = box.y + box.height / 2;
      const hit = document.elementFromPoint(box.x + box.width / 2, y)?.closest('button');
      return y < frame.top || y >= frame.bottom
        ? []
        : [{ row: row.textContent!, hit: hit?.getAttribute('aria-label') ?? hit?.textContent ?? undefined }];
    });
    return { reach, ticks };
  }, share);

test('scrolls the whole finish sheet with the wheel in a very short window', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 250 });
  await open(page, long);
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toBeVisible();
  await page.mouse.move(284, 180);

  await expect(async () => {
    await page.mouse.wheel(0, 600);
    await expect(sheet.getByRole('button', { name: 'Terminer et archiver' })).toBeInViewport({
      ratio: 1,
      timeout: 200,
    });
  }).toPass({ timeout: 10_000 });
});

test('keeps the shopping when a tap lands just under the articles', async ({ page }) => {
  await open(page, long);
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toBeVisible();
  await ticksAt(sheet, 0.5);
  const finish = (await sheet.getByRole('button', { name: 'Terminer et archiver' }).boundingBox())!;

  for (const above of [2, 6, 10]) {
    await page.mouse.click(finish.x + finish.width - 30, finish.y - above);
  }

  await expect(sheet).toBeVisible();
  expect(
    await sheet.locator('[data-sheet-actions]').evaluate((actions) => {
      const [first] = actions.children;
      return first.getBoundingClientRect().top - actions.previousElementSibling!.getBoundingClientRect().bottom;
    }),
  ).toBeGreaterThanOrEqual(12);
});

test('never lets the close button or the actions take the tap of a visible tick', async ({ page }) => {
  await open(page, long);
  await page.getByRole('button', { name: 'Terminer les courses' }).click();
  const sheet = page.getByRole('dialog', { name: 'Terminer les courses ?' });
  await expect(sheet).toBeVisible();

  for (let step = 0; step <= 60; step += 1) {
    const { reach, ticks } = await ticksAt(sheet, step / 60);
    expect(reach).toBeGreaterThan(300);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.filter(({ row, hit }) => hit !== row)).toEqual([]);
  }
});

test('keeps the account on screen with a long store name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, (api) => {
    api.list = shopping();
    api.store = { ...api.store, name: LONG_NAME };
  });

  const account = await boxOf(page.getByRole('link', { name: 'Mon compte' }));

  expect(account.x + account.width).toBeLessThanOrEqual(320);
  expect(await sideways(page)).toBe(false);
  await page.getByRole('button', { name: LONG_NAME }).click();
  await expect(page.getByRole('dialog', { name: 'Vos magasins' })).toBeVisible();
  expect(await sideways(page)).toBe(false);
  await page.getByRole('link', { name: 'Réglages du magasin' }).click();
  await expect(page.getByRole('heading', { level: 1, name: LONG_NAME })).toBeVisible();
  expect(await sideways(page)).toBe(false);
});

for (const width of [390, 320]) {
  test(`never breaks an aisle or a status of the finish sheet at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, (api) => {
      api.list = shopping();
      const at = new Date().toISOString();
      Object.assign(api.list.items[1]!, { takenAt: at, takenBy: ME });
      Object.assign(api.list.items[0]!, { unit: 'weight', quantity: 1200 });
      Object.assign(api.list.items[2]!, { quantity: 99_999 });
      api.list.startedAt = at;
    });
    await page.getByRole('button', { name: 'Terminer les courses' }).click();
    const sheet = page.getByRole('dialog');

    for (const text of [
      sheet.locator('ui-aisle-tag').first(),
      sheet.getByText('· Prochaine liste').first(),
      sheet.locator('ui-aisle-tag').last(),
    ]) {
      expect((await boxOf(text)).height).toBeLessThan(28);
    }
    const tag = await boxOf(sheet.getByRole('button', { name: /^Café/ }).getByText('· Prochaine liste'));
    const quantity = await boxOf(sheet.getByText('99,999 kg'));
    const apart = tag.x + tag.width <= quantity.x || tag.y >= quantity.y + quantity.height;
    expect(apart).toBe(true);
  });
}

test('keeps every aisle inside its button on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, () => undefined, '/articles');
  await page.getByRole('textbox', { name: 'Ajouter ou chercher un article' }).fill('houmous');
  await page.getByRole('button', { name: /Nouvel article/ }).click();

  const spilling = await page.locator('app-list-new-article button[aria-pressed]').evaluateAll((buttons) =>
    buttons.filter((button) => {
      const inner = button.querySelector('ui-aisle-tag')!.getBoundingClientRect();
      return inner.right > button.getBoundingClientRect().right - 4;
    }),
  );

  expect(spilling).toHaveLength(0);
});

test('shows a message of the articles without covering the field', async ({ page }) => {
  await open(page, (api) => (api.list = shopping()));
  await page.getByRole('link', { name: 'Ajouter un article' }).click();
  const field = page.getByRole('textbox', { name: 'Ajouter un article' });
  await field.fill('lait');
  await page.getByRole('button', { name: /^Lait/ }).press('Enter');
  await page.getByRole('button', { name: /^Nom et rayon/ }).click();
  await page.getByRole('button', { name: 'Supprimer l’article' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click();

  const message = await boxOf(page.locator('ui-toast'));
  const input = await boxOf(field);
  const close = await boxOf(page.getByRole('link', { name: 'Fermer' }));

  expect(message.y).toBeGreaterThanOrEqual(Math.max(input.y + input.height, close.y + close.height));
  await expect(field).toBeFocused();
});

test('never leaves the focus on the page itself', async ({ page }) => {
  const lost = (): Promise<boolean> => page.evaluate(() => document.activeElement === document.body);
  await open(page, (api) => (api.list = shopping()));

  await page.getByRole('button', { name: /^Lait/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Retirer de la liste' }).press('Enter');
  await expect(page.locator('ui-toast')).toContainText('Retiré de la liste');
  await expect.poll(lost).toBe(false);
  await page.getByRole('button', { name: 'Annuler' }).press('Enter');
  await expect(page.getByRole('button', { name: /^Lait/ })).toBeVisible();
  await expect.poll(lost).toBe(false);
  await page.getByRole('button', { name: 'Prendre Bananes' }).press('Enter');
  await page.getByRole('button', { name: 'Terminer les courses' }).press('Enter');
  await page.getByRole('button', { name: 'Terminer et archiver' }).press('Enter');
  await page.getByRole('button', { name: 'Voir la nouvelle liste' }).press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(lost).toBe(false);
});

test('keeps the focus on the list when a take is refused', async ({ page }) => {
  await open(page, (api) => {
    api.list = shopping();
  });
  await page.route('**/api/list/items/item-milk/taken', (route) =>
    route.fulfill({ status: 400, contentType: 'application/problem+json', body: '{"status":400}' }),
  );
  const row = page.getByRole('button', { name: 'Prendre Lait' });

  await row.press('Enter');

  await expect(page.getByText('Un changement n’a pas pu être enregistré.')).toBeVisible();
  await expect(row).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
});

test('keeps an opaque strip at the top so that iOS does not blur the header', async ({ page }) => {
  await open(page, long);
  await expect(page.getByRole('button', { name: 'Terminer les courses' })).toBeAttached();
  await page.locator('main').evaluate((main) => (main.scrollTop = 400));

  const edge = await page.getByTestId('top-edge').evaluate((strip) => {
    const box = strip.getBoundingClientRect();
    const style = getComputedStyle(strip);
    strip.style.pointerEvents = 'auto';
    return {
      position: style.position,
      filter: style.backdropFilter,
      opaque: style.backgroundColor === getComputedStyle(strip.parentElement!).backgroundColor,
      top: box.top,
      tall: box.height > 10,
      share: box.width / window.innerWidth,
      onTop: document.elementFromPoint(window.innerWidth / 2, 4) === strip,
    };
  });

  expect(edge).toEqual({
    position: 'fixed',
    filter: 'none',
    opaque: true,
    top: 0,
    tall: true,
    share: 1,
    onTop: true,
  });
});

test('starts every screen under the top strip, ring of the first control included', async ({ page }) => {
  await open(page, long, '/account');
  const back = await boxOf(page.getByRole('link', { name: 'Retour à la liste' }));
  const strip = await boxOf(page.getByTestId('top-edge'));

  expect(back.y - 4).toBeGreaterThanOrEqual(strip.y + strip.height);
});

for (const [state, setup] of [
  ['first', (api: ListoApi): void => void (api.list = emptyList())],
  ['shopping', long],
] as const) {
  test(`leaves the same gap around the add button of the ${state} list`, async ({ page }) => {
    await open(page, setup);
    const button = page.locator('app-list-add-bar a[ui-icon-button]');
    const inner = await boxOf(button);
    const outer = await boxOf(page.locator('app-list-add-bar > div'));

    const gaps = [
      inner.y - outer.y,
      outer.y + outer.height - inner.y - inner.height,
      outer.x + outer.width - inner.x - inner.width,
    ];

    expect(gaps.map(Math.round)).toEqual([10, 10, 10]);
  });
}
