import { expect, test, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import { parisAt, parisDay, serverNow } from './clock';

// « Écran maison » (TABLET.md): the optional wall display of Maison, on touch tablets at their real aspect ratios.
// The same layout in both orientations and across 1024 / 1280 px, a stable room order kept on this device, one send
// per burst whatever happens to the screen in between (rotation within 1,5 s of a tap, rotation while holding +, a
// scroll starting on a control), writes held while the data is not current, a calm screen at rest, the quiet night,
// the honest keep-screen-on state, and a long-running session (midnight, a lost connection, a second client, the
// session ending). Runs once (desktop project): every test makes its own tablet context.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'its own tablet contexts');

const STATE = 'e2e/.auth/state.json';
type Prefs = { wallMode?: boolean; keepAwake?: boolean; wallNight?: boolean; wallRoomOrder?: string[] };

async function tablet(browser: Browser, w: number, h: number, prefs: Prefs = {}, touch = true): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    storageState: STATE,
    viewport: { width: w, height: h },
    hasTouch: touch,
    isMobile: touch,
    locale: 'fr-FR',
    serviceWorkers: 'block'
  });
  await ctx.addInitScript((p) => {
    if (!sessionStorage.getItem('wall-seeded')) {
      localStorage.setItem('kelvin-device', JSON.stringify({ wallMode: true, ...p }));
      sessionStorage.setItem('wall-seeded', '1');
    }
  }, prefs);
  return { ctx, page: await ctx.newPage() };
}

/** Every setpoint request the page sends, by room. */
function sends(page: Page) {
  const out: { room: string; kind: string; value: number }[] = [];
  page.on('request', (r: Request) => {
    const m = r.method() === 'POST' && /\/api\/rooms\/([^/]+)\/setpoint$/.exec(r.url());
    if (m) out.push({ room: m[1], ...(r.postDataJSON() as { kind: string; value: number }) });
  });
  return out;
}
const byRoom = (s: { room: string }[]) => s.reduce<Record<string, number>>((a, x) => ((a[x.room] = (a[x.room] ?? 0) + 1), a), {});
const num = (t: string | null) => Number((t ?? '').replace(/[^\d,]/g, '').replace(',', '.'));

async function ready(page: Page) {
  await expect(page.locator('.rt.wall')).toHaveCount(3, { timeout: 20_000 });
  await expect(page.locator('.fresh')).toHaveText(/À jour|Dernier relevé/);
}
const stepper = (page: Page, room: string) => page.locator('.rt.wall').filter({ has: page.locator('.n', { hasText: new RegExp(`^${room}$`) }) }).locator('.stepper');
const shown = async (page: Page, room: string) => num(await stepper(page, room).locator('output').textContent());

// The simulator is shared by the suite: put back each room's Confort as it was.
let initial: Record<string, number> = {};
test.beforeAll(async ({ request }) => {
  const snap = await (await request.get('/api/house')).json();
  for (const r of snap.house.radiators as { room_id: string; comfort: number | null }[]) if (r.comfort != null) initial[r.room_id] ??= r.comfort;
});
test.afterAll(async ({ request }) => {
  for (const [room, value] of Object.entries(initial))
    if (room !== 'p-ch2') await request.post(`/api/rooms/${room}/setpoint`, { headers: { 'X-Kelvin': '1' }, data: { kind: 'comfort', value } });
  initial = {};
});

const SIZES: [number, number][] = [
  [768, 1024],
  [820, 1180],
  [1024, 768],
  [1180, 820],
  [1280, 800],
  [600, 800]
];

test('the same wall layout on every tablet size: no shell, rooms in place, large type and discs, no sideways scroll', async ({ browser }) => {
  for (const [w, h] of SIZES) {
    const { ctx, page } = await tablet(browser, w, h);
    await page.goto('/');
    await ready(page);
    await expect(page.locator('.side, .tabs')).toHaveCount(0);
    await expect(page.locator('.rt.wall .n')).toHaveText(['Chambre 1', 'Salon', 'Chambre 2']);
    const m = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll<HTMLElement>('.rt.wall')];
      const px = (el: Element | null, p = 'font-size') => (el ? parseFloat(getComputedStyle(el).getPropertyValue(p)) : 0);
      return {
        scroll: document.documentElement.scrollWidth - innerWidth,
        widths: tiles.map((t) => t.getBoundingClientRect().width),
        reading: px(document.querySelector('.rt.wall .wt.num')),
        name: px(document.querySelector('.rt.wall .n')),
        disc: document.querySelector('.rt.wall .stepper button')?.getBoundingClientRect().width ?? 0,
        // The reading stands at the same height in the two online rooms of a row.
        readTops: tiles.slice(0, 2).map((t) => Math.round(t.querySelector('.wt')!.getBoundingClientRect().top))
      };
    });
    expect(m.scroll, `${w}×${h}`).toBeLessThanOrEqual(0);
    expect(Math.min(...m.widths), `${w}×${h}`).toBeGreaterThanOrEqual(280);
    expect(m.reading).toBeGreaterThanOrEqual(44);
    expect(m.name).toBeGreaterThanOrEqual(20);
    expect(m.disc).toBeGreaterThanOrEqual(52);
    if (w > 600) expect(m.readTops[0]).toBe(m.readTops[1]);
    // Commands for an unreachable room: none (no −/+), and it keeps its place, third.
    await expect(page.locator('.rt.wall.offline').getByRole('button')).toHaveCount(0);
    await ctx.close();
  }
});

