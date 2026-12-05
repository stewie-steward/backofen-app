import { test, expect } from '@playwright/test';
import fs from 'node:fs';

// Logische Aufloesungen (CSS-Pixel) gaengiger iPads, Hoch- und Querformat.
const IPADS = [
  ['iPad mini 6 (8.3")', 744, 1133],
  ['iPad 9. Gen (10.2")', 810, 1080],
  ['iPad 10. Gen (10.9")', 820, 1180],
  ['iPad Air 11"', 834, 1194],
  ['iPad Pro 11"', 834, 1210],
  ['iPad Pro 12.9"', 1024, 1366],
  ['iPad Pro 13"', 1032, 1376],
];
const ORIENT = [['hoch', false], ['quer', true]];
// Weitere: Android-Tablet (optional unterstuetzt).
const EXTRA = [['Android Tablet 10"', 800, 1280]];
// iPhones (logische Aufloesung, Hochformat) und ein kleines Android-Handy.
const PHONES = [
  ['iPhone SE 3', 375, 667],
  ['iPhone 12 mini', 360, 780],
  ['iPhone 14', 390, 844],
  ['iPhone 16', 393, 852],
  ['iPhone 16 Pro', 402, 874],
  ['iPhone 14 Plus', 428, 926],
  ['iPhone 16 Pro Max', 440, 956],
  ['Android Handy', 360, 800],
];
const isPhone = (w, h) => Math.min(w, h) < 500;

const cases = [];
for (const [n, w, h] of [...IPADS, ...EXTRA, ...PHONES]) for (const [o, land] of ORIENT) cases.push([`${n} ${o}`, land ? h : w, land ? w : h]);

fs.mkdirSync('test-results/screens', { recursive: true });

