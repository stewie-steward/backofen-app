import { test, expect } from '@playwright/test';

// Zaehlt jeden Zugriff auf Audio: Konstruktoren, play() auf jedem Medienelement, audioSession, vibrate.
const SPY = () => {
  const a = { ctxCreated: 0, ctxClosed: 0, audioCreated: 0, mediaPlays: 0, loud: 0, buffers: 0, session: [], vibrations: [], elPaused: 0, elSrcCleared: 0 };
  window.__spy = a;
  window.addEventListener('pointerdown', () => { a.touched = true; }, true);
  window.Audio = class {
    constructor(src) { a.audioCreated++; this.src = src || ''; this.muted = false; this.volume = 1; this.currentTime = 0; }
    play() { a.mediaPlays++; if (this.src.length > 5000 && !this.muted) a.loud++; return Promise.resolve(); }
    pause() { a.elPaused++; } load() {}
    removeAttribute(n) { if (n === 'src') { this.src = ''; a.elSrcCleared++; } } };
  window.AudioContext = class { constructor() { a.ctxCreated++; this.currentTime = 0; this.destination = {}; this._s = 'suspended'; }
    get state() { return this._s; }
    resume() { this._s = 'running'; return Promise.resolve(); }
    close() { a.ctxClosed++; this._s = 'closed'; return Promise.resolve(); }
    createBuffer(c, n) { return { length: n }; }
    createBufferSource() { const o = { connect() {}, start() { if (o.buffer && o.buffer.length > 1) a.buffers++; } }; return o; } };
  const sess = { _t: 'auto' };
  Object.defineProperty(sess, 'type', { get() { return this._t; }, set(v) { a.session.push(v); this._t = v; } });
  Object.defineProperty(navigator, 'audioSession', { value: sess, configurable: true });
  navigator.vibrate = (p) => { a.vibrations.push(p); return true; };
};
const spy = (page) => page.evaluate(() => ({ ...window.__spy }));
const withState = (page, state) => page.addInitScript((st) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('backofen-app/v1', JSON.stringify(st)); }
}, state);
const slot = (page, n) => page.locator(`.slot[data-i="${n - 1}"]`);
const settings = (page) => page.getByRole('button', { name: /Einstellungen/ });
const runFirstSlotToDone = async (page) => {
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(slot(page, 1)).toHaveClass(/done/);
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(SPY);
  await page.clock.install({ time: new Date('2026-12-03T12:00:00') });
});

test.describe('Ton aus: kein Zugriff auf Audio', () => {
  test('von Anfang an aus: nichts wird angelegt, egal was man antippt (auch bei Alarm)', async ({ page }) => {
    await withState(page, { slotCount: 4, sound: false, vibrate: true, soundId: 'jinglebells', version: 2 });
    await page.goto('/');
    await page.clock.runFor(2000);
    await expect(page.locator('#sound-hint')).toBeHidden(); // kein "Tippen, um den Ton zu aktivieren"
    await page.mouse.click(5, 5);
    await page.locator('h1').click();
    await runFirstSlotToDone(page);
    await slot(page, 1).getByRole('button', { name: /Gesamtdauer 1 Minute länger/ }).click();
    await settings(page).click();
    await page.locator('#hue').fill('200');
    await page.locator('#vibrate').uncheck();
    await page.locator('#vibrate').check();
    await page.locator('#vibrate-test').click();
    await page.locator('#settings-close').click();
    await page.clock.runFor(30_000);
    const a = await spy(page);
    expect(a.ctxCreated, 'AudioContext').toBe(0);
    expect(a.audioCreated, 'Audio-Element').toBe(0);
    expect(a.mediaPlays, 'play()').toBe(0);
    expect(a.buffers, 'Web-Audio-Wiedergaben').toBe(0);
    expect(a.session, 'audioSession angefasst').toEqual([]);
    expect(a.vibrations.length, 'Vibration funktioniert weiter').toBeGreaterThan(0);
  });

  test('Ton im Betrieb ausschalten: alles wird freigegeben, danach kein neuer Zugriff', async ({ page }) => {
    await page.goto('/');
    await page.mouse.click(5, 5); // entsperrt
    let a = await spy(page);
    expect(a.ctxCreated).toBe(1);
    expect(a.audioCreated).toBe(1);
    expect(a.session).toContain('playback');
    await settings(page).click();
    await page.locator('#sound').uncheck();
    a = await spy(page);
    expect(a.ctxClosed, 'AudioContext geschlossen').toBe(1);
    expect(a.elPaused, 'Audio-Element angehalten').toBeGreaterThan(0);
    expect(a.elSrcCleared, 'Quelle des Elements entfernt').toBeGreaterThan(0);
    expect(a.session.at(-1), 'Audio-Sitzung zurueckgegeben').toBe('auto');
    await expect(page.locator('#sound-extra')).toBeHidden();
    const before = await spy(page);
    await page.locator('#settings-close').click();
    await page.mouse.click(5, 5);
    await page.locator('h1').click();
    await runFirstSlotToDone(page);
    await page.clock.runFor(60_000);
    const after = await spy(page);
    for (const k of ['ctxCreated', 'audioCreated', 'mediaPlays', 'buffers', 'loud']) expect(after[k], k).toBe(before[k]);
    expect(after.session).toEqual(before.session);
    expect(after.vibrations.length).toBeGreaterThan(0);
    await page.reload();
    await page.mouse.click(5, 5);
    expect((await spy(page)).ctxCreated, 'auch nach Reload nichts').toBe(0);
  });

  test('Ton wieder einschalten: entsperrt sofort und der Alarm klingt', async ({ page }) => {
    await withState(page, { slotCount: 4, sound: false, vibrate: false, soundId: 'jinglebells', version: 2 });
    await page.goto('/');
    await settings(page).click();
    await expect(page.locator('#sound-extra')).toBeHidden();
    await page.locator('#sound').check();
    await expect(page.locator('#sound-extra')).toBeVisible();
    expect((await spy(page)).ctxCreated, 'Einschalten entsperrt').toBe(1);
    await page.locator('#sound-test').click();
    expect((await spy(page)).loud).toBe(1);
    await page.locator('#settings-close').click();
    await runFirstSlotToDone(page);
    expect((await spy(page)).loud).toBeGreaterThanOrEqual(2);
  });
});

