import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';
import { pinYesterdayAt } from './clock';

// Setpoints (owner, 2026-10-29): −/+ in Programme always sets Confort (during Éco it applies at the next comfort
// slot); nothing is sent while the owner keeps tapping, one command 1,5 s after the last tap; Sauter's Éco stops at
// Confort − 2 °C. The simulator's Salon is in Programme; 23:30 is an Éco period every day of its week.
test.describe.configure({ mode: 'serial' });

const num = (t: string | null) => Number((t ?? '').replace(/[^\d,]/g, '').replace(',', '.'));

/** Every setpoint request the page sends for Salon, with its body. */
function sends(page: Page) {
  const out: { kind: string; value: number }[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/rooms/p-salon/setpoint')) out.push(r.postDataJSON());
  });
  return out;
}

/** The commands the simulator settled lately (the snapshot's `recent`, the command log's tail) for Salon's setpoints. */
async function logged(page: Page, kind: string, skip: Set<string> = new Set()) {
  const snap = await (await page.request.get('/api/house')).json();
  type Entry = { id: string; label_code: string; label_params: { name?: string; kind?: string; value: number } };
  return ([...snap.pending, ...snap.recent] as Entry[])
    .filter((p) => !skip.has(p.id) && p.label_code === 'setpoint' && p.label_params.name === 'Salon' && p.label_params.kind === kind)
    .map((p) => p.label_params.value);
}

/** The ids of the commands already in the log: what a test sends is what comes after. */
async function seen(page: Page) {
  const snap = await (await page.request.get('/api/house')).json();
  return new Set<string>([...snap.pending, ...snap.recent].map((p: { id: string }) => p.id));
}

async function put(page: Page, kind: 'comfort' | 'eco', value: number) {
  const r = await page.request.post('/api/rooms/p-salon/setpoint', { headers: { 'X-Kelvin': '1' }, data: { kind, value } });
  expect(r.status()).toBe(202);
}

async function serious(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);
}

test('Programme during Éco: the dial reads Confort, says when it applies, and offers « Chauffer maintenant… »', async ({ page }) => {
  await pinYesterdayAt(page, 23, 30);
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  const primary = sheet.getByRole('group', { name: 'Consigne Confort' });
  await expect(primary).toBeVisible({ timeout: 20_000 });
  // The big figure is Confort, labelled in words; the room's reading is a sentence under it.
  await expect(primary.locator('.top')).toHaveText('Consigne Confort');
  await expect(primary.locator('.under')).toContainText(/\d+,\d\s°C\s+dans la pièce/);
  await expect(sheet.getByText(/^Pris en compte à la prochaine plage Confort \((06:15|08:30)\)/)).toBeVisible();
  await expect(sheet.locator('.st')).toContainText('Programme · Éco jusqu’à');
  await expect(sheet.getByRole('group', { name: 'Consigne Éco' })).toHaveCount(0);
  expect(await serious(page)).toEqual([]);
  await sheet.getByRole('button', { name: /Chauffer maintenant…$/ }).click();
  await expect(sheet.getByRole('button', { name: 'Lancer' })).toBeVisible();
});

test('five quick taps on + send one command, 1,5 s after the last, with the final value', async ({ page, isMobile }) => {
  test.skip(isMobile, 'shared simulator state: one project runs it');
  await pinYesterdayAt(page, 23, 30);
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  const primary = sheet.getByRole('group', { name: 'Consigne Confort' });
  await expect(primary).toBeVisible({ timeout: 20_000 });
  const before = num(await primary.getByRole('status').textContent());
  const sent = sends(page);
  const earlier = await seen(page);
  const plus = primary.getByRole('button', { name: 'Augmenter Consigne Confort' });
  for (let i = 0; i < 5; i++) await plus.click();
  // Shown at once, dashed (not sent yet), and nothing on the wire while the taps go on.
  await expect(primary.getByRole('status')).toContainText(String(before + 2.5).replace('.', ','));
  await expect(primary).toHaveClass(/pending/);
  expect(sent).toEqual([]);
  await expect.poll(() => sent.length).toBe(1);
  await page.waitForTimeout(500);
  expect(sent).toEqual([{ kind: 'comfort', value: before + 2.5 }]);
  // The simulator's command log holds exactly one new command for these taps, with the final value.
  await expect.poll(() => logged(page, 'comfort', earlier), { timeout: 20_000 }).toEqual([before + 2.5]);
  await put(page, 'comfort', before);
  await expect(primary.getByRole('status')).toContainText(String(before.toFixed(1)).replace('.', ','), { timeout: 20_000 });
});

