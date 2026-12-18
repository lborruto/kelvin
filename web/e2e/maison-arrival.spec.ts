import { expect, test } from '@playwright/test';
import { measureCls } from './cls';

// Maison's arrival (FRONTEND §1.1): the rooms and their −/+ draw as soon as the house is in; the month's bill, the
// tariff and the alert list each answer on their own, in a place held for them, and a late or failed answer never
// moves a control. Only a missing house gives the whole-page error.

const stepper = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /^Augmenter Salon/ }).first();

test.describe('Maison draws its rooms before the energy column', () => {
  test.skip(({ isMobile }) => isMobile, 'explicit widths');
  test.use({ serviceWorkers: 'block' });

  for (const [part, url] of [
    ['the month', /\/api\/energy\?.*group=month/],
    ['the tariff', /\/api\/settings$/],
    ['the alert list', /\/api\/alerts\?state=active/]
  ] as const) {
    for (const width of [320, 390, 1440]) {
      test(`${part} 4 s late at ${width} px: −/+ at once, nothing moves when it lands`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width, height: 900 });
        let late = 0;
        const cls = await measureCls(page, '/', {
          fonts: 'blocked',
          windowMs: 5500,
          routes: (p) =>
            p.route(url, async (r) => {
              late++;
              await new Promise((ok) => setTimeout(ok, 4000));
              await r.continue().catch(() => {});
            })
        });
        expect(late).toBeGreaterThan(0);
        await expect(stepper(page)).toBeVisible();
        expect(cls, `/ at ${width} px, ${part} late`).toBeLessThan(0.005);
      });
    }
  }

  test('the rooms answer while the month is still on its way', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((ok) => (release = ok));
    await page.route(/\/api\/energy\?.*group=month/, async (r) => {
      await held;
      await r.continue().catch(() => {});
    });
    await page.goto('/');
    await expect(stepper(page)).toBeVisible();
    await expect(page.getByText('Kelvin ne répond pas')).toHaveCount(0);
    // The bill's place is held by its skeleton.
    await expect(page.locator('.egrid .skeleton').first()).toBeVisible();
    release();
    await expect(page.locator('.egrid .bill')).toBeVisible();
  });

  test('a failing energy report says so in its place, with its own retry; the rooms stay usable', async ({ page }) => {
    let fail = true;
    await page.route(/\/api\/energy\?/, async (r) => (fail ? r.fulfill({ status: 500, body: '{}' }) : r.continue()));
    await page.goto('/');
    await expect(stepper(page)).toBeVisible();
    const missing = page.getByText('Facture du mois indisponible');
    await expect(missing).toBeVisible();
    await expect(page.getByText('Kelvin ne répond pas')).toHaveCount(0);
    fail = false;
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await expect(missing).toHaveCount(0);
    await expect(page.locator('.egrid .bill')).toBeVisible();
  });

  test('no house: the whole-page notice and its retry, as before', async ({ page }) => {
    test.setTimeout(45_000);
    await page.route(/\/api\/stream/, (r) => r.abort());
    await page.goto('/');
    await expect(page.getByText('Kelvin ne répond pas')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
    await expect(stepper(page)).toHaveCount(0);
  });
});

// The alert summary (FRONTEND §1.2): one line that always exists; its details open over the page.
test('the alert summary opens its rows over the page: no control moves, Escape gives focus back', async ({ page, isMobile }) => {
  await page.goto('/');
  const line = page.getByRole('button', { name: /^\d+ alertes?\s:/ });
  await expect(line).toBeVisible();
  // Bring the line on screen first: the click itself must be what is measured, not Playwright's scroll to it.
  await line.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const before = (await stepper(page).boundingBox())!;
  await line.click();
  const pop = page.getByRole('region', { name: 'Détail des alertes' });
  await expect(pop).toBeVisible();
  await expect(pop.getByRole('heading', { name: /^Alertes · \d+$/ })).toBeVisible();
  const after = (await stepper(page).boundingBox())!;
  // Sub-pixel rounding aside, the stepper stays where it was.
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(line).toBeFocused();
  if (isMobile) return;
  // At 320 px the line stays on one row, short words and « +n ».
  await page.setViewportSize({ width: 320, height: 568 });
  // The shell swaps to the phone layout after the resize: poll until the line has settled there.
  await expect.poll(async () => (await line.boundingBox())?.height ?? Infinity).toBeLessThan(50);
});
