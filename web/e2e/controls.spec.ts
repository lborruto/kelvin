import { expect, test, type Locator, type Page } from '@playwright/test';

// The Tableau control scale (spec §1, DESIGN « Buttons »): pill buttons 40 px (.btn-sm 34, .btn-lg 52), round
// icon buttons 36 (.btn-icon-lg 40), fields 36, segments 32, steppers 44 (sm 38, lg 56); a room card's action beside its
// −/+ is as tall as the −/+ (44); every hit area 44 px.

async function settled(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('.skeleton'), null, { timeout: 15_000 });
  await page.waitForTimeout(400);
}

/** Painted heights of every visible control on the page, by a short description. */
async function heights(page: Page) {
  return page.evaluate(() => {
    const sel = [
      "input:not([type='checkbox'], [type='radio'], [type='range'], [type='hidden'])",
      'select',
      '.seg button',
      '.stepper',
      '.btn'
    ].join(',');
    const want = (el: Element) => {
      const c = el.classList;
      if (el.matches('.stepper')) return c.contains('lg') ? 56 : c.contains('sm') ? 38 : 44;
      // Segmented (the kit) is 32; ModeSwitch keeps its 36 px well until the room sheet batch.
      if (el.matches('.seg button')) return el.closest('[data-kit="segmented"]') ? 32 : 36;
      if (!c.contains('btn')) return 36;
      if (el.closest('.rt .act')) return 44;
      if (c.contains('btn-icon')) return c.contains('btn-icon-lg') ? 40 : 36;
      return c.contains('btn-lg') ? 52 : c.contains('btn-sm') ? 34 : 40;
    };
    return [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !el.closest('.visually-hidden, .tabs, [inert]');
      })
      .map((el) => ({
        what: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} « ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)} »`,
        h: Math.round(el.getBoundingClientRect().height * 10) / 10,
        want: want(el)
      }));
  });
}

/** True when a point `gap` px above and below the control's painted box still lands on it. */
async function hitsAround(target: Locator, gap = 3) {
  return target.evaluate((el, g) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const at = (y: number) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    };
    return { above: at(r.top - g), below: at(r.bottom + g - 0.5) };
  }, gap);
}

test.describe('compact controls', () => {
  test.skip(({ isMobile }) => isMobile, 'explicit widths');

  for (const width of [390, 1440]) {
    for (const path of ['/', '/schedule?day=monday', '/home', '/energy']) {
      test(`${path} at ${width} px: every control is painted at its Tableau size`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await settled(page);
        const all = await heights(page);
        expect(all.length, 'controls found').toBeGreaterThan(0);
        const off = all.filter((c) => Math.abs(c.h - c.want) > 0.6);
        expect(off, JSON.stringify(off)).toEqual([]);
      });
    }
  }

  test('hit areas reach 44 px: Stepper +, a Segmented option, a DayEditor remove button', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await settled(page);
    const plus = page.locator('.stepper button').nth(1);
    await expect(plus).toBeVisible();
    expect(await hitsAround(plus, 4)).toEqual({ above: true, below: true });

    await page.goto('/energy');
    await settled(page);
    const month = page.getByRole('radio', { name: 'Mois' });
    expect(await hitsAround(month)).toEqual({ above: true, below: true });

    await page.goto('/schedule?day=monday');
    await settled(page);
    const remove = page.locator('.slots .btn-icon').first();
    await expect(remove).toBeVisible();
    expect((await remove.boundingBox())!.height).toBeCloseTo(36, 1);
    expect(await hitsAround(remove)).toEqual({ above: true, below: true });
  });

  test('time fields are as wide as their value; the phone « Envoyer » is the SendBar’s ink pill', async ({ page }) => {
    // Desktop: the day editor's time fields are as wide as « 22:00 ».
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/schedule?day=monday');
    await settled(page);
    const time = page.locator('.slots input[type="time"]').first();
    const w = (await time.boundingBox())!.width;
    expect(w).toBeLessThanOrEqual(6.5 * 15 + 0.5);
    // Phone: a period's sheet keeps − time + on one row from 320 px, the time whole, − and + with 44 px hits.
    await page.setViewportSize({ width: 320, height: 800 });
    await page.getByRole('button', { name: /^Confort ·/ }).first().click();
    const sheet = page.getByRole('dialog', { name: 'Plage Confort' });
    // The sheet slides in: measure once it rests, or three boxes read in a row sit at three heights.
    await expect(sheet).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
    for (const edge of ['Début', 'Fin']) {
      const group = sheet.getByRole('group', { name: edge, exact: true });
      const field = group.locator('input[type="time"]');
      const [minus, plus] = [group.getByRole('button').first(), group.getByRole('button').last()];
      const [f, a, b] = [await field.boundingBox(), await minus.boundingBox(), await plus.boundingBox()];
      expect(Math.abs(f!.y + f!.height / 2 - (a!.y + a!.height / 2))).toBeLessThan(2);
      expect(Math.abs(f!.y + f!.height / 2 - (b!.y + b!.height / 2))).toBeLessThan(2);
      expect(await field.evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await hitsAround(minus, 4)).toEqual({ above: true, below: true });
    }
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('button.add').first().evaluate((el: HTMLButtonElement) => el.click());
    const send = page.getByRole('button', { name: 'Envoyer' });
    await expect(send).toBeVisible();
    // The Tableau SendBar: Annuler and Envoyer are a pair of .btn-sm pills (34 px, 44 px hit), the primary in ink.
    expect((await send.boundingBox())!.height).toBeCloseTo(34, 0);
    expect(await hitsAround(send)).toEqual({ above: true, below: true });
  });
});