test('rotation keeps the same tiles, the same room panel and the same draft (sweeps 1023/1024 … 1384/1385)', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1023, 800);
  await page.goto('/?sheet=p-salon');
  const sheet = page.getByRole('dialog', { name: 'Salon' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.querySelector('dialog.room-sheet .panel')!.setAttribute('data-mark', '1'));
  for (const w of [1023, 1024, 1252, 1253, 1279, 1280, 1384, 1385]) {
    await page.setViewportSize({ width: w, height: 800 });
    await expect(sheet).toHaveClass(/v-modal/);
    await expect(sheet.locator('.panel.modal[data-mark]')).toHaveCount(1);
  }
  await ctx.close();
});

test('Maison (not wall) keeps its board stacked from the rail to the full sidebar, then goes beside once', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1252, height: 900 }, locale: 'fr-FR', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('.body > .board')).toBeVisible({ timeout: 20_000 });
  const cols = () => page.evaluate(() => getComputedStyle(document.querySelector('.body .board')!).gridTemplateColumns.split(' ').length);
  for (const w of [1024, 1252, 1253, 1279, 1280, 1384, 1385, 1411]) {
    await page.setViewportSize({ width: w, height: 900 });
    expect(await cols(), `${w}`).toBe(1);
  }
  for (const w of [1412, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    expect(await cols(), `${w}`).toBe(2);
  }
  await ctx.close();
});

test('rotating within 1,5 s of a tap: no remount, one send for that room only, with the tapped value', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 820, 1180);
  const sent = sends(page);
  await page.goto('/');
  await ready(page);
  const before = await shown(page, 'Salon');
  await stepper(page, 'Salon').evaluate((el) => el.setAttribute('data-mark', '1'));
  await stepper(page, 'Salon').getByRole('button', { name: /^Augmenter/ }).tap();
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(page.locator('[data-mark]')).toHaveCount(1);
  expect(sent).toEqual([]);
  await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
  await page.waitForTimeout(2000);
  expect(byRoom(sent)).toEqual({ 'p-salon': 1 });
  expect(sent[0]).toEqual({ room: 'p-salon', kind: 'comfort', value: before + 0.5 });
  // The confirmation says the setting is applied, in place.
  await expect(page.locator('.rt.wall').filter({ hasText: 'Salon' })).toContainText(/Consigne confirmée|En attente du radiateur/);
  await expect.poll(() => shown(page, 'Salon'), { timeout: 20_000 }).toBe(before + 0.5);
  await ctx.close();
});

test('rotating while + is held: the hold goes on, one send after the release with the value shown', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 820, {}, false);
  const sent = sends(page);
  await page.goto('/');
  await ready(page);
  const before = await shown(page, 'Chambre 1');
  const plus = stepper(page, 'Chambre 1').getByRole('button', { name: /^Augmenter/ });
  const box = (await plus.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(400);
  const box2 = (await plus.boundingBox())!;
  await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await page.mouse.up();
  const after = await shown(page, 'Chambre 1');
  expect(after).toBeGreaterThan(before);
  await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
  await page.waitForTimeout(2000);
  expect(sent).toEqual([{ room: 'p-ch1', kind: 'comfort', value: after }]);
  await ctx.close();
});

test('a scroll that starts on + changes nothing', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 640);
  const sent = sends(page);
  await page.goto('/');
  await ready(page);
  const before = await shown(page, 'Salon');
  const box = (await stepper(page, 'Salon').getByRole('button', { name: /^Augmenter/ }).boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
    yDistance: -240,
    gestureSourceType: 'touch',
    speed: 600
  });
  await page.waitForTimeout(2500);
  // On CI's headless Linux the synthesized gesture does not scroll and arrives as a plain tap (which rightly steps):
  // the case is only meaningful where it scrolled. The pointercancel rule itself is pinned in Stepper.test.ts.
  const scrolled = await page.evaluate(() => scrollY);
  test.skip(scrolled === 0, 'the synthesized touch scroll did not scroll on this platform');
  expect(sent).toEqual([]);
  expect(await shown(page, 'Salon')).toBe(before);
  await ctx.close();
});

