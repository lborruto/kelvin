import { expect, test } from '@playwright/test';
import { settled } from './cls';

// The settings area of the 2026-12 frontend audit (FRONTEND §5, TABLET §3): Réglages, Pièces et appareils, the
// tariff editor, the sign-in, the offline banner.

test('Réglages: routine alerts are one row to Maison; « Cet appareil » holds the language', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  await settled(page);
  const alerts = page.locator('#alerts');
  // The simulator's offline Chambre 2 (and any grid signal) are routine: no repeated list, one row to Maison.
  await expect(alerts.getByRole('link', { name: /alertes? sur Maison/ })).toHaveAttribute('href', '/');
  await expect(alerts.getByText(/radiateur hors ligne depuis/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cet appareil' })).toBeVisible();
  // The language is on the first screen at 390 × 844.
  const lang = page.getByRole('radiogroup', { name: 'Langue' });
  const box = (await lang.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(844 - 64);
});

test('Pièces et appareils: each « ⋯ » and the rename caption name the radiator with its facts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home/devices');
  const salon = page.locator('section.room', { has: page.getByRole('heading', { name: 'Salon' }) });
  const menus = salon.getByRole('button', { name: /^Actions pour Radiateur \(/ });
  await expect(menus).toHaveCount(2);
  const names = await menus.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(new Set(names).size).toBe(2);
  await menus.first().click();
  await page.getByRole('menuitem', { name: 'Renommer' }).click();
  await expect(salon.getByLabel(names[0]!.replace('Actions pour ', 'Nouveau nom pour '))).toBeVisible();
  await salon.getByRole('button', { name: 'Annuler' }).click();
});

for (const width of [320, 390]) {
  test(`tariff editor at ${width} px: every field and « Ajouter une plage » end clear of the pinned bar`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.goto('/home/tariff');
    await page.getByRole('button', { name: 'Nouveau prix…' }).click();
    const form = page.locator('form.tariff');
    await expect(form).toBeVisible();
    const controls = form.locator('input:not([type="checkbox"]), select, button:not(.buttons button), [role="switch"]');
    const n = await controls.count();
    for (let i = 0; i < n; i++) {
      const c = controls.nth(i);
      if (!(await c.isVisible())) continue;
      await c.focus();
      await page.waitForTimeout(80);
      const r = await c.evaluate((el) => {
        const bar = el.closest('form')!.querySelector('.buttons')!.getBoundingClientRect();
        return { bottom: el.getBoundingClientRect().bottom, limit: bar.top };
      });
      expect(r.bottom, `control ${i} at ${width} px`).toBeLessThanOrEqual(r.limit + 0.5);
    }
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const add = form.getByRole('button', { name: 'Ajouter une plage' });
    const end = await add.evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, limit: el.closest('form')!.querySelector('.buttons')!.getBoundingClientRect().top }));
    expect(end.bottom).toBeLessThanOrEqual(end.limit);
    await form.getByRole('button', { name: 'Annuler' }).click();
  });
}

test('tariff editor: the draft survives leaving the page and a reload, and « Annuler » drops it', async ({ page }) => {
  await page.goto('/home/tariff');
  await page.getByRole('button', { name: 'Nouveau prix…' }).click();
  await page.getByLabel('Prix heures creuses (€/kWh)').fill('0,1999');
  await page.goto('/energy');
  await page.goto('/home/tariff');
  await expect(page.getByLabel('Prix heures creuses (€/kWh)')).toHaveValue('0,1999');
  await expect(page.getByText('Votre saisie non enregistrée est reprise.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Prix heures creuses (€/kWh)')).toHaveValue('0,1999');
  await page.locator('form.tariff').getByRole('button', { name: 'Annuler' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Nouveau prix…' })).toBeVisible();
  await expect(page.locator('form.tariff')).toHaveCount(0);
});

test('offline with data: the banner says every room shows its last reading and controls are paused', async ({ page, context }) => {
  await page.goto('/');
  await settled(page);
  await context.setOffline(true);
  const banner = page.locator('.banner');
  await expect(banner).toContainText(/Toutes les pièces\s: derniers relevés connus · commandes en pause/, { timeout: 2000 });
  await expect(page.locator('html')).toHaveAttribute('data-stale', 'house');
  await context.setOffline(false);
  await expect(banner).not.toContainText('Toutes les pièces', { timeout: 10_000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-stale', /./);
});

test.describe('an ended session', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function signIn(page: import('@playwright/test').Page) {
    await page.goto('/login');
    await page.getByLabel('Email').fill('demo@kelvin.local');
    await page.getByLabel('Mot de passe', { exact: true }).fill('kelvin');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/$/);
  }

  test('says so; on a shared display it is neutral until someone signs in again', async ({ page, context }) => {
    await signIn(page);
    await page.goto('/home');
    const tariff = page.locator('a[href="/home/tariff"]').first();
    await expect(tariff).toBeVisible();
    await context.clearCookies();
    await tariff.click();
    await expect(page).toHaveURL(/\/login\?.*expired=1/);
    await expect(page.getByText('Votre session a pris fin. Reconnectez-vous pour continuer.')).toBeVisible();

    await signIn(page);
    await page.evaluate(() => localStorage.setItem('kelvin-device', JSON.stringify({ wallMode: true })));
    await page.goto('/home');
    const tariff2 = page.locator('a[href="/home/tariff"]').first();
    await expect(tariff2).toBeVisible();
    await context.clearCookies();
    await tariff2.click();
    await expect(page.getByRole('heading', { name: 'Écran déconnecté' })).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(/@|Serveur|Simulateur/);
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await expect(page.getByLabel('Email')).toBeFocused();
  });
});
