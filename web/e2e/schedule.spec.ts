import { expect, test, type Page } from '@playwright/test';

// Frontend audit 2026-12-18 §3 and TABLET §5.3: the period sheet says its scope before any edit, edits stay a visible
// draft until « Envoyer », a locked day explains itself, and on a touch screen the week agenda never drags. Chambre 1
// holds five identical weekdays and two locked days (Saturday unrecognised, Sunday ending at midnight). Nothing here
// is sent: every test counts the programme requests and expects none.

function programPuts(page: Page) {
  const puts: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && /\/api\/rooms\/[^/]+\/program$/.test(r.url())) puts.push(r.url());
  });
  return puts;
}

test('phone: the period sheet leads with its scope, « Lundi seul » narrows it, delete says its reach, the draft is kept', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the period sheet is the phone agenda’s');
  const puts = programPuts(page);
  await page.goto('/schedule?room=p-ch1&day=monday');
  await page.getByRole('button', { name: /^Confort ·/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Plage Confort' });
  const scope = sheet.locator('[data-scope]');
  await expect(scope).toHaveText(/^Lun\. à ven\. · 5\sjours$/);
  // The scope sits above the time fields.
  const scopeBox = (await scope.boundingBox())!;
  const startBox = (await sheet.getByLabel('Lundi, plage 1, début').boundingBox())!;
  expect(scopeBox.y).toBeLessThan(startBox.y);
  await expect(sheet.getByRole('button', { name: 'Supprimer sur 5 jours' })).toBeVisible();
  // Monday alone: the end moves on Monday only.
  await sheet.getByRole('button', { name: 'Lundi seul' }).click();
  await expect(scope).toHaveText('Lundi seulement');
  await sheet.getByRole('button', { name: 'Fin plus tard' }).click();
  await expect(sheet.getByText(/^Gardé en brouillon\s: rien n’est envoyé/)).toBeVisible();
  await sheet.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.sendbar .count')).toHaveText('Brouillon · 1 jour modifié');
  await page.locator('.sendbar').getByRole('button', { name: 'Annuler' }).click();
  await expect(page.locator('.sendbar')).toHaveCount(0);
  // Five days, removed, restored.
  await page.getByRole('button', { name: /^Confort ·/ }).first().click();
  await sheet.getByRole('button', { name: 'Fin plus tard' }).click();
  await sheet.getByRole('button', { name: 'Supprimer sur 5 jours' }).click();
  await expect(page.locator('.sendbar .count')).toHaveText('Brouillon · 5 jours modifiés');
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await expect(page.getByRole('button', { name: /^Confort ·/ })).toHaveCount(2);
  await expect(page.locator('.sendbar .count')).toHaveText('Brouillon · 5 jours modifiés');
  await expect(page.getByRole('button', { name: 'Envoyer', exact: true })).toBeVisible();
  expect(puts).toEqual([]);
});

test.describe('tablet in landscape (1180 × 820, touch)', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

  test('a scroll from a block, an edge or empty space changes nothing; a tap selects; rotation keeps the draft and sends nothing', async ({
    page,
    isMobile
  }) => {
    test.skip(isMobile, 'one project runs the tablet');
    const puts = programPuts(page);
    await page.goto('/schedule?room=p-ch1&day=monday');
    const week = page.locator('[data-week]');
    await expect(week.locator('[data-day="tuesday"] .blk').first()).toBeVisible();
    const blocks = () => week.locator('.blk').evaluateAll((els) => els.map((e) => e.getAttribute('style')).join('|'));
    const before = await blocks();
    const cdp = await page.context().newCDPSession(page);
    const centre = async (sel: string, f = 0.5) => {
      const b = (await page.locator(sel).first().boundingBox())!;
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height * f) };
    };
    for (const sel of ['[data-week] [data-day="tuesday"] .blk', '[data-week] [data-day="thursday"] .blk .edge.bottom', '[data-week] [data-day="monday"] .bar']) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const at = await centre(sel, sel.endsWith('.bar') ? 0.4 : 0.5);
      await cdp.send('Input.synthesizeScrollGesture', { ...at, yDistance: -250, gestureSourceType: 'touch', speed: 600 });
      await expect.poll(blocks, { message: `a scroll from ${sel}` }).toBe(before);
      await expect(page.locator('.sendbar')).toHaveCount(0);
    }
    // A long press that then travels is still not a drag.
    await page.evaluate(() => window.scrollTo(0, 0));
    const p = await centre('[data-week] [data-day="tuesday"] .blk');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await page.waitForTimeout(600);
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y + i * 15 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(blocks).toBe(before);
    // A tap selects the day in the editor beside the agenda.
    await page.evaluate(() => window.scrollTo(0, 0));
    const t = await centre('[data-week] [data-day="thursday"] .blk');
    await page.touchscreen.tap(t.x, t.y);
    await expect(page.locator('.side .editor h2')).toHaveText('Jeudi');
    // Editing without dragging: the editor's time field, then the week crosses 1024 px both ways.
    const end = page.getByLabel('Jeudi, plage 2, fin');
    await end.fill('23:00');
    await end.press('Tab');
    await expect(page.locator('.sendbar .count')).toHaveText('Brouillon · 1 jour modifié');
    // Crossing 1024 px moves the send bar between the editor and the foot: the old one fades out (150 ms) first.
    const count = page.locator('.sendbar .count');
    const counts = () => count.allTextContents();
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.locator('aside.side')).toHaveCount(0);
    await expect.poll(counts).toEqual(['Brouillon · 1 jour modifié']);
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(page.locator('aside.side')).toHaveCount(1);
    await expect.poll(counts).toEqual(['Brouillon · 1 jour modifié']);
    await expect(page.getByLabel('Jeudi, plage 2, fin')).toHaveValue('23:00');
    expect(puts).toEqual([]);
    await page.locator('.sendbar').getByRole('button', { name: 'Annuler' }).click();
  });
});

test('desktop: selecting a locked day explains what it means, that its times are kept, and the next step', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the week agenda beside the editor is the desktop’s');
  await page.goto('/schedule?room=p-ch1&day=monday');
  await page.locator('[data-week] [data-day="sunday"] .bar').click({ position: { x: 20, y: 100 } });
  const editor = page.locator('.side .editor');
  await expect(editor.getByRole('heading', { name: 'Dimanche' })).toBeVisible();
  await expect(editor).toContainText('Ce jour reste tel que le radiateur l’a.');
  await expect(editor).toContainText(/va jusqu’à minuit.*Ses horaires actuels sont renvoyés à l’identique.*faites finir cette plage avant minuit/);
  await page.locator('[data-week] [data-day="saturday"] .bar').click({ position: { x: 20, y: 100 } });
  await expect(editor).toContainText(/ne sait pas lire.*Ses horaires actuels sont renvoyés à l’identique.*3 plages au plus/);
});