test('the connection lost: the last reading is said, −/+ wait; back: live again, then one send', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 820);
  const sent = sends(page);
  await page.goto('/');
  await ready(page);
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await expect(page.locator('.fresh')).toContainText(/Hors connexion/);
  await expect(page.locator('.fresh')).toContainText('Commandes en attente de données à jour');
  const plus = stepper(page, 'Salon').getByRole('button', { name: /^Augmenter/ });
  await expect(plus).toHaveAttribute('aria-disabled', 'true');
  const before = await shown(page, 'Salon');
  // (force: Playwright itself waits for an aria-disabled control; a finger does not)
  await plus.tap({ force: true });
  await page.waitForTimeout(2000);
  expect(sent).toEqual([]);
  expect(await shown(page, 'Salon')).toBe(before);
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page.locator('.fresh')).toHaveText(/^(À jour|Dernier relevé à \d\d:\d\d)$/, { timeout: 15_000 });
  await expect(plus).toHaveAttribute('aria-disabled', 'false');
  await plus.tap();
  await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
  expect(sent[0].value).toBe(before + 0.5);
  await ctx.close();
});

test('a phone changes a room meanwhile: the tablet shows the reported value, no snap-back, nothing sent from here', async ({ browser, request }) => {
  const { ctx, page } = await tablet(browser, 820, 1180);
  const sent = sends(page);
  await page.goto('/');
  await ready(page);
  const before = await shown(page, 'Chambre 1');
  const target = before >= 22 ? before - 1 : before + 1;
  const r = await request.post('/api/rooms/p-ch1/setpoint', { headers: { 'X-Kelvin': '1' }, data: { kind: 'comfort', value: target } });
  expect(r.status()).toBe(202);
  await expect.poll(() => shown(page, 'Chambre 1'), { timeout: 20_000 }).toBe(target);
  await page.waitForTimeout(3000);
  expect(await shown(page, 'Chambre 1')).toBe(target);
  expect(sent).toEqual([]);
  await ctx.close();
});

test('this device keeps its room order through a reload; « Quitter l’écran maison » gives Maison back', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 820, { wallRoomOrder: ['p-ch2', 'p-salon', 'p-ch1'] });
  await page.goto('/');
  await ready(page);
  await expect(page.locator('.rt.wall .n')).toHaveText(['Chambre 2', 'Salon', 'Chambre 1']);
  await page.reload();
  await ready(page);
  await expect(page.locator('.rt.wall .n')).toHaveText(['Chambre 2', 'Salon', 'Chambre 1']);
  // Privacy: no account, no place, no spending on the wall view.
  await expect(page.locator('.wall-view')).not.toContainText(/demo@kelvin\.local|Lyon|€/);
  await page.getByRole('button', { name: 'Quitter l’écran maison' }).click();
  await expect(page.locator('.rt.wall')).toHaveCount(0);
  await expect(page.locator('.side')).toBeVisible();
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('kelvin-device'))) ?? '{}').wallMode).toBe(false);
  await ctx.close();
});

test('Réglages › Cet appareil turns the wall display on, with its keep-on and night switches', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 820, height: 1180 }, locale: 'fr-FR', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/home');
  const wall = page.getByRole('switch', { name: 'Écran maison' });
  await expect(wall).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Garder l’écran allumé' })).toHaveCount(0);
  await wall.click();
  await expect(page.getByRole('switch', { name: 'Garder l’écran allumé' })).toBeVisible();
  await expect(page.getByRole('switch', { name: /Atténuer la nuit/ })).toBeVisible();
  await page.goto('/');
  await ready(page);
  await ctx.close();
});

test('keep the screen on: active, then said when the browser lets go', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 820, { keepAwake: true });
  await ctx.addInitScript(() => {
    let fire = () => {};
    const w = window as unknown as { __wlRelease: () => void };
    w.__wlRelease = () => fire();
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => ({
          released: false,
          release: async () => {},
          addEventListener: (_t: string, f: () => void) => (fire = f)
        })
      }
    });
  });
  await page.goto('/');
  await ready(page);
  await expect(page.locator('.awake')).toHaveText('Écran maintenu allumé');
  await page.evaluate(() => (window as unknown as { __wlRelease: () => void }).__wlRelease());
  await expect(page.locator('.awake')).toHaveText(/^Veille possible/);
  await ctx.close();
});

