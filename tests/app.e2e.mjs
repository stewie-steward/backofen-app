import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T12:00:00') });
  await page.goto('/');
});

const slot = (page, n) => page.locator(`.slot[data-i="${n - 1}"]`);

test('startet mit 6 freien Faechern', async ({ page }) => {
  await expect(page.locator('.slot')).toHaveCount(6);
  await expect(page.locator('.slot.empty')).toHaveCount(6);
});

test('Klick startet Timer, Anzeige 00:01:15 (00:05:00)', async ({ page }) => {
  // Sorte mit 5 Minuten anlegen
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#new-name').fill('Testkeks');
  await page.locator('#new-min').fill('5');
  await page.locator('#new-sec').fill('0');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.locator('#settings-close').click();

  await slot(page, 2).click();
  await page.locator('#pick-grid .btn', { hasText: 'Testkeks' }).click();
  await page.clock.runFor(75_000);
  await expect(slot(page, 2).locator('.time')).toHaveText('00:01:15(00:05:00)');
  await expect(slot(page, 2)).toHaveClass(/running/);
  await expect(slot(page, 1)).toHaveClass(/empty/);
});

test('Timer wird fertig, rausnehmen leert das Fach', async ({ page }) => {
  await slot(page, 1).click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  await slot(page, 1).click();
  await page.getByRole('button', { name: 'Blech rausgenommen' }).click();
  await expect(slot(page, 1)).toHaveClass(/empty/);
});

test('Ohne Sorte: nur Stoppuhr', async ({ page }) => {
  await slot(page, 3).click();
  await page.locator('#pick-grid .btn', { hasText: 'Ohne Sorte' }).click();
  await page.clock.runFor(5000);
  await expect(slot(page, 3).locator('.time')).toHaveText('00:00:05');
});

test('Zustand bleibt nach Reload erhalten (Browserstore)', async ({ page }) => {
  await slot(page, 4).click();
  await page.locator('#pick-grid .btn', { hasText: 'Lebkuchen' }).click();
  await page.clock.runFor(30_000);
  await page.reload();
  await expect(slot(page, 4)).toHaveClass(/running/);
  await expect(slot(page, 4).locator('.time')).toContainText('(00:15:00)');
  await expect(slot(page, 4).locator('.name')).toContainText('Lebkuchen');
});

test('Fachanzahl einstellbar', async ({ page }) => {
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.locator('#settings-close').click();
  await expect(page.locator('.slot')).toHaveCount(8);
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Weniger Fächer' }).click();
  await page.locator('#settings-close').click();
  await expect(page.locator('.slot')).toHaveCount(3);
});

test('Keksliste: bearbeiten und loeschen', async ({ page }) => {
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  const first = page.locator('#cookie-list li').first();
  await first.locator('input[type=text]').fill('Spritzgebäck');
  await first.locator('input[type=text]').blur();
  await page.getByRole('button', { name: 'Zimtsterne löschen' }).click();
  await page.locator('#settings-close').click();
  await slot(page, 1).click();
  await expect(page.locator('#pick-grid .btn', { hasText: 'Spritzgebäck' })).toBeVisible();
  await expect(page.locator('#pick-grid .btn', { hasText: 'Zimtsterne' })).toHaveCount(0);
});

test('eigenes Backrohr-Bild hochladen und zuruecksetzen', async ({ page }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4EIwESMolGFlVAAAQMAAdQUMkEAAAAASUVORK5CYII=', 'base64');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#image-file').setInputFiles({ name: 'ofen.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('backofen-app/v1/image'))).toMatch(/^data:image\/jpeg/);
  await expect.poll(() => page.locator('#oven').evaluate((e) => e.style.backgroundImage)).toContain('data:image/jpeg');
  await page.reload();
  expect(await page.locator('#oven').evaluate((e) => e.style.backgroundImage)).toContain('data:image/jpeg');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#image-reset').click();
  expect(await page.evaluate(() => localStorage.getItem('backofen-app/v1/image'))).toBeNull();
});

test('Manifest und Icons sind erreichbar', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const i of m.icons) expect((await request.get('/' + i.src)).ok()).toBeTruthy();
  expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBeTruthy();
});

// ---- Ton: Browser-Audio ist im Test nicht hoerbar, deshalb werden Audio-APIs ersetzt und Aufrufe gezaehlt.
const AUDIO_STUB = () => {
  window.__audio = { plays: 0, resumes: 0, ctxState: 'suspended' };
  window.Audio = class { constructor() { this.muted = false; this.volume = 1; this.currentTime = 0; }
    play() { if (!this.muted) window.__audio.plays++; return Promise.resolve(); } pause() {} };
  window.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; }
    get state() { return window.__audio.ctxState; }
    resume() { window.__audio.resumes++; window.__audio.ctxState = 'running'; return Promise.resolve(); }
    createBuffer() { return {}; }
    createBufferSource() { return { connect() {}, start() {} }; }
    createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; } };
};
const plays = (page) => page.evaluate(() => window.__audio.plays);