test('Éco stops at Confort − 2 °C (Sauter) and says so; « Modifier Confort » goes to Confort', async ({ page, isMobile }) => {
  test.skip(isMobile, 'shared simulator state: one project runs it');
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  const eco = sheet.getByRole('group', { name: 'Éco', exact: true });
  await expect(eco).toBeVisible({ timeout: 20_000 });
  const comfort = num(await sheet.getByRole('group', { name: 'Confort', exact: true }).getByRole('status').textContent());
  const sent = sends(page);
  const up = eco.getByRole('button', { name: 'Augmenter Éco' });
  while ((await up.getAttribute('aria-disabled')) !== 'true') await up.click();
  await expect(eco.getByRole('status')).toContainText(String((comfort - 2).toFixed(1)).replace('.', ','));
  await expect(sheet.getByText('Éco ne peut pas dépasser Confort − 2,0 °C')).toBeVisible();
  await sheet.getByRole('button', { name: 'Modifier Confort' }).click();
  await expect(sheet.getByRole('group', { name: 'Confort', exact: true }).getByRole('button', { name: 'Augmenter Confort' })).toBeFocused();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent).toEqual([{ kind: 'eco', value: 2 }]);
  await expect.poll(() => logged(page, 'eco'), { timeout: 20_000 }).toContain(2);
  await put(page, 'eco', 3);
  await expect(eco.getByRole('status')).toContainText(String((comfort - 3).toFixed(1)).replace('.', ','), { timeout: 20_000 });
});

test('Programme › « Modifier les températures » opens a compact sheet: raise Confort, Éco at its limit, one command each', async ({ page, isMobile }) => {
  test.skip(isMobile, 'shared simulator state: one project runs it');
  await page.goto('/schedule?room=p-salon');
  const edit = page.getByRole('button', { name: 'Modifier les températures' });
  await edit.click();
  await expect(page).toHaveURL(/\/schedule\?room=p-salon$/); // no trip to the room
  const sheet = page.getByRole('dialog', { name: 'Températures · Salon' });
  await expect(sheet).toBeVisible();
  expect(await serious(page)).toEqual([]);
  const comfortG = sheet.getByRole('group', { name: 'Confort', exact: true });
  const ecoG = sheet.getByRole('group', { name: 'Éco', exact: true });
  const comfort = num(await comfortG.getByRole('status').textContent());
  const delta = comfort - num(await ecoG.getByRole('status').textContent());
  await expect(sheet.getByText(`${delta.toFixed(1).replace('.', ',')} °C sous le confort`)).toBeVisible();
  const sent = sends(page);
  await comfortG.getByRole('button', { name: 'Augmenter Confort' }).click();
  // Éco keeps its lowering: it moves with Confort.
  await expect(ecoG.getByRole('status')).toContainText(String((comfort - delta).toFixed(1)).replace('.', ','));
  await expect.poll(() => sent.length).toBe(1);
  expect(sent).toEqual([{ kind: 'comfort', value: comfort + 0.5 }]);
  await expect(ecoG.getByRole('status')).toContainText(String((comfort + 0.5 - delta).toFixed(1)).replace('.', ','), { timeout: 20_000 });
  // Éco up to its limit, then closing the sheet at once sends the waiting value (flush), once.
  const up = ecoG.getByRole('button', { name: 'Augmenter Éco' });
  while ((await up.getAttribute('aria-disabled')) !== 'true') await up.click();
  await expect(ecoG.getByRole('status')).toContainText(String((comfort + 0.5 - 2).toFixed(1)).replace('.', ','));
  await expect(sheet.getByText('Éco ne peut pas dépasser Confort − 2,0 °C')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ kind: 'eco', value: 2 });
  await expect(edit).toBeFocused();
  await put(page, 'eco', delta);
  await put(page, 'comfort', comfort);
});