test.describe('Ton und Vibration sind getrennt', () => {
  const cases = [
    ['Ton an, Vibration aus', true, false, true, false],
    ['Ton aus, Vibration an', false, true, false, true],
    ['beides an', true, true, true, true],
    ['beides aus', false, false, false, false],
  ];
  for (const [name, sound, vibrate, wantAudio, wantVib] of cases) {
    test(name, async ({ page }) => {
      await withState(page, { slotCount: 4, sound, vibrate, soundId: 'jinglebells', version: 2 });
      await page.goto('/');
      await page.mouse.click(5, 5);
      await runFirstSlotToDone(page);
      const a = await spy(page);
      expect(a.loud > 0, 'Alarmton').toBe(wantAudio);
      expect(a.vibrations.length > 0, 'Vibration').toBe(wantVib);
    });
  }

  test('Schalter in den Einstellungen sind unabhaengig und bleiben nach Reload', async ({ page }) => {
    await page.goto('/');
    await settings(page).click();
    await expect(page.locator('#sound')).toBeChecked();
    await expect(page.locator('#vibrate')).toBeChecked();
    await page.locator('#vibrate').uncheck();
    await expect(page.locator('#sound')).toBeChecked();
    await page.locator('#sound').uncheck();
    await page.locator('#vibrate').check();
    await page.reload();
    await settings(page).click();
    await expect(page.locator('#sound')).not.toBeChecked();
    await expect(page.locator('#vibrate')).toBeChecked();
  });

  test('Altdaten mit gemeinsamem Schalter aus: Vibration ebenfalls aus', async ({ page }) => {
    await withState(page, { slotCount: 4, sound: false, soundId: 'jinglebells', version: 2 });
    await page.goto('/');
    await settings(page).click();
    await expect(page.locator('#vibrate')).not.toBeChecked();
  });

  test('Ohne Vibrations-Unterstuetzung (iOS): Schalter gesperrt mit Hinweis', async ({ page }) => {
    await page.addInitScript(() => { navigator.vibrate = undefined; });
    await page.goto('/');
    await settings(page).click();
    await expect(page.locator('#vibrate')).toBeDisabled();
    await expect(page.locator('#vibrate-note')).toBeVisible();
    await expect(page.locator('#vibrate-test')).toBeHidden();
  });
});

test.describe('Farbschema', () => {
  const cssVar = (page, v) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), v);

  test('Standard ist Orange, Regler aendert den Farbton, bleibt nach Reload, Standard stellt zurueck', async ({ page }) => {
    await page.goto('/');
    expect(await cssVar(page, '--accent')).toBe('#ff9f43');
    await settings(page).click();
    await expect(page.locator('#hue-reset')).toBeDisabled();
    await page.locator('#hue').fill('215');
    const blue = await cssVar(page, '--accent');
    expect(blue).not.toBe('#ff9f43');
    expect(await cssVar(page, '--bg')).not.toBe('#1c1410');
    await expect(page.locator('#hue-val')).toHaveText('215°');
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', await cssVar(page, '--bg'));
    // gespeicherter Wert gilt nach Reload, auch schon vor dem Start des Moduls (Inline-Skript im Head)
    await page.reload();
    expect(await cssVar(page, '--accent')).toBe(blue);
    expect(await page.evaluate(() => window.__backofen.state.hue)).toBe(215);
    await settings(page).click();
    await expect(page.locator('#hue')).toHaveValue('215');
    await page.locator('#hue-reset').click();
    expect(await cssVar(page, '--accent')).toBe('#ff9f43');
    expect(await cssVar(page, '--bg')).toBe('#1c1410');
    await expect(page.locator('#hue-val')).toHaveText('Orange (Standard)');
    await page.reload();
    expect(await cssVar(page, '--accent')).toBe('#ff9f43');
    expect(await page.evaluate(() => localStorage.getItem('backofen-app/v1/theme'))).toBeNull();
  });

  test('Farbvorschlaege setzen den Farbton', async ({ page }) => {
    await page.goto('/');
    await settings(page).click();
    await expect(page.locator('#swatches .swatch')).toHaveCount(7);
    await page.getByRole('button', { name: 'Farbe Grün' }).click();
    expect(await page.evaluate(() => window.__backofen.state.hue)).toBe(135);
    await expect(page.getByRole('button', { name: 'Farbe Grün' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Farbe Orange' }).click();
    expect(await page.evaluate(() => window.__backofen.state.hue)).toBeNull();
  });

  test('Signalfarbe Rot fuer fertige Faecher bleibt bei jedem Farbton, Schrift bleibt lesbar', async ({ page }) => {
    await withState(page, { slotCount: 4, sound: false, vibrate: false, hue: 0, version: 2 });
    await page.goto('/');
    await runFirstSlotToDone(page);
    const border = await slot(page, 1).evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(border).toBe('rgb(255, 77, 77)');
    await slot(page, 2).locator('.slot-main').click();
    await expect(page.locator('#pick-grid .no-cookie')).toBeVisible();
    const [bg, fg] = await page.locator('#pick-grid .no-cookie').evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color]; });
    expect(bg).not.toBe(fg);
  });
});