test('Ton: Alarm beim Erreichen der Dauer, wiederholt sich, Antippen quittiert', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(9 * 60_000);
  expect(await plays(page)).toBe(0);
  await page.clock.runFor(61_000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  expect(await plays(page)).toBe(1);
  await page.clock.runFor(8_500);
  expect(await plays(page)).toBe(2);
  await slot(page, 1).locator('.slot-main').click(); // quittieren
  await page.getByRole('button', { name: 'Schließen' }).click();
  await page.clock.runFor(30_000);
  expect(await plays(page)).toBe(2);
});

test('Ton: nach Reload ohne Fach-Tipp klingt der Alarm, sobald irgendwo getippt wurde', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click();
  await page.reload();
  await expect(page.locator('#sound-hint')).toBeVisible(); // Ton noch gesperrt
  await page.mouse.click(5, 5); // irgendeine Beruehrung entsperrt
  await expect(page.locator('#sound-hint')).toBeHidden();
  expect(await page.evaluate(() => window.__audio.resumes)).toBeGreaterThan(0);
  await page.clock.runFor(10 * 60_000 + 2000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  expect(await plays(page)).toBeGreaterThanOrEqual(1);
});

test('Ton testen in den Einstellungen spielt den Alarm', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#sound-test').click();
  expect(await plays(page)).toBe(1);
});

test('Ton aus: kein Alarm', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.locator('#sound').uncheck();
  await page.locator('#settings-close').click();
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click();
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  expect(await plays(page)).toBe(0);
});

test('Ohne Sorte steht zuerst und ueber die ganze Breite', async ({ page }) => {
  await slot(page, 1).locator('.slot-main').click();
  const first = page.locator('#pick-grid .btn').first();
  await expect(first).toContainText('Ohne Sorte');
  const [g, f, second] = await Promise.all([
    page.locator('#pick-grid').boundingBox(), first.boundingBox(), page.locator('#pick-grid .btn').nth(1).boundingBox(),
  ]);
  expect(f.width).toBeGreaterThan(g.width - 2);
  expect(second.y).toBeGreaterThanOrEqual(f.y + f.height);
});

test('+ und - aendern bei einer Sorte das Soll (Gesamtdauer), das Ist bleibt', async ({ page }) => {
  await expect(slot(page, 1).locator('.adj')).toBeHidden();
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(5000);
  await expect(slot(page, 1).locator('.adj')).toBeVisible();
  await slot(page, 1).getByRole('button', { name: 'Gesamtdauer 1 Minute länger' }).click();
  await expect(slot(page, 1).locator('.time .tot')).toHaveText('(00:11:00)');
  for (let i = 0; i < 3; i++) await slot(page, 1).getByRole('button', { name: 'Gesamtdauer 1 Minute kürzer' }).click();
  await expect(slot(page, 1).locator('.time .tot')).toHaveText('(00:08:00)');
  for (let i = 0; i < 10; i++) await slot(page, 1).getByRole('button', { name: 'Gesamtdauer 1 Minute kürzer' }).click();
  await expect(slot(page, 1).locator('.time .tot')).toHaveText('(00:01:00)'); // Soll nie unter 1 Minute
  await expect(slot(page, 1).locator('.time')).toContainText(/^00:00:\d\d/); // Ist ist unveraendert unter 1 Minute (Uhr laeuft im Test mit)
  await expect(page.locator('#dlg-slot')).not.toHaveAttribute('open', '');
});

test('Ohne Sorte: + und - aendern das Ist (es gibt kein Soll), nie unter 0', async ({ page }) => {
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Ohne Sorte' }).click();
  await page.clock.runFor(5000);
  await slot(page, 1).getByRole('button', { name: '1 Minute mehr' }).click();
  await expect(slot(page, 1).locator('.time')).toHaveText(/^00:01:\d\d$/);
  await slot(page, 1).getByRole('button', { name: '1 Minute weniger' }).click();
  await slot(page, 1).getByRole('button', { name: '1 Minute weniger' }).click();
  await expect(slot(page, 1).locator('.time')).toHaveText(/^00:00:0\d$/);
});

test('+ auf ein fertiges Fach verlaengert das Soll: nicht mehr fertig, am Ende neuer Alarm', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click(); // 10 min
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  expect(await plays(page)).toBe(1);
  await slot(page, 1).getByRole('button', { name: 'Gesamtdauer 1 Minute länger' }).click();
  await expect(slot(page, 1)).toHaveClass(/running/);
  await slot(page, 1).getByRole('button', { name: 'Gesamtdauer 1 Minute länger' }).click();
  expect(await plays(page)).toBe(1);
  await page.clock.runFor(2 * 60_000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  expect(await plays(page)).toBe(2);
});

test('Alarmton waehlbar: 5 Toene, Auswahl spielt Vorschau und bleibt nach Reload', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await expect(page.locator('#sound-list input[type=radio]')).toHaveCount(5);
  await expect(page.locator('#sound-list input:checked')).toHaveValue('klassisch');
  await page.locator('#sound-list label', { hasText: 'Jingle Bells' }).click();
  expect(await plays(page)).toBe(1); // Vorschau
  await expect(page.locator('#sound-list input:checked')).toHaveValue('jinglebells');
  await page.reload();
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await expect(page.locator('#sound-list input:checked')).toHaveValue('jinglebells');
});
