import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T12:00:00') });
  await page.goto('/');
});

const slot = (page, n) => page.locator(`.slot[data-i="${n - 1}"]`);

test('startet mit 4 freien Faechern', async ({ page }) => {
  await expect(page.locator('.slot')).toHaveCount(4);
  await expect(page.locator('.slot.empty')).toHaveCount(4);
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
  await expect(page.locator('.slot')).toHaveCount(6);
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Weniger Fächer' }).click();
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
// Gezaehlt wird, was man hoeren koennte: `plays` = Alarm-Wiedergaben des Audio-Elements (nicht stumm), `loud` = jede Wiedergabe
// des Alarms (auch stumm geschaltete: iOS laesst die manchmal durch), `buffers` = Web-Audio-Wiedergaben laenger als 1 Sample.
// Wie im echten Browser lehnt play() ab, solange noch nie getippt wurde (Autoplay-Sperre).
const AUDIO_STUB = () => {
  window.__audio = { plays: 0, loud: 0, buffers: 0, resumes: 0, touched: false, ctxState: 'suspended' };
  window.addEventListener('pointerdown', () => { window.__audio.touched = true; }, true);
  window.Audio = class { constructor(src) { this.src = src || ''; this.muted = false; this.volume = 1; this.currentTime = 0; }
    play() {
      if (!window.__audio.touched) return Promise.reject(new Error('NotAllowedError'));
      if (this.src.length > 5000) { window.__audio.loud++; if (!this.muted) window.__audio.plays++; }
      return Promise.resolve();
    }
    pause() {} load() {} };
  window.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; }
    get state() { return window.__audio.ctxState; }
    resume() { window.__audio.resumes++; if (window.__audio.touched) window.__audio.ctxState = 'running'; return Promise.resolve(); }
    createBuffer(c, n) { return { length: n }; }
    createBufferSource() { const o = { connect() {}, start() { if (o.buffer && o.buffer.length > 1 && window.__audio.ctxState === 'running') window.__audio.buffers++; } }; return o; }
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
  await expect(page.locator('#sound-list input:checked')).toHaveValue('jinglebells'); // Standard
  await expect(page.locator('#sound-list input').first()).toHaveValue('jinglebells'); // und steht an erster Stelle
  expect(await plays(page)).toBe(0);
  await page.locator('#sound-list label', { hasText: 'Kuckuck' }).click();
  expect(await plays(page)).toBe(1); // Vorschau
  await expect(page.locator('#sound-list input:checked')).toHaveValue('kuckuck');
  await page.reload();
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await expect(page.locator('#sound-list input:checked')).toHaveValue('kuckuck');
});

// ---- Kein Ton ohne Anlass (Fehler: beim Laden / beim Entsperren erklang ein Ton)
const silent = async (page, msg) => {
  const a = await page.evaluate(() => window.__audio);
  expect(a.loud, `${msg}: Alarm-Wiedergaben`).toBe(0);
  expect(a.plays, `${msg}: hoerbare Wiedergaben`).toBe(0);
  expect(a.buffers, `${msg}: Web-Audio-Wiedergaben`).toBe(0);
};

test('Kein Ton beim Laden und beim ersten Antippen irgendwo', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await page.clock.runFor(2000);
  await silent(page, 'nach dem Laden');
  await page.locator('h1').click(); // neutrale Beruehrung entsperrt lautlos
  await page.clock.runFor(2000);
  await expect(page.locator('#sound-hint')).toBeHidden();
  await silent(page, 'nach Antippen der Ueberschrift');
  await page.reload();
  await page.mouse.click(5, 5);
  await page.clock.runFor(1000);
  await silent(page, 'nach Reload und Antippen');
});