test('calm at rest: rooms heating loop nothing on the wall display (the tableau’s aura does)', async ({ browser, request }) => {
  // The simulator never reports heating: the first stream answers one snapshot where two rooms heat, then hangs.
  const snap = await (await request.get('/api/house')).json();
  for (const r of snap.house.radiators) if (r.room_id !== 'p-ch2') r.working_rate = 60;
  const body = `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`;
  const loops = async (wall: boolean) => {
    const { ctx, page } = await tablet(browser, 1180, 820, { wallMode: wall });
    let first = true;
    await page.route('**/api/stream', (route) => {
      if (!first) return; // later reconnects hang: the heating snapshot stays on screen
      first = false;
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body });
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __raf: number };
      w.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => (w.__raf++, raf(cb));
    });
    await page.goto('/');
    await expect(page.locator(wall ? '.rt.wall .ti.heat' : '.rt .ti.heat')).toHaveCount(2, { timeout: 20_000 });
    await page.waitForTimeout(2000);
    const r0 = await page.evaluate(() => (window as unknown as { __raf: number }).__raf);
    await page.waitForTimeout(10_000);
    const out = await page.evaluate((r0) => ({
      raf: (window as unknown as { __raf: number }).__raf - r0,
      infinite: document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length,
      running: document.getAnimations().filter((a) => a.playState === 'running').length
    }), r0);
    await ctx.close();
    return out;
  };
  const tableau = await loops(false);
  expect(tableau.infinite).toBeGreaterThan(0);
  const wall = await loops(true);
  expect(wall).toEqual({ raf: 0, infinite: 0, running: 0 });
});

test('the quiet night: dimmed after a minute; the first touch only wakes it', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 1180, 820, { wallNight: true });
  const sent = sends(page);
  const today = parisDay(await serverNow(page));
  await page.clock.install({ time: parisAt(today, 23, 0) });
  await page.goto('/');
  await ready(page);
  await page.clock.runFor(61_000);
  await page.clock.runFor(15_000);
  await expect(page.locator('.wall-view.dim')).toHaveCount(1);
  const before = await shown(page, 'Salon');
  await stepper(page, 'Salon').getByRole('button', { name: /^Augmenter/ }).tap();
  await expect(page.locator('.wall-view.dim')).toHaveCount(0);
  await page.clock.runFor(3000);
  expect(sent).toEqual([]);
  expect(await shown(page, 'Salon')).toBe(before);
  await ctx.close();
});

test('back from sleep: the last reading is shown and −/+ wait until the fresh snapshot, then work', async ({ browser, request }) => {
  const { ctx, page } = await tablet(browser, 1180, 820);
  const sent = sends(page);
  await page.clock.install();
  await page.goto('/');
  await ready(page);
  // The tablet sleeps for a minute; on wake the stream answers slowly.
  const snap = await (await request.get('/api/house')).json();
  let held = true;
  await page.route('**/api/stream', async (route) => {
    while (held) await new Promise((r) => setTimeout(r, 100));
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n` }).catch(() => {});
  });
  const setVisible = (v: boolean) =>
    page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);
  await setVisible(false);
  await page.clock.runFor(60_000);
  await setVisible(true);
  await expect(page.locator('.fresh')).toContainText(/Relevé de \d\d:\d\d · vérification…|Vérification…/);
  const plus = stepper(page, 'Salon').getByRole('button', { name: /^Augmenter/ });
  await expect(plus).toHaveAttribute('aria-disabled', 'true');
  await plus.tap({ force: true });
  await page.clock.runFor(3000);
  expect(sent).toEqual([]);
  // The snapshot answers (then the real stream takes over): live again, −/+ work.
  held = false;
  await page.waitForTimeout(500);
  await page.unroute('**/api/stream');
  await expect
    .poll(async () => {
      await page.clock.runFor(1000);
      return plus.getAttribute('aria-disabled');
    }, { timeout: 20_000 })
    .toBe('false');
  await ctx.close();
});

test('a long run: across midnight and a session ending, no recurring loading, the reconnect stays neutral', async ({ browser }) => {
  const { ctx, page } = await tablet(browser, 820, 1180);
  const today = parisDay(await serverNow(page));
  await page.clock.install({ time: parisAt(today, 23, 59) });
  await page.goto('/');
  await ready(page);
  await expect(page.locator('.clock')).toHaveText('23:59');
  await page.clock.runFor(90_000);
  await expect(page.locator('.clock')).toHaveText(/^00:0\d$/);
  await expect(page.locator('.rt.wall')).toHaveCount(3);
  await expect(page.locator('.wall-view .skeleton, .wall-view [aria-busy="true"]')).toHaveCount(0);
  // The session ends (signed out elsewhere): the next check lands on a neutral « Se reconnecter ».
  await page.route('**/api/auth/me', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: null, logged_in: false, setup: false, reauth: false, simulator: true, server: null }) })
  );
  await page.route('**/api/stream', (r) => r.abort());
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(page).toHaveURL(/\/login\?.*expired=1/, { timeout: 20_000 });
  await expect(page.locator('body')).not.toContainText('demo@kelvin.local');
  await ctx.close();
});
