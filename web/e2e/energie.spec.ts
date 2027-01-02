import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Énergie end to end (spec §10.3): navigator, inspector by keyboard, scrubber, CSV content, phone widths.
// The simulator runs on the wall clock: every check holds at any hour and on any day of the month. A test that
// needs every bar to hold data opens the previous month, which is always complete.

const ENERGY_HEADER =
  'periode;debut;fin;maison_kwh;hc_kwh;hp_kwh;split_estime;radiateurs_kwh;radiateurs_interp;reste_kwh;energie_eur;abonnement_eur;total_eur;prix;jours_manquants;radiateurs_jusqu_au;radiateurs_couverture;dehors_moy_c;dju_base18;meteo_jours';
const CURVE_HEADER = 'debut;fin;minutes;wh;w_moyen;part_hc;couleur_tempo;prix;eur;radiateurs_wh';
const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/;
const SCRUB = 'Parcourir la courbe, demi-heure par demi-heure';

/** The page is in its loaded state: a title, no skeleton left, entrance motion done. */
async function settled(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Énergie' })).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('.skeleton') && !document.querySelector('[aria-busy="true"]'), null, {
    timeout: 15_000
  });
  // The entrance motion is over (bars grow in 360 ms): no finite CSS or Web animation still running, whatever the
  // machine's speed.
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 15_000 }
  );
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** A figure as the page shows it: « 1 412,6 kWh » → « 1412.6 » (its own decimals, no grouping). */
function shown(s: string): string {
  return s.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.');
}
/** A CSV cell (decimal comma) rounded as the page rounds (Intl: a decimal tie rounds up), never by binary rounding. */
function rounded(cell: string, digits: number): string {
  const v = Number(cell.replace(',', '.'));
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(v);
}
const decimals = (s: string) => (s.includes('.') ? s.split('.')[1].length : 0);
/** « 2026-10-14 » → « 14 octobre 2026 », « 2026-10-01 » → « 1er octobre 2026 », as the page's long dates. */
const longDate = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(/^1 /, '1er ');
/** The previous month: complete in the simulator, every bar has data and every day is over. */
async function previousMonth(page: Page) {
  const label = page.locator('#period-label');
  const month = (await label.textContent())!;
  await page.getByRole('button', { name: 'Période précédente' }).click();
  await expect(label).not.toHaveText(month);
  await settled(page);
}
/** Mois opens the Courbe in a sheet from its board widget (« par demi-heure › »); Jour and Semaine show it on the board. */
async function openCurve(page: Page) {
  if (!(await page.locator('#curve').isVisible())) await page.locator('.w-curve').getByRole('button', { name: /^par demi-heure, courbe du / }).click();
  await expect(page.locator('#curve').getByRole('slider', { name: SCRUB })).toBeVisible();
  // The sheet has finished rising (phone) or scaling in (desktop): boxes measured now are final.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity));
}
/** The Courbe sheet (Mois) is modal: close it before using the page behind. */
async function closeCurve(page: Page) {
  if (await page.locator('dialog[open] #curve').count()) {
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open] #curve')).toHaveCount(0);
  }
}
/** One of the export menu's files: the header menu (desktop « Exporter », phone « ⋯ »). */
async function exportItem(page: Page, name: string | RegExp): Promise<Locator> {
  await page.locator('.export button[aria-haspopup="menu"]').filter({ visible: true }).first().click();
  const item = page.getByRole('menuitem', { name });
  await expect(item).toBeVisible();
  return item;
}
/** The hero Fiche's row values (desktop card or phone sheet), read then closed. */
async function heroRows(page: Page): Promise<Record<string, string>> {
  // The hero's own Fiche (by its aria-controls): a hover Fiche elsewhere (the pointer left on the source line) is not it.
  await page.mouse.move(0, 0);
  const fig = page.locator('.hero .fig').first();
  await fig.click();
  const id = await fig.getAttribute('aria-controls');
  const box = id ? page.locator(`[id="${id}"]`) : page.locator('dialog[open]').filter({ visible: true }).first();
  await expect(box.locator('.row').first()).toBeVisible();
  const rows = await box.locator('.row').evaluateAll((els) =>
    Object.fromEntries(els.map((e) => [e.querySelector('dt')!.textContent!, e.querySelector('dd')!.firstChild?.textContent ?? '']))
  );
  await page.keyboard.press('Escape');
  return rows;
}
const houseBars = (page: Page) => page.getByRole('group', { name: /^Barres du graphique\s:\s/ });
/** An inspector row's shown value (its first text, without « est. » or a reason). */
const rowValue = (ins: Locator, label: string) =>
  ins.locator('.row', { has: ins.page().locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').evaluate((d) => d.firstChild?.textContent ?? '');
/** A downloaded CSV's rows, after its BOM; the file ends with CRLF. */
async function csvRows(page: Page, button: Locator): Promise<{ name: string; text: string; rows: string[] }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const text = readFileSync((await dl.path())!, 'utf8');
  expect(text.charCodeAt(0), 'UTF-8 BOM').toBe(0xfeff);
  expect(text.endsWith('\r\n')).toBe(true);
  expect(text.slice(1).replaceAll('\r\n', '')).not.toMatch(/[\r\n]/); // CRLF only
  return { name: dl.suggestedFilename(), text, rows: text.slice(1, -2).split('\r\n') };
}

test.describe('Énergie', () => {
  test('shows the bill estimate, HC/HP bars and the day curve from the simulator', async ({ page }) => {
    await page.goto('/energy');
    await expect(page.getByRole('heading', { name: 'Énergie', level: 1 })).toBeVisible();
    await expect(page.locator('#period-label')).toHaveText(/^\p{Lu}\p{Ll}+ \d{4}$/u); // « Octobre 2026 »
    await expect(page.locator('.hero .big')).toContainText('€');
    await expect(page.locator('.hero .tag')).toHaveText('est.');
    const chart = page.getByRole('img', { name: 'Consommation de la maison par jour' });
    await expect(chart).toBeVisible();
    const heights = await chart.locator('rect.part').evaluateAll((els) => els.map((e) => Number(e.getAttribute('height'))));
    expect(heights.filter((h) => h > 0).length).toBeGreaterThan(0);
    await openCurve(page);
    await expect(page.getByRole('img', { name: /^Consommation par demi-heure le / })).toBeVisible();
    await closeCurve(page);
    await page.getByRole('radio', { name: 'Mois' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('img', { name: 'Consommation de la maison par mois' })).toBeVisible();
    await expect(page.locator('#period-label')).toHaveText(/^\d{4}$/);
  });

  test('the navigator: views, ‹ and ›, the arrow keys and the return button', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    const label = page.locator('#period-label');
    await expect(label).toHaveText(/^\p{Lu}\p{Ll}+ \d{4}$/u);
    const month = (await label.textContent())!;
    const latest = page.getByRole('button', { name: 'Dernier mois' }); // the return button names the view
    await page.getByRole('button', { name: 'Période précédente' }).click();
    await expect(label).not.toHaveText(month);
    await expect(latest).toBeVisible();
    await latest.click();
    await expect(label).toHaveText(month);
    // The arrow keys step from any button of the row.
    await page.getByRole('button', { name: 'Période précédente' }).press('ArrowLeft');
    await expect(label).not.toHaveText(month);
    await page.getByRole('button', { name: 'Période précédente' }).press('ArrowRight');
    await expect(label).toHaveText(month);
    await expect(latest).toHaveCount(0);
    // The last period: › stays focusable, marked unavailable.
    const next = page.getByRole('button', { name: 'Période suivante' });
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).not.toHaveAttribute('disabled'); // aria-disabled, never disabled
    await page.getByRole('radio', { name: 'Semaine' }).click();
    // A phone shows the short label (« Sem. 49 · 30/11–6/12 »); the heading keeps the long one as its name.
    await expect(label).toHaveAccessibleName(/^Semaine \d{1,2} · /);
    await page.getByRole('radio', { name: 'Jour', exact: true }).click();
    await expect(label).toHaveAccessibleName(/^\p{Lu}\p{Ll}+ \d{1,2} \p{Ll}+ \d{4}$/u); // « Mardi 14 octobre 2026 »
    await expect(page.getByRole('heading', { name: 'Puissance' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Température et chauffe' })).toBeVisible();
    // Every period change is said once in the live region.
    await expect(page.locator('div.visually-hidden[role="status"][aria-live="polite"]')).toContainText(((await label.getAttribute('aria-label')) ?? (await label.textContent())) as string);
  });

  test('the inspector by keyboard: arrows select and name the bar, Esc clears, Enter opens the Courbe', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await previousMonth(page);
    const keys = houseBars(page).getByRole('button');
    const n = await keys.count();
    expect(n, 'a month of day bars').toBeGreaterThanOrEqual(28);
    // The roving tab stop is the last bar.
    await page.locator('#period-label').click({ position: { x: 4, y: 4 } }); // its corner: a phone's return pill sits under the label
    await expect(keys.nth(n - 1)).toHaveAttribute('tabindex', '0');
    await keys.nth(n - 1).focus();
    await page.keyboard.press('ArrowLeft');
    const bar = keys.nth(n - 2);
    await expect(bar).toBeFocused();
    await expect(bar).toHaveAttribute('aria-pressed', 'true');
    // The focused bar's name carries its values (one channel: what a screen reader says on the move).
    // With the demo place, the day's outdoor mean ends it (« dehors 6,3 °C »).
    await expect(bar).toHaveAttribute('aria-label', /^\d{1,2} \p{Ll}+, \d+,\d\d kilowattheures, \d+,\d\d euros(, dehors −?\d+,\d\s°C)?$/u);
    const inspector = page.locator('.inspector').filter({ visible: true }).last();
    await expect(inspector).toBeVisible();
    await expect(inspector.locator('dt', { hasText: /^Maison$/ })).toHaveCount(1);
    await expect(inspector).toContainText(/\d,\d\d\skWh/);
    await expect(bar).toHaveAttribute('aria-controls', (await inspector.getAttribute('id'))!);
    const title = (await inspector.locator('.title').textContent())!; // « Mardi 29 septembre 2026 »
    expect((await bar.getAttribute('aria-label'))!.startsWith(title.replace(/^\p{L}+ /u, '').replace(/ \d{4}$/, '').toLowerCase())).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('.inspector.card, .inspector.sheet').filter({ hasText: title })).toHaveCount(0);
    await expect(bar).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(bar).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#curve-title')).toHaveText(new RegExp(`^\\s*Courbe du ${title.replace(/^\p{L}+ /u, '')}`, 'i'));
    // Mois: the Courbe opens in its sheet over the board.
    await expect(page.locator('dialog[open] #curve')).toBeVisible();
    await expect(page.locator('div.visually-hidden[role="status"][aria-live="polite"]')).toContainText(/^Courbe du /);
  });

  test('a click pins a bar and says it in the live region; the card’s « est. » link opens Qualité des données', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer hover');
    await page.goto('/energy');
    await settled(page);
    await previousMonth(page);
    const keys = houseBars(page).getByRole('button');
    const b = (await keys.nth(3).boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const card = page.locator('.inspector.card.pinned');
    await expect(card).toBeVisible();
    await expect(page.locator('div.visually-hidden[role="status"][aria-live="polite"]')).toContainText(
      (await keys.nth(3).getAttribute('aria-label'))!
    );
    const quality = page.locator('#quality');
    const toggle = page.getByRole('heading', { level: 2, name: /^Qualité des données/ }).getByRole('button', { name: /^Qualité des données/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(quality.getByText(/^Linky depuis le /)).toBeHidden(); // hidden until found while closed
    // HC/HP of a day without a complete curve are estimates: some bar of the month carries « est. ». Else open it at #quality.
    const link = card.getByRole('link', { name: 'Qualité des données' });
    if (await link.count()) {
      await link.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
    // A page reached at #quality opens it too.
    await page.goto('/energy#quality');
    await settled(page);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(quality.getByText(/^Linky depuis le /)).toBeVisible();
    await expect(quality.locator('.strip .row')).toHaveCount(3);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('the scrubber: arrows move by 30 minutes, PageUp by 3 hours, the readout and the crosshair follow', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await openCurve(page);
    await expect(page.locator('#curve .readout .when dd')).toHaveText('Journée');
    const slider = page.locator('#curve').getByRole('slider', { name: SCRUB });
    const when = page.locator('#curve .readout .when dd');
    await expect(slider).toHaveAttribute('aria-valuetext', /./);
    await expect(page.locator('#curve line.cross')).toHaveCount(0);
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(when).toHaveText('00:00–00:30');
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    await expect(slider).toHaveAttribute('aria-valuetext', /^00:00–00:30, /);
    await expect(page.locator('#curve .readout .field .v.cur .val').first()).toContainText(/k?W$/);
    await page.keyboard.press('PageUp');
    await expect(slider).toHaveAttribute('aria-valuenow', '6');
    const n = Number(await slider.getAttribute('aria-valuemax')) + 1;
    // On a 48-interval day, six half-hours on is 03:00; a DST day names its repeated or skipped hour instead.
    if (n === 48) await expect(when).toHaveText('03:00–03:30');
    // A DST day's label holds parentheses (« 02:00–02:30 (heure d’hiver) »): compared as text, never as a pattern.
    const label = (await when.textContent())!.trim();
    expect((await slider.getAttribute('aria-valuetext'))!.startsWith(`${label}, `)).toBe(true);
    await expect(page.locator('#curve line.cross')).toHaveCount(1);
    await page.keyboard.press('End');
    await expect(slider).toHaveAttribute('aria-valuenow', String(n - 1));
    await page.keyboard.press('Escape');
    await expect(page.locator('#curve line.cross')).toHaveCount(0);
  });

  test('phone: a tap on the curve shows that half-hour', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch only');
    await page.goto('/energy');
    await settled(page);
    await openCurve(page);
    const slider = page.locator('#curve').getByRole('slider', { name: SCRUB });
    await slider.scrollIntoViewIfNeeded();
    const box = (await slider.boundingBox())!;
    await slider.tap({ position: { x: 2, y: box.height / 2 } });
    await expect(page.locator('#curve .readout .when dd')).toHaveText('00:00–00:30');
    await slider.tap({ position: { x: box.width - 2, y: box.height / 2 } });
    await expect(slider).toHaveAttribute('aria-valuenow', await slider.getAttribute('aria-valuemax') as string);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('CSV: the period file is the hero’s period, the curve file is the Courbe’s day', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    const period = await csvRows(page, await exportItem(page, 'Exporter la période (CSV)'));
    expect(period.name).toMatch(/^energie_\d{4}-\d{2}-01_\d{4}-\d{2}-01_day\.csv$/);
    expect(period.text).not.toMatch(/\d{14}/); // no PDL
    expect(period.text).not.toContain('@'); // no email
    expect(period.rows[0]).toBe(ENERGY_HEADER);
    for (const l of period.rows.slice(1)) {
      const c = l.split(';');
      expect(c).toHaveLength(20);
      // Plan 14: dehors_moy_c and dju_base18 (1 decimal, empty without weather), meteo_jours (an integer or empty).
      for (const v of c.slice(17, 19)) expect(v).toMatch(/^(-?\d+,\d)?$/);
      expect(c[19]).toMatch(/^\d*$/);
      expect(c[1]).toMatch(ISO_LOCAL);
      expect(c[2]).toMatch(ISO_LOCAL);
      for (const v of [...c.slice(3, 6), ...c.slice(7, 8), ...c.slice(9, 13), c[16]]) expect(v).toMatch(/^(-?\d+,\d+)?$/); // decimal comma, no grouping
      expect(c[15]).toMatch(c[7] === '' ? /^$/ : /^\d{4}-\d{2}-\d{2}$/); // radiateurs_jusqu_au
    }
    const days = period.rows.slice(1, -1);
    expect(days.length).toBeGreaterThanOrEqual(28);
    const total = period.rows.at(-1)!.split(';');
    expect(total[0]).toBe('total');
    // The current month runs into today: its radiator sum counts up to yesterday and says so (R1), while `fin` is the
    // month's end.
    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
    const yesterday = new Date(`${todayIso}T12:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    if (total[7] !== '') expect(total[15]).toBe(yesterday.toISOString().slice(0, 10));
    // The file's total is the hero's figures, at the hero's precision: kWh, and € (the big figure and its breakdown).
    const kwh = shown((await page.locator('.hero .range').textContent())!.split(' · ')[1]);
    expect(rounded(total[3], decimals(kwh))).toBe(kwh);
    const big = shown((await page.locator('.hero .big').textContent())!);
    expect(rounded(total[12], decimals(big))).toBe(big);
    // The hero's Fiche: the energy and the subscription, exact.
    const fiche = await heroRows(page);
    expect([rounded(total[10], 2), rounded(total[11], 2)]).toEqual([shown(fiche['dont énergie']), shown(fiche['dont abonnement'])]);
    // A day not yet published reads empty, never 0.
    for (const l of days) if (l.split(';')[3] === '') expect(l.split(';')[12]).toBe('');

    await openCurve(page);
    const day = (await page.locator('#curve-title').textContent())!.trim().replace(/^Courbe du /, '');
    const points = Number(await page.locator('#curve').getByRole('slider', { name: SCRUB }).getAttribute('aria-valuemax')) + 1;
    await closeCurve(page);
    const curve = await csvRows(page, await exportItem(page, /^Exporter la courbe du /));
    expect(curve.name).toMatch(/^courbe_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(curve.rows[0]).toBe(CURVE_HEADER);
    const n = curve.rows.length - 1;
    expect([46, 48, 50]).toContain(n);
    expect(points).toBe(n);
    for (const r of curve.rows.slice(1)) {
      const c = r.split(';');
      expect(c).toHaveLength(10);
      expect(c[0]).toMatch(ISO_LOCAL);
      expect(c[1]).toMatch(ISO_LOCAL);
      expect(c[6]).toBe(''); // couleur_tempo: until the Tempo option
    }
    expect(curve.rows[1].startsWith(`${curve.name.slice(7, 17)}T00:00:00+0`)).toBe(true);
    // The file is the Courbe's day.
    expect(day.toLowerCase()).toBe(longDate(curve.name.slice(7, 17)));
  });

  test('CSV: a day exports the € and kWh its bar shows, the same in the month and in Jour', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await previousMonth(page);
    const keys = houseBars(page).getByRole('button');
    await page.locator('#period-label').click({ position: { x: 4, y: 4 } }); // its corner: a phone's return pill sits under the label
    await keys.last().focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight'); // the 3rd
    const inspector = page.locator('.inspector').filter({ visible: true }).last();
    await expect(inspector.locator('.title')).toHaveText(/^\p{L}+ 3 /u);
    const cost = shown(await rowValue(inspector, 'Coût estimé'));
    const kwh = shown(await rowValue(inspector, 'Maison'));
    await page.keyboard.press('Escape');
    const month = await csvRows(page, await exportItem(page, 'Exporter la période (CSV)'));
    const key = month.name.slice(8, 15) + '-03';
    const row = month.rows.find((r) => r.startsWith(`${key};`))!;
    expect(rounded(row.split(';')[12], 2)).toBe(cost);
    expect(rounded(row.split(';')[3], 2)).toBe(kwh);
    // Enter on the bar opens that day's Courbe; Jour then shows that day: its file holds the same row.
    await keys.nth(2).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#curve-title')).toHaveText(/^\s*Courbe du 3 /);
    await closeCurve(page);
    await page.getByRole('radio', { name: 'Jour', exact: true }).click();
    await settled(page);
    const one = await csvRows(page, await exportItem(page, 'Exporter la période (CSV)'));
    expect(one.name).toBe(`energie_${key}_${one.name.slice(19, 29)}_day.csv`);
    expect(one.rows.find((r) => r.startsWith(`${key};`))).toBe(row);
    expect(one.rows.at(-1)!.split(';').slice(3)).toEqual(row.split(';').slice(3));
  });

  test('phone widths: the sheet opens under its chart without sideways scroll', async ({ page, isMobile }) => {
    test.skip(isMobile, 'runs once, at explicit widths');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/energy');
      await settled(page);
      const plot = page.locator('.plot.interactive').first();
      await plot.scrollIntoViewIfNeeded();
      const box = (await plot.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const sheet = page.locator('.inspector.sheet');
      await expect(sheet).toBeVisible();
      await expect(page.locator('.inspector.card')).toHaveCount(0);
      const s = (await sheet.boundingBox())!;
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + s.width).toBeLessThanOrEqual(width);
      expect(await overflow(page), `sheet at ${width} px`).toBeLessThanOrEqual(0);
      await page.getByRole('radio', { name: 'Semaine' }).click();
      await settled(page);
      expect(await overflow(page), `Semaine at ${width} px`).toBeLessThanOrEqual(0);
    }
  });

  test('bar sheet at 320 px: a tap docks the day under the chart, its action opens the Courbe, a second tap closes', async ({ page, isMobile }) => {
    test.skip(isMobile, 'explicit phone width on the desktop project');
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/energy');
    await settled(page);
    await previousMonth(page);
    const keys = page.locator('.plot.interactive button.key');
    const tapBar = async () => {
      // Measured each time: opening the Courbe scrolls the page.
      await keys.nth(1).scrollIntoViewIfNeeded();
      const b = (await keys.nth(1).boundingBox())!;
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    await tapBar();
    const sheet = page.locator('.inspector.sheet');
    await expect(sheet).toBeVisible();
    expect(await page.locator('.inspector.card').count()).toBe(0);
    const box = (await sheet.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const action = sheet.getByRole('button', { name: /^Voir la courbe du / });
    const [d] = (await action.textContent())!.replace(/^Voir la courbe du /, '').split('/');
    await action.click();
    await expect(page.locator('#curve-title')).toHaveText(new RegExp(`^\\s*Courbe du ${d} `));
    await expect(sheet).toBeVisible(); // the pin stays while its day's Courbe opens
    await closeCurve(page);
    await tapBar();
    await expect(sheet).toBeHidden();
  });

  test('bar card: hover shows it inside the screen at both edges, flipped at the right; a pinned card’s action opens that day’s Courbe', async ({ page, isMobile }) => {
    test.skip(isMobile, 'explicit desktop widths');
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/energy');
      await settled(page);
      await previousMonth(page);
      const chart = page.getByRole('img', { name: 'Consommation de la maison par jour' });
      await expect(chart).toBeVisible();
      const keys = page.locator('.plot.interactive button.key');
      const n = await keys.count();
      expect(n, 'a month of day bars').toBeGreaterThanOrEqual(28);
      const centre = async (i: number) => {
        const b = (await keys.nth(i).boundingBox())!;
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      const plot = (await page.locator('.plot.interactive').first().boundingBox())!;
      const card = page.locator('.inspector.card');
      // Both edges: the card stays inside the chart, beside its bar (after it on the left, flipped before it on the right).
      for (const i of [0, n - 1]) {
        const c = await centre(i);
        await page.mouse.move(c.x, c.y);
        await expect(card).toBeVisible();
        const box = (await card.boundingBox())!;
        expect(box.x, `card left at bar ${i}, ${width} px`).toBeGreaterThanOrEqual(plot.x - 1);
        expect(box.x + box.width, `card right at bar ${i}, ${width} px`).toBeLessThanOrEqual(plot.x + plot.width + 1);
        if (i === 0) expect(box.x, 'after the first bar').toBeGreaterThan(c.x);
        else expect(box.x + box.width, 'flipped before the last bar').toBeLessThan(c.x);
      }
      // Off the chart, an unpinned card goes.
      await page.mouse.move(plot.x + plot.width / 2, plot.y - 40);
      await expect(card).toHaveCount(0);
      // Pin the third day, then travel to the card's action across its neighbours: the card stays on that day.
      const c = await centre(2);
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.up();
      await expect(card).toHaveClass(/pinned/);
      const title = (await card.locator('.title').textContent())!;
      const action = card.getByRole('button', { name: /^Voir la courbe du / });
      const label = (await action.textContent())!;
      // With a weather place the card holds two more rows (Dehors moy., DJU): at 1024 × 900 its action can sit
      // below the fold; the page scrolls to it, as a reader would.
      await action.scrollIntoViewIfNeeded();
      const a = (await action.boundingBox())!;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2, { steps: 12 });
      await expect(card.locator('.title')).toHaveText(title);
      await page.mouse.down();
      await page.mouse.up();
      const [d] = label.replace(/^Voir la courbe du /, '').split('/'); // « 3/10 »
      await expect(page.locator('#curve-title')).toHaveText(new RegExp(`^\\s*Courbe du ${d} `));
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await closeCurve(page);
    }
  });

  test('Où part l’énergie: rooms ranked by kWh in every view, a row opens on its radiators and their lifetime counters', async ({ page, isMobile }) => {
    test.skip(isMobile, 'explicit desktop widths');
    const panel = page.locator('#energy-where');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/energy');
    await settled(page);
    for (const view of ['Jour', 'Semaine', 'Mois', 'Année']) {
      await page.getByRole('radio', { name: view, exact: true }).click();
      await settled(page);
      const kwh = await panel.locator('.rooms > li .kwh .fig').evaluateAll((els) => els.map((e) => Number(e.textContent!.replace(/[^\d,]/g, '').replace(',', '.'))));
      expect(kwh.length, `rooms in ${view}`).toBeGreaterThan(0);
      expect([...kwh].sort((a, b) => b - a), `ranked in ${view}`).toEqual(kwh);
      // Température et chauffe is its own widget in Jour and Semaine only.
      await expect(page.getByRole('heading', { name: 'Température et chauffe' })).toHaveCount(view === 'Jour' || view === 'Semaine' ? 1 : 0);
      // The full section is collapsed until « Tout voir › »; the board's widget is its summary.
      await expect(panel).toBeHidden();
      await expect(page.locator('.w-where')).toBeVisible();
    }
    await page.locator('.w-where').getByRole('link', { name: 'Tout voir' }).click();
    await expect(panel).toBeVisible();
    const toggle = panel.locator('.rooms button.name').first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const region = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`);
    await expect(region).toBeVisible();
    const life = region.locator('.life .fig').first();
    await expect(life).toHaveText(/^depuis l’installation /);
    await life.click();
    const card = page.locator('.fiche');
    await expect(card).toContainText('Compteur interne 1 du radiateur');
    await expect(card.locator('dt', { hasText: /^Source$/ })).toHaveCount(1);
    await page.keyboard.press('Escape');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('Mois on a desktop with every disclosure closed stays under 1 800 px; the key figures land on their sections', async ({ page, isMobile }) => {
    test.skip(isMobile, 'explicit desktop width');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/energy');
    await settled(page);
    // Plan 15: « Météo et coût » (full width, its own chart) comes on top of the board's 1 800 px budget.
    const weatherCost = await page.evaluate(() => {
      const el = document.getElementById('weather-cost');
      return el ? el.getBoundingClientRect().height + (parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0) : 0;
    });
    expect(await page.evaluate(() => document.documentElement.scrollHeight) - weatherCost).toBeLessThanOrEqual(1800);
    // Each key figure lands its section's heading fully below the condensed period bar (nested cards included).
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      for (const link of await page.locator('.hero .keys a').all()) {
        const id = (await link.getAttribute('href'))!.slice(1);
        await page.evaluate(() => scrollTo(0, 0));
        await link.click();
        const bar = page.getByTestId('period-bar');
        await expect(bar).toHaveClass(/shown/);
        await page.waitForTimeout(400);
        const heading = page.locator(`[id="${id}"]`).locator('h2, h3').first();
        const h = (await heading.boundingBox())!;
        const b = (await bar.boundingBox())!;
        expect(h.y, `#${id} heading below the bar at ${width} px`).toBeGreaterThanOrEqual(b.y + b.height);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const analysis = page.locator('.analysis');
    for (const b of await analysis.locator('.dbtn').all()) await expect(b).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('Énergie: the outdoor temperature line', () => {
  test('Mois: the line on its own °C axis, its legend, « Dehors » in the inspector; the switch hides it and is remembered', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await previousMonth(page);
    const bars = page.locator('.bars-w');
    const toggle = bars.getByRole('button', { name: 'Température extérieure' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(bars.locator('path.t-line').first()).toBeVisible();
    // Both axes are labelled: kWh on the left, °C on the right.
    await expect(bars.locator('text.yl').first()).toHaveText('0');
    expect(await bars.locator('text.tl').count()).toBeGreaterThanOrEqual(2);
    await expect(bars.locator('text.unit.t')).toHaveText('°C');
    await expect(bars.locator('svg[role="img"]').first()).toHaveAttribute('aria-label', /Température extérieure de −?\d+,\d\s°C à −?\d+,\d\s°C/);
    // The inspector (card or sheet) and the hidden table read « Dehors moy. » for the day.
    const keys = houseBars(page).getByRole('button');
    await page.locator('#period-label').click({ position: { x: 4, y: 4 } }); // its corner: a phone's return pill sits under the label
    await keys.nth(4).focus();
    await page.keyboard.press('ArrowRight');
    const inspector = page.locator('.inspector').filter({ visible: true }).last();
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText(/Dehors moy\.\s*−?\d+,\d\s°C/);
    await expect(bars.locator('.visually-hidden thead th', { hasText: 'Dehors moy.' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    // Hidden, then still hidden after a reload (per device), then shown again.
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(bars.locator('path.t-line')).toHaveCount(0);
    await expect(bars.locator('text.tl')).toHaveCount(0);
    await page.reload();
    await settled(page);
    await expect(page.locator('.bars-w').getByRole('button', { name: 'Température extérieure' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.bars-w path.t-line')).toHaveCount(0);
    await page.locator('.bars-w').getByRole('button', { name: 'Température extérieure' }).click();
    await expect(page.locator('.bars-w path.t-line').first()).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('Jour: the Courbe draws the hours and its readout says « Dehors »', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await page.getByRole('radio', { name: 'Jour' }).click();
    await settled(page);
    // Yesterday's Courbe is complete whatever the hour (the newest day may still be filling).
    await page.getByRole('button', { name: 'Période précédente' }).click();
    await settled(page);
    const curve = page.locator('#curve');
    await expect(curve.locator('path.t-line')).toBeVisible({ timeout: 20_000 });
    await expect(curve.locator('.readout')).toContainText('Dehors');
    await expect(curve.getByRole('button', { name: 'Température extérieure' })).toHaveAttribute('aria-pressed', 'true');
    // The 7 days ending on it carry their daily means.
    await expect(page.locator('.bars-w path.t-line').first()).toBeVisible();
  });
});

test.describe('Énergie Tableau board', () => {
  test.skip(({ isMobile }) => isMobile, 'explicit widths');

  test('1440: Mois puts the bars beside the Résumé, then the split, the Courbe’s day and the rooms in one row; Jour leads with the Courbe', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/energy');
    await settled(page);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const bars = await box('.bars-w');
    const hero = await box('.hero');
    expect(Math.abs(bars.y - hero.y), 'bars and Résumé on one row').toBeLessThan(2);
    expect(hero.x).toBeGreaterThan(bars.x + bars.width);
    const row = [await box('#offpeak'), await box('.w-curve'), await box('.w-where')];
    expect(new Set(row.map((b) => Math.round(b.y))).size, 'one row of three').toBe(1);
    // One Courbe and one Où part on the page: the full ones open from the widgets.
    await expect(page.locator('#curve')).toHaveCount(0);
    await expect(page.locator('#energy-where')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Exporter (CSV)' })).toHaveCount(0);
    // The Chauffage key figure opens the rooms and lands on them, again after « Replier la liste ».
    const where = page.locator('#energy-where');
    const heating = page.locator('.hero .keys a[href="#energy-where"]');
    // In the first days of a month no day is fully measured yet and its slot is empty: the month before has the figure.
    if ((await heating.count()) === 0) await previousMonth(page);
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => scrollTo(0, 0));
      await heating.click();
      await expect(where).toBeVisible();
      await expect(where).toBeInViewport();
      await page.getByRole('button', { name: 'Replier la liste' }).click();
      await expect(where).toBeHidden();
    }
    await page.evaluate(() => scrollTo(0, 0));
    // « par demi-heure › » opens the full Courbe in a sheet.
    await page.locator('.w-curve').getByRole('button', { name: /^par demi-heure, courbe du / }).click();
    await expect(page.locator('dialog[open] #curve')).toBeVisible();
    await closeCurve(page);
    await expect(page.locator('.w-curve').getByRole('button', { name: /^par demi-heure, courbe du / })).toBeFocused();
    await page.getByRole('radio', { name: 'Jour', exact: true }).click();
    await settled(page);
    const curve = await box('#curve');
    const dayHero = await box('.hero');
    expect(Math.abs(curve.y - dayHero.y), 'Courbe and Résumé on one row').toBeLessThan(2);
    expect(dayHero.x).toBeGreaterThan(curve.x + curve.width);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('390: the Résumé comes first, then the evidence; the summary widgets open the full Courbe and rooms', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/energy');
    await settled(page);
    // On a one-column board the Résumé's box steps aside: its answer leads, the key figures follow the bars.
    const hero = (await page.locator('.hero .answer').boundingBox())!;
    const bars = (await page.locator('.bars-w').boundingBox())!;
    const keys = (await page.locator('.hero .keys').boundingBox())!;
    expect(hero.y).toBeLessThan(bars.y);
    expect(keys.y).toBeGreaterThan(bars.y + bars.height);
    // The first viewport holds the answer and the top of the chart.
    expect(bars.y).toBeLessThan(844);
    await expect(page.locator('.w-where')).toBeVisible();
    await expect(page.locator('.w-curve')).toBeVisible();
    await page.locator('.w-curve').getByRole('button', { name: /^par demi-heure, courbe du / }).click();
    await expect(page.locator('dialog[open] #curve')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await closeCurve(page);
    await page.locator('.w-where').getByRole('link', { name: 'Tout voir' }).click();
    await expect(page.locator('#energy-where')).toBeInViewport();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('Énergie layout', () => {
  test.skip(({ isMobile }) => isMobile, 'runs once, at explicit widths');

  test('ends with its last panel: no empty tail', async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/energy');
      await settled(page);
      const tail = await page.evaluate(() => {
        const panels = [...document.querySelectorAll('main .panel, main .end')];
        const bottom = Math.max(...panels.map((p) => p.getBoundingClientRect().bottom + scrollY));
        return document.scrollingElement!.scrollHeight - bottom;
      });
      // main's bottom padding (88 px + safe area on a phone, 24 px on desktop) and nothing more.
      expect(tail, `tail at ${width} px`).toBeLessThanOrEqual(width < 1024 ? 100 : 30);
    }
  });

  test('the Courbe readout keeps its height idle and while scrubbing every half-hour (R2)', async ({ page }) => {
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/energy');
      await settled(page);
      await openCurve(page);
      const readout = page.locator('#curve .readout');
      // The day the page opens on has radiator data in the simulator: the radiator fields (and their reasons) are measured too.
      await expect(readout.locator('dt', { hasText: /^Radiateurs$/ })).toHaveCount(1);
      await expect(readout.locator('dt', { hasText: /^Reste$/ })).toHaveCount(1);
      const slider = page.locator('#curve').getByRole('slider', { name: SCRUB });
      const idle = (await readout.boundingBox())!.height;
      const heights = new Set<number>();
      // Nothing is cut, at every half-hour: each field holds its texts (the shown one and the stacked hidden ones).
      const clipped = () =>
        readout.evaluate((el) =>
          [...el.querySelectorAll('dd, dd > .v')].filter((d) => d.scrollWidth > d.clientWidth + 0.5).map((d) => d.textContent)
        );
      await slider.focus();
      await page.keyboard.press('Home');
      const n = Number(await slider.getAttribute('aria-valuemax')) + 1;
      for (let i = 0; i < n; i++) {
        heights.add((await readout.boundingBox())!.height);
        expect(await clipped(), `clipped at ${width} px, half-hour ${i}`).toEqual([]);
        await page.keyboard.press('ArrowRight');
      }
      expect([...heights], `readout at ${width} px`).toEqual([idle]);
    }
  });

  test('Température et chauffe keeps its readout height while scrubbing, on the half-hour it shares with the Courbe', async ({ page }) => {
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/energy');
      await settled(page);
      await page.getByRole('radio', { name: 'Jour', exact: true }).click();
      const panel = page.locator('section.panel.inner', { has: page.getByRole('heading', { name: 'Température et chauffe' }) });
      await expect(panel).toHaveAttribute('aria-busy', 'false');
      const body = panel.locator('.body');
      const readout = panel.locator('.readout');
      const slider = panel.getByRole('slider');
      const idle = (await readout.boundingBox())!.height;
      const tall = (await body.boundingBox())!.height;
      // The reserved height is the chart's own: the skeleton before it held the same place.
      expect(await body.evaluate((el) => parseFloat(getComputedStyle(el).minHeight)), `reserved at ${width} px`).toBeGreaterThanOrEqual(tall - 16);
      const heights = new Set<number>();
      await slider.focus();
      await page.keyboard.press('Home');
      const n = Number(await slider.getAttribute('aria-valuemax')) + 1;
      for (let i = 0; i < n; i += 3) {
        heights.add((await readout.boundingBox())!.height);
        for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight');
      }
      expect([...heights], `room readout at ${width} px`).toEqual([idle]);
      // The Courbe shows the same half-hour.
      const when = (await panel.locator('.readout .when dd').textContent())!.trim();
      await expect(page.locator('#curve .readout .when dd')).toHaveText(when);
    }
  });
});

test.describe('Énergie Résumé and context (UX batch 6)', () => {
  test.skip(({ isMobile }) => isMobile, 'explicit widths');

  test('first viewport at 390 × 844: title, views, period, the figure, its range, the comparison and the first chart’s head', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/energy');
    await settled(page);
    for (const loc of [
      page.getByRole('heading', { level: 1, name: 'Énergie' }),
      page.getByRole('radiogroup', { name: 'Période' }),
      page.locator('#period-label'),
      page.locator('.hero .big'),
      page.locator('.hero .range'),
      page.locator('.hero .cmp'),
      page.locator('.hero .base'),
      // FRONTEND audit §4: the split bar waits under « Détails », so the first chart starts on the first screen.
      page.locator('.bars-w .whead')
    ]) {
      const b = (await loc.boundingBox())!;
      expect(b.y + b.height, (await loc.evaluate((e) => e.className || e.tagName)) as string).toBeLessThanOrEqual(844);
    }
  });

  test('1440 × 900: the whole Résumé and the top of the bars; the key figures link to their sections', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/energy');
    await settled(page);
    const hero = (await page.locator('.hero').boundingBox())!;
    expect(hero.y + hero.height).toBeLessThanOrEqual(900);
    const chart = (await page.getByRole('img', { name: 'Consommation de la maison par jour' }).boundingBox())!;
    expect(chart.y).toBeLessThan(900);
    await expect(page.locator('.hero .keys a')).not.toHaveCount(0);
    for (const a of await page.locator('.hero .keys a').all()) {
      const id = (await a.getAttribute('href'))!.slice(1);
      expect(await page.locator(`[id="${id}"]`).count(), `#${id} exists`).toBe(1);
    }
  });

  test('the condensed period bar appears once the navigator is scrolled away, steps the period, moves nothing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/energy');
    await settled(page);
    const bar = page.getByTestId('period-bar');
    await expect(bar).not.toHaveClass(/shown/);
    const label = page.locator('#period-label');
    const month = (await label.textContent())!;
    await page.mouse.wheel(0, 1200);
    await expect(bar).toHaveClass(/shown/);
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    await expect(bar).toContainText(month);
    await bar.locator('button').first().click();
    await expect(label).not.toHaveText(month);
    await expect(bar).not.toContainText(month);
    await page.mouse.wheel(0, -5000);
    await expect(bar).not.toHaveClass(/shown/);
  });

  test('the hero Fiche and the export menu: open at 320 px without sideways scroll; the menu downloads', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/energy');
    await settled(page);
    await page.locator('.hero .fig').first().click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Linky · Enedis via MyElectricalData');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    const item = await exportItem(page, 'Exporter la période (CSV)');
    await expect(item).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const [dl] = await Promise.all([page.waitForEvent('download'), item.click()]);
    expect(dl.suggestedFilename()).toMatch(/^energie_.*_day\.csv$/);
    // One export button: the header's (no second one at the end of the page).
    await expect(page.getByRole('button', { name: 'Exporter (CSV)' })).toHaveCount(0);
  });

  test('desktop: the hero figure by keyboard: Enter opens the Fiche with its Source and Nature, Esc gives focus back', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/energy');
    await settled(page);
    const fig = page.locator('.hero .fig').first();
    await fig.focus();
    await page.keyboard.press('Enter');
    const card = page.locator('.fiche');
    await expect(card).toBeVisible();
    await expect(card.locator('dt', { hasText: /^Source$/ })).toHaveCount(1);
    await expect(card.locator('dt', { hasText: /^Nature$/ })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(fig).toBeFocused();
  });
});

// FRONTEND audit 2026-12-18 §4, §5, §6: one resolved period on the board, a labelled wait, a notice for a failure.
test.describe('Énergie: period changes and failures', () => {
  /** Holds every report request for the period length given until `release` is called. */
  function hold(page: Page, delays: Record<number, number>) {
    return page.route('**/api/energy?*', async (route) => {
      const u = new URL(route.request().url());
      const from = u.searchParams.get('period_from');
      const to = u.searchParams.get('period_to');
      const days = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) : 0;
      const wait = days === 1 ? delays[1] : days === 7 ? delays[7] : 0;
      if (wait) await new Promise((r) => setTimeout(r, wait));
      await route.continue().catch(() => {});
    });
  }

  test('Mois → Semaine → Jour answered in reverse order: only Jour lands, the old report named while it waits, never two boards', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await hold(page, { 7: 2500, 1: 900 });
    const label = page.locator('#period-label');
    const monthTitle = (await label.getAttribute('aria-label')) ?? (await label.innerText());
    await page.getByRole('radio', { name: 'Semaine' }).click();
    await page.getByRole('radio', { name: 'Jour' }).click();
    // The controls answer at once; the board still shows the month, dimmed and named.
    await expect(page.getByRole('radio', { name: 'Jour' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.stale')).toHaveText(/^Affiché\s:\s.+ · chargement…$/);
    await expect(page.locator('.stale')).toContainText(monthTitle);
    await expect(page.locator('.panels')).toHaveCount(1);
    // Jour lands, then Semaine's late answer must change nothing.
    await expect(page.locator('#curve')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.stale')).toHaveCount(0);
    await expect(page.locator('#bars-title')).toHaveText(/^Les 7 jours jusqu’au /);
    await page.waitForTimeout(2500);
    await expect(page.getByRole('radio', { name: 'Jour' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#bars-title')).toHaveText(/^Les 7 jours jusqu’au /);
    await expect(page.locator('.panels')).toHaveCount(1);
    await expect(page.locator('.board-ghost')).toHaveCount(0);
  });

  test('a view switch never lays the old board over the new one: one figure at a time', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    await page.getByRole('radio', { name: 'Semaine' }).click();
    // Sampled over the switch: the hero never shows two figures, and there is never a second board.
    const samples: { panels: number; rolling: number }[] = [];
    for (let i = 0; i < 20; i++) {
      samples.push(
        await page.evaluate(() => ({
          panels: document.querySelectorAll('.panels').length,
          rolling: document.querySelectorAll('.hero .big .tick.rolling').length
        }))
      );
      await page.waitForTimeout(25);
    }
    expect(samples.every((s) => s.panels === 1 && s.rolling === 0)).toBe(true);
  });

  test('a failed period change: Maison’s notice (what failed, what is still shown, Réessayer), the report kept', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    const figure = await page.locator('.hero .big').innerText();
    const label = page.locator('#period-label');
    const shownTitle = (await label.getAttribute('aria-label')) ?? (await label.innerText());
    await page.route('**/api/energy?*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.getByRole('button', { name: 'Période précédente' }).first().click();
    const alert = page.getByRole('alert').filter({ hasText: 'chargement impossible' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(`Toujours à l’écran\u00a0: ${shownTitle}.`);
    await expect(page.locator('.hero .big')).toHaveText(figure);
    await expect(page.getByRole('heading', { level: 2, name: shownTitle })).toBeVisible();
    await page.unroute('**/api/energy?*');
    await alert.getByRole('button', { name: 'Réessayer' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: shownTitle })).toHaveCount(0);
  });

  test('the running month: the last measured day is marked and the days after it are blank, never zero', async ({ page }) => {
    await page.goto('/energy');
    await settled(page);
    const chart = page.locator('.bars-w');
    const edge = chart.locator('.edge');
    // On the 1st the latest month is last month, complete: nothing to mark.
    test.skip((await edge.count()) === 0 && new Date().getDate() <= 2, 'the latest month is complete today');
    await expect(edge).toHaveCount(1);
    await expect(chart.locator('svg desc')).toHaveText(/^Mesuré jusqu’au \d{1,2}\/\d{1,2}, les jours suivants sont à venir$/);
    // Early in a month the words have no room left of the rule and are left out; from its middle on they always fit.
    const words = chart.locator('.edge-t:not(.ahead)');
    const day = Number((await chart.locator('svg desc').textContent())!.match(/(\d{1,2})\//)![1]);
    if (day >= 15) await expect(words).toHaveCount(1);
    for (const w of await words.allTextContents()) expect(w).toMatch(/^jusqu’au \d{1,2}\/\d{1,2}$/);
  });

  test('phone: the cost and the days it covers lead, the details fold, the first chart starts on the first screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/energy');
    await settled(page);
    const answer = page.locator('.hero .answer');
    await expect(answer.locator('.range')).toBeVisible();
    // The cost's parts and the split bar wait under « Détails »; the comparison lines stay.
    await expect(answer.getByRole('button', { name: 'Détails', exact: true })).toBeVisible();
    await expect(answer.locator('.parts')).toBeHidden();
    const top = await page.locator('.bars-w').evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeLessThan(844 - 200);
    expect(await overflow(page)).toBe(0);
  });
});
