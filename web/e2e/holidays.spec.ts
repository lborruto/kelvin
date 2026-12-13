import { expect, test, type Page } from '@playwright/test';

// School holidays, end to end on the simulator: a zone in Réglages, then Programme's « Vacances » tab, a holiday
// programme created from the usual one, saved, and still there after a reload. The backend is shared with every
// other spec and follows the real clock, so the test asserts nothing that depends on today's date (which holiday is
// next, which programme is in force) and puts the home back as it found it: no holiday programme, no zone.
test.describe.configure({ mode: 'serial' });

const H = { 'X-Kelvin': '1' };
const ROOM = 'p-salon';

async function restore(page: Page) {
  // Off, a room has nothing to delete (409 holiday_off): the answer is not checked.
  await page.request.delete(`/api/rooms/${ROOM}/holiday-program`, { headers: H });
  await page.request.put('/api/settings/holidays', { headers: H, data: { zone: null } });
}

test('a zone, then a holiday programme created from the usual one, saved and kept', async ({ page }) => {
  test.setTimeout(90_000);
  await restore(page);
  try {
    // Off: Programme is the page it always was.
    await page.goto(`/schedule?room=${ROOM}`);
    // The week: the agenda on desktop, the day strip on a phone (both `[data-week]`, a `li[data-day]` per day).
    await expect(page.locator('[data-week]')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Programme affiché' })).toHaveCount(0);

    await page.goto('/home');
    await page.getByRole('link', { name: /^Vacances scolaires\b.*Désactivées/ }).click();
    await expect(page).toHaveURL(/\/home\/holidays$/);
    await expect(page.getByRole('radio', { name: 'Aucune' })).toBeChecked();
    await page.getByRole('radio', { name: 'Zone A' }).click();
    await expect(page.getByText('Zone A enregistrée.')).toBeVisible();
    // The calendar arrives by itself; a holiday reads as a name and its first and last days.
    const upcoming = page.getByRole('list', { name: 'Prochaines vacances' });
    await expect(upcoming.getByRole('listitem').first()).toContainText(/du \S+ \d{1,2}\S* \S+ au \S+ \d{1,2}\S* \S+/, { timeout: 20_000 });
    await expect(page.getByText(/^Calendrier scolaire · simulateur · relevé /)).toBeVisible();

    // « Programme vacances par pièce »: each room says whether it has one, and leads to its Programme.
    const rooms = page.getByRole('region', { name: 'Programme vacances par pièce' });
    await expect(rooms.getByRole('link', { name: /^Salon\b.*Pas de programme vacances/ })).toBeVisible();
    await rooms.getByRole('link', { name: /^Salon\b/ }).click();
    await expect(page).toHaveURL(new RegExp(`/schedule\\?room=${ROOM}$`));
    const tabs = page.getByRole('radiogroup', { name: 'Programme affiché' });
    await expect(tabs).toBeVisible();
    // Whatever the date, exactly one tab is the programme in force; with no holiday programme yet it is « Habituel ».
    await expect(tabs.getByRole('radio', { name: /^Habituel\b.*en cours/ })).toBeChecked();
    await tabs.getByRole('radio', { name: 'Vacances' }).click();
    await expect(page.getByRole('heading', { name: 'Pas encore de programme vacances pour Salon' })).toBeVisible();
    await page.getByRole('button', { name: 'Créer à partir du programme habituel' }).click();
    await expect(page.getByText('Programme vacances pas encore enregistré')).toBeVisible();
    await expect(page.locator('[data-week]')).toBeVisible();
    // Monday now reads like Saturday.
    const blocks = (day: string) =>
      page.locator(`[data-week] li[data-day=${day}] .blk`).evaluateAll((els) => els.map((e) => e.getAttribute('style')).join('|'));
    const saturday = await blocks('saturday');
    expect(saturday.length).toBeGreaterThan(0);
    await expect.poll(() => blocks('monday')).toBe(saturday);

    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(page.getByText('Programme vacances enregistré.')).toBeVisible();
    await expect(page.getByText('Programme vacances pas encore enregistré')).toHaveCount(0);

    // Kept by Kelvin, not by the radiators: after a reload the tab shows it again.
    const stored = await (await page.request.get('/api/holidays/programs')).json();
    const kept = Object.values(stored.rooms[ROOM] as Record<string, { holiday: unknown }>)[0].holiday;
    expect(kept).not.toBeNull();
    await page.reload();
    await page.getByRole('radiogroup', { name: 'Programme affiché' }).getByRole('radio', { name: 'Vacances' }).click();
    await expect(page.getByText('Kelvin garde ce programme et le mettra sur les radiateurs aux prochaines vacances.')).toBeVisible();
    await expect(page.locator('[data-week]')).toBeVisible();
    // A block that leaves fades out for 150 ms: the week is read once it has settled.
    await expect.poll(() => blocks('monday')).toBe(saturday);

    // « Supprimer le programme vacances »: the safe choice has focus, then the invitation is back.
    await page.getByRole('button', { name: 'Supprimer le programme vacances' }).click();
    const sheet = page.getByRole('dialog', { name: /^Supprimer le programme vacances de Salon\s?\?$/ });
    await expect(sheet.getByRole('button', { name: 'Annuler' })).toBeFocused();
    await sheet.getByRole('button', { name: 'Supprimer le programme vacances' }).click();
    await expect(page.getByText('Programme vacances supprimé.')).toBeVisible();
  } finally {
    await restore(page);
  }
});
