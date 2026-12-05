import { test, expect } from '@playwright/test';

// 100 Kekssorten: Sortenwahl und Einstellungen muessen im Bild bleiben, scrollen und bedienbar bleiben.
const COUNT = 100;
const cookies = Array.from({ length: COUNT }, (_, i) => {
  const n = i + 1;
  // einige sehr lange Namen (40 Zeichen, auch ohne Leerzeichen) pruefen Ueberlauf nach rechts
  const name = n % 10 === 0 ? `Sorte ${n} ` + 'Langername'.repeat(4).slice(0, 40 - `Sorte ${n} `.length)
    : n % 7 === 0 ? 'ÄÖÜ-Superlangesgebaeckohneleerzeichen'.slice(0, 35) + String(n).padStart(3, '0')
    : `Sorte ${n}`;
  return { id: `s${n}`, name: name.slice(0, 40), duration: 60 * (1 + (n % 25)) + (n % 60) };
});
const LAST = cookies[COUNT - 1];

const SIZES = [
  ['iPad mini hoch', 744, 1133], ['iPad Pro 13" quer', 1376, 1032], ['iPad 10.2" quer', 1080, 810],
  ['iPhone SE 3 hoch', 375, 667], ['iPhone 16 Pro Max hoch', 440, 956],
  ['iPhone 12 mini quer', 812, 375], ['iPhone 16 quer', 852, 393], ['Android-Handy quer', 800, 360],
];

const seed = (page) => page.addInitScript((list) => {
  if (!localStorage.getItem('backofen-app/v1')) localStorage.setItem('backofen-app/v1', JSON.stringify({ version: 2, slotCount: 4, cookies: list }));
}, cookies);

const geo = (loc) => loc.evaluate((e) => {
  const b = e.getBoundingClientRect();
  return { l: b.left, r: b.right, t: b.top, b: b.bottom, sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth, st: e.scrollTop };
});

for (const [name, w, h] of SIZES) {
  test(`100 Sorten: Sortenwahl ${name} (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await seed(page);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__backofen.state.cookies.length)).toBe(COUNT);
    await page.locator('.slot[data-i="2"]').click();
    const dlg = page.locator('#dlg-pick');
    await expect(dlg).toBeVisible();
    await expect(page.locator('#pick-grid .btn')).toHaveCount(COUNT + 1);
    await expect(page.locator('#pick-grid .btn').first()).toContainText('Ohne Sorte');

    let g = await geo(dlg);
    expect(g.l).toBeGreaterThanOrEqual(0); expect(g.r).toBeLessThanOrEqual(w);
    expect(g.t).toBeGreaterThanOrEqual(0); expect(g.b).toBeLessThanOrEqual(h);
    expect(g.sh, 'Dialog hat mehr Inhalt als Platz (scrollbar)').toBeGreaterThan(g.ch + 50);
    expect(g.sw, 'kein seitliches Scrollen im Dialog').toBeLessThanOrEqual(g.cw);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), 'Seite scrollt nicht').toBe(true);
    // Abbrechen bleibt ohne Scrollen sichtbar (angeheftet)
    const cancel = await page.getByRole('button', { name: 'Abbrechen' }).boundingBox();
    expect(cancel.y + cancel.height).toBeLessThanOrEqual(h); expect(cancel.y).toBeGreaterThanOrEqual(g.t);
    // Kein Eintrag laeuft ueber den Rand
    const over = await page.locator('#pick-grid .btn').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(over, 'Namen laufen nicht aus ihrer Taste').toEqual([]);

    // Mausrad scrollt den Dialog
    await page.mouse.move(w / 2, g.t + g.ch / 2);
    await page.mouse.wheel(0, 600);
    await expect.poll(async () => (await geo(dlg)).st).toBeGreaterThan(100);
    // Die 100. Sorte ist erreichbar und startet das Fach mit ihrem Namen
    await page.locator('#pick-grid .btn').last().click();
    await expect(dlg).not.toBeVisible();
    await expect(page.locator('.slot[data-i="2"] .name')).toContainText(LAST.name.slice(0, 12));
    expect(await page.evaluate(() => window.__backofen.state.slots[2])).toMatchObject({ name: LAST.name, total: LAST.duration });
    await page.screenshot({ path: `test-results/screens/many_${name.replace(/[^\w]+/g, '_')}.png` });
  });

  test(`100 Sorten: Einstellungen ${name} (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await seed(page);
    await page.goto('/');
    await page.getByRole('button', { name: /Einstellungen/ }).click();
    const dlg = page.locator('#dlg-settings');
    await expect(page.locator('#cookie-list li')).toHaveCount(COUNT);
    let g = await geo(dlg);
    expect(g.l).toBeGreaterThanOrEqual(0); expect(g.r).toBeLessThanOrEqual(w);
    expect(g.t).toBeGreaterThanOrEqual(0); expect(g.b).toBeLessThanOrEqual(h);
    expect(g.sh).toBeGreaterThan(g.ch + 200);
    expect(g.sw, 'kein seitliches Scrollen').toBeLessThanOrEqual(g.cw);
    const done = await page.locator('#settings-close').boundingBox();
    expect(done.y + done.height, 'Fertig ohne Scrollen sichtbar').toBeLessThanOrEqual(h);
    const over = await page.locator('#cookie-list li').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(over, 'Zeilen laufen nicht ueber').toBe(0);

    await page.mouse.move(w / 2, g.t + g.ch / 2);
    await page.mouse.wheel(0, 1500);
    await expect.poll(async () => (await geo(dlg)).st).toBeGreaterThan(300);

    // die 100. Sorte bearbeiten
    const row = page.locator('#cookie-list li').last();
    await row.scrollIntoViewIfNeeded();
    await row.locator('input[type=text]').fill('Letzte Sorte');
    await row.locator('input[type=text]').blur();
    expect(await page.evaluate(() => window.__backofen.state.cookies[99].name)).toBe('Letzte Sorte');
    // ... und loeschen; Fertig bleibt dabei sichtbar und klickbar
    await row.getByRole('button', { name: /löschen/ }).click();
    await expect(page.locator('#cookie-list li')).toHaveCount(COUNT - 1);
    expect(await page.evaluate(() => window.__backofen.state.cookies.length)).toBe(COUNT - 1);
    await page.locator('#settings-close').click();
    await expect(dlg).not.toBeVisible();
  });
}

test.describe('100 Sorten ueber den Import', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 820, height: 1180 } });
  test('Export von 100 Sorten und Import wieder zurueck', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Einstellungen/ }).click();
    await page.locator('#io-text').fill(JSON.stringify({ cookies: cookies.map(({ name, duration }) => ({ name, duration })) }));
    page.once('dialog', (d) => d.accept());
    await page.locator('#cookies-import').click();
    await expect(page.locator('#io-msg')).toContainText('100 Sorten importiert');
    await expect(page.locator('#cookie-list li')).toHaveCount(COUNT);
    await page.locator('#cookies-export').click();
    const out = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    expect(out.cookies).toHaveLength(COUNT);
    expect(out.cookies[99]).toEqual({ name: LAST.name, duration: LAST.duration });
    await page.locator('#settings-close').click();
    await page.locator('.slot[data-i="0"]').click();
    await expect(page.locator('#pick-grid .btn')).toHaveCount(COUNT + 1);
  });
});