for (const [name, w, h] of cases) {
  test(`Layout ${name} (${w}x${h})`, async ({ page }) => {
    const phone = isPhone(w, h);
    await page.setViewportSize({ width: w, height: h });
    await page.clock.install({ time: new Date('2026-12-03T12:00:00') });
    await page.goto('/');
    // zwei Faecher laufen lassen, eines fertig
    await page.locator('.slot[data-i="0"]').click();
    await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click();
    await page.locator('.slot[data-i="1"]').click();
    await page.locator('#pick-grid .btn', { hasText: 'Zimtsterne' }).click();
    await page.clock.runFor(11 * 60_000);

    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const r = (el) => el.getBoundingClientRect();
      return {
        overflowX: de.scrollWidth > innerWidth || document.body.scrollWidth > innerWidth,
        overflowY: de.scrollHeight > innerHeight || document.body.scrollHeight > innerHeight,
        slots: [...document.querySelectorAll('.slot')].map((s) => {
          const b = r(s);
          const t = s.querySelector('.time'); const nm = s.querySelector('.name');
          return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height,
            timeClipped: t.scrollWidth > t.clientWidth + 1, timeRight: r(t).right, slotRight: b.right,
            timeLeft: r(t).left, nameRight: r(nm).right, timeTop: r(t).top, nameBottom: r(nm).bottom,
            adj: [...s.querySelectorAll('.adj-btn')].filter((x) => x.offsetParent).map((x) => { const q = r(x); return { l: q.left, r: q.right, t: q.top, b: q.bottom, w: q.width, h: q.height }; }) };
        }),
        btn: r(document.getElementById('btn-settings')),
        bar: { sw: document.querySelector('.bar').scrollWidth, cw: document.querySelector('.bar').clientWidth },
        names: [...document.querySelectorAll('.slot')].slice(0, 2).map((el) => { const n = el.querySelector('.name'); return { w: r(n).width, clipped: n.scrollWidth > n.clientWidth + 1, txt: n.firstChild.textContent }; }),
      };
    });
    expect(m.overflowX, 'kein horizontales Scrollen').toBe(false);
    expect(m.overflowY, 'kein vertikales Scrollen').toBe(false);
    expect(m.slots).toHaveLength(4);
    for (const s of m.slots) {
      expect(s.top).toBeGreaterThanOrEqual(0);
      expect(s.bottom).toBeLessThanOrEqual(h);
      expect(s.left).toBeGreaterThanOrEqual(0);
      expect(s.right).toBeLessThanOrEqual(w);
      expect(s.h, 'Fach gross genug zum Tippen').toBeGreaterThanOrEqual(phone ? 40 : 44);
      expect(s.timeRight).toBeLessThanOrEqual(s.slotRight + 1);
      if (s.timeLeft < s.nameRight - 1) expect(s.timeTop, 'Zeit steht unter dem Namen (gestapeltes Layout)').toBeGreaterThanOrEqual(s.nameBottom - 1);
    }
    // laufende Faecher (0,1): + und - rechts neben der Zeit, im Bild, gross genug, ohne Ueberlappung
    for (const s of m.slots.slice(0, 2)) {
      expect(s.adj).toHaveLength(2);
      for (const a of s.adj) {
        expect(a.w).toBeGreaterThanOrEqual(44); expect(a.h).toBeGreaterThanOrEqual(36);
        expect(a.l, 'Knopf rechts von der Zeit').toBeGreaterThanOrEqual(s.timeRight - 1);
        expect(a.r).toBeLessThanOrEqual(s.slotRight + 1); expect(a.r).toBeLessThanOrEqual(w);
        expect(a.t).toBeGreaterThanOrEqual(s.top - 1); expect(a.b).toBeLessThanOrEqual(s.bottom + 1);
      }
      expect(s.adj[1].l).toBeGreaterThanOrEqual(s.adj[0].r - 1);
    }
    for (const s of m.slots.slice(2)) expect(s.adj).toHaveLength(0);
    expect(m.btn.height).toBeGreaterThanOrEqual(phone ? 38 : 44);
    expect(m.btn.width).toBeGreaterThanOrEqual(44);
    expect(m.btn.right).toBeLessThanOrEqual(w);
    expect(m.bar.sw, 'Kopfzeile ueberlaeuft nicht').toBeLessThanOrEqual(m.bar.cw);
    for (const n of m.names) { expect(n.clipped, `Sortenname ${n.txt} nicht abgeschnitten`).toBe(false); expect(n.w, 'Sortenname sichtbar').toBeGreaterThanOrEqual(60); }
    await page.screenshot({ path: `test-results/screens/${name.replace(/[^\w]+/g, '_')}.png` });

    // Einstellungen passen auf den Bildschirm (scrollbar innerhalb des Dialogs)
    await page.getByRole('button', { name: /Einstellungen/ }).click();
    const d = await page.locator('#dlg-settings').evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; });
    expect(d.l).toBeGreaterThanOrEqual(0); expect(d.r).toBeLessThanOrEqual(w);
    expect(d.t).toBeGreaterThanOrEqual(0); expect(d.b).toBeLessThanOrEqual(h);
    // "Fertig" ist ohne Scrollen erreichbar
    const f = await page.locator('#settings-close').boundingBox();
    expect(f.y + f.height).toBeLessThanOrEqual(h); expect(f.x + f.width).toBeLessThanOrEqual(w);
    // Sortenwahl: alle Eintraege erreichbar (scrollbar im Dialog), Dialog im Bild
    await page.locator('#settings-close').click();
    await page.locator('.slot[data-i="3"]').click();
    const pd = await page.locator('#dlg-pick').boundingBox();
    expect(pd.x).toBeGreaterThanOrEqual(0); expect(pd.x + pd.width).toBeLessThanOrEqual(w);
    expect(pd.y).toBeGreaterThanOrEqual(0); expect(pd.y + pd.height).toBeLessThanOrEqual(h);
    const ob = await page.locator('#pick-grid .no-cookie').boundingBox();
    expect(ob.width, 'Ohne Sorte ueber beide Spalten').toBeGreaterThan(pd.width * 0.6);
  });

  test(`12 Faecher lesbar ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => localStorage.setItem('backofen-app/v1', JSON.stringify({ slotCount: 12 })));
    await page.goto('/');
    const hs = await page.locator('.slot').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(hs).toHaveLength(12);
    // Bei Handys keine Mindesthoehe fuer 12 Faecher; sonst sollen Fach-Zeilen >= 34px bleiben
    if (Math.min(w, h) >= 700) for (const x of hs) expect(x).toBeGreaterThanOrEqual(34);
  });
}