test('Kein Ton nach Reload mit schon fertigem Fach (auch nicht beim ersten Antippen)', async ({ page }) => {
  await page.addInitScript(AUDIO_STUB);
  await page.goto('/');
  await slot(page, 1).locator('.slot-main').click();
  await page.locator('#pick-grid .btn', { hasText: 'Butterplätzchen' }).click();
  await page.clock.runFor(11 * 60_000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  await page.evaluate(() => { window.__audio.loud = 0; window.__audio.plays = 0; window.__audio.buffers = 0; });
  await page.reload();
  await expect(slot(page, 1)).toHaveClass(/done/);
  await page.evaluate(() => { window.__audio.touched = false; }); // wie frisch geladen: noch nie getippt
  await page.clock.runFor(1000);
  await page.locator('h1').click();
  await page.clock.runFor(1000);
  await silent(page, 'Reload mit fertigem Fach');
});

test('Alarm, der vor dem ersten Antippen faellig war, wird nicht beim Antippen nachgeholt', async ({ page }) => {
  const start = new Date('2026-12-03T12:00:00').getTime() - 9 * 60_000 - 50_000; // laeuft seit 9:50 von 10:00
  await page.addInitScript(AUDIO_STUB);
  await page.addInitScript((t) => { if (!localStorage.getItem('backofen-app/v1')) localStorage.setItem('backofen-app/v1',
    JSON.stringify({ version: 2, slotCount: 4, slots: [{ name: 'Butterplätzchen', total: 600, startedAt: t }, {}, {}, {}] })); }, start);
  await page.goto('/');
  await expect(slot(page, 1)).toHaveClass(/running/);
  await page.clock.runFor(15_000);
  await expect(slot(page, 1)).toHaveClass(/done/);
  await silent(page, 'Alarm ohne vorheriges Antippen (Ton noch gesperrt)');
  await page.locator('h1').click();
  await silent(page, 'direkt nach dem ersten Antippen');
  await page.clock.runFor(8500); // der Alarm wiederholt sich regulaer und klingt jetzt
  expect(await plays(page)).toBeGreaterThanOrEqual(1);
});

// ---- Export / Import der Keksliste
test.describe('Export / Import', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  const open = (page) => page.getByRole('button', { name: /Einstellungen/ }).click();
  const names = (page) => page.locator('#cookie-list li input[type=text]').evaluateAll((els) => els.map((e) => e.value));
  const GREETING = 'Hallo Stefan, hier meine Rezepte! [wichtig] ';
  const IMPORT = { app: 'backofen', version: 1, cookies: [{ name: 'Spritzgebäck', duration: 540 }, { name: 'Nussecken', duration: 1500 }] };

  test('Export kopiert die Keksliste als JSON in die Zwischenablage', async ({ page }) => {
    await open(page);
    await page.locator('#cookies-export').click();
    await expect(page.locator('#io-msg')).toContainText('6 Sorten in die Zwischenablage kopiert');
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const json = JSON.parse(clip);
    expect(json.cookies).toHaveLength(6);
    expect(json.cookies[0]).toEqual({ name: 'Vanillekipferl', duration: 720 });
    expect(await page.locator('#io-text').inputValue()).toBe(clip);
  });

  test('Import aus der Zwischenablage: Text drumherum wird ignoriert, Liste wird uebernommen und bleibt nach Reload', async ({ page }) => {
    await open(page);
    await page.evaluate((t) => navigator.clipboard.writeText(t), `${GREETING}${JSON.stringify(IMPORT)} Gruss, Opa }{`);
    page.once('dialog', (d) => d.accept());
    await page.locator('#cookies-import').click();
    await expect(page.locator('#io-msg')).toContainText('2 Sorten importiert');
    expect(await names(page)).toEqual(['Spritzgebäck', 'Nussecken']);
    await page.reload();
    await open(page);
    expect(await names(page)).toEqual(['Spritzgebäck', 'Nussecken']);
    await page.locator('#settings-close').click();
    await slot(page, 1).locator('.slot-main').click();
    await expect(page.locator('#pick-grid .btn', { hasText: 'Nussecken' })).toContainText('00:25:00');
  });

  test('Import aus dem Textfeld (Fallback ohne Zwischenablage)', async ({ page }) => {
    await open(page);
    await page.locator('#io-text').fill('```json\n' + JSON.stringify(IMPORT.cookies) + '\n```');
    page.once('dialog', (d) => d.accept());
    await page.locator('#cookies-import').click();
    expect(await names(page)).toEqual(['Spritzgebäck', 'Nussecken']);
  });

  test('Kein JSON: Meldung, nichts geaendert', async ({ page }) => {
    await open(page);
    await page.locator('#io-text').fill('Das ist nur Text ohne Kekse {oops');
    page.on('dialog', () => { throw new Error('keine Rueckfrage erwartet'); });
    await page.locator('#cookies-import').click();
    await expect(page.locator('#io-msg')).toContainText('Kein JSON');
    expect(await names(page)).toHaveLength(6);
  });

  test('Rueckfrage abgelehnt: nichts geaendert', async ({ page }) => {
    await open(page);
    await page.locator('#io-text').fill(JSON.stringify(IMPORT));
    page.once('dialog', (d) => d.dismiss());
    await page.locator('#cookies-import').click();
    await expect(page.locator('#io-msg')).toContainText('abgebrochen');
    expect(await names(page)).toHaveLength(6);
  });

  test('Export, Liste leeren, Import stellt sie wieder her', async ({ page }) => {
    await open(page);
    const before = await names(page);
    await page.locator('#cookies-export').click();
    await expect(page.locator('#io-msg')).toContainText('kopiert');
    for (let i = 0; i < 6; i++) await page.locator('#cookie-list li').first().getByRole('button', { name: /löschen/ }).click();
    expect(await names(page)).toHaveLength(0);
    await page.locator('#io-text').fill('');
    await page.locator('#cookies-import').click(); // Zwischenablage, leere Liste: keine Rueckfrage
    await expect(page.locator('#io-msg')).toContainText('6 Sorten importiert');
    expect(await names(page)).toEqual(before);
  });
});

test('Standard: Jingle Bells, 4 Faecher; Altdaten (6 Faecher, klassisch) werden einmalig auf die neuen Standardwerte gestellt', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('backofen-app/v1', JSON.stringify({ slotCount: 6, soundId: 'klassisch', sound: true })); } });
  await page.goto('/');
  await expect(page.locator('.slot')).toHaveCount(4);
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await expect(page.locator('#sound-list input:checked')).toHaveValue('jinglebells');
  // jetzt bewusst auf 6 Faecher und Klassisch stellen: bleibt nach dem Neuladen
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.getByRole('button', { name: 'Mehr Fächer' }).click();
  await page.locator('#sound-list label', { hasText: 'Klassisch' }).click();
  await page.reload();
  await expect(page.locator('.slot')).toHaveCount(6);
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await expect(page.locator('#sound-list input:checked')).toHaveValue('klassisch');
});