test('dragging along the dial says the target it moves to, the figure follows live, one send after the release', async ({ page, isMobile }, info) => {
  test.skip(isMobile, 'shared simulator state: one project runs it (the touch path is the same pointer code)');
  await pinYesterdayAt(page, 23, 30);
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  const dial = sheet.getByRole('slider', { name: 'Consigne Confort' });
  await expect(dial).toBeVisible({ timeout: 20_000 });
  const primary = sheet.getByRole('group', { name: 'Consigne Confort' });
  const before = num(await primary.getByRole('status').textContent());
  const lo = Number(await dial.getAttribute('aria-valuemin'));
  const hi = Number(await dial.getAttribute('aria-valuemax'));
  // The arc: 270° clockwise from the bottom left (135°), radius 42 % of the ring; its scale runs from
  // min(10, min) to max(26, max), as the dial draws it. The drag starts on the knob.
  const box = (await dial.boundingBox())!;
  const [a, b] = [Math.min(10, lo), Math.max(26, hi)];
  const point = (v: number) => {
    const deg = 135 + 270 * ((v - a) / (b - a));
    const r = box.width * 0.42;
    return { x: box.x + box.width / 2 + r * Math.cos((deg * Math.PI) / 180), y: box.y + box.height / 2 + r * Math.sin((deg * Math.PI) / 180) };
  };
  const sent = sends(page);
  const from = point(before);
  const to = point(before + 2);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(sheet.locator('.dial')).toHaveClass(/dragging/);
  const target = num(await primary.getByRole('status').textContent());
  expect(target * 2).toBe(Math.round(target * 2)); // snapped to 0,5
  expect(target).toBeGreaterThan(before);
  await expect(dial).toHaveAttribute('aria-valuetext', new RegExp(`^${target.toFixed(1).replace('.', ',')}\\s°C, \\d+,\\d\\s°C dans la pièce$`));
  if (process.env.KELVIN_E2E_SHOTS) await sheet.screenshot({ path: `${process.env.KELVIN_E2E_SHOTS}/dial-drag-${info.project.name}.png` });
  // Nothing goes out while the pointer is down.
  await page.waitForTimeout(1800);
  expect(sent).toEqual([]);
  await page.mouse.up();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent).toEqual([{ kind: 'comfort', value: target }]);
  await expect(primary.getByRole('status')).toContainText(target.toFixed(1).replace('.', ','));
  await put(page, 'comfort', before);
});

test('−/+ and the dial share one unsent value: each continues from the figure on screen, one command with the last', async ({ page, isMobile }) => {
  test.skip(isMobile, 'shared simulator state: one project runs it');
  await pinYesterdayAt(page, 23, 30);
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  const primary = sheet.getByRole('group', { name: 'Consigne Confort' });
  const slider = sheet.getByRole('slider', { name: 'Consigne Confort' });
  await expect(primary).toBeVisible({ timeout: 20_000 });
  const figure = primary.getByRole('status');
  const before = num(await figure.textContent());
  const text = (v: number) => String(v.toFixed(1)).replace('.', ',');
  const sent = sends(page);
  const plus = primary.getByRole('button', { name: 'Augmenter Consigne Confort' });
  await slider.press('ArrowUp');
  await expect(figure).toContainText(text(before + 0.5));
  await plus.click();
  await expect(figure).toContainText(text(before + 1));
  await expect(slider).toHaveAttribute('aria-valuenow', String(before + 1));
  await slider.press('ArrowUp');
  await expect(figure).toContainText(text(before + 1.5));
  expect(sent).toEqual([]);
  await expect.poll(() => sent.length).toBe(1);
  await page.waitForTimeout(2000);
  expect(sent).toEqual([{ kind: 'comfort', value: before + 1.5 }]);
  await put(page, 'comfort', before);
  await expect(figure).toContainText(text(before), { timeout: 20_000 });
});
