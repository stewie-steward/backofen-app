import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/lib.js';
import * as S from '../src/sounds.js';

test('formatTime', () => {
  assert.equal(L.formatTime(0), '00:00:00');
  assert.equal(L.formatTime(75), '00:01:15');
  assert.equal(L.formatTime(300), '00:05:00');
  assert.equal(L.formatTime(3725), '01:02:05');
  assert.equal(L.formatTime(-5), '00:00:00');
  assert.equal(L.formatTime('x'), '00:00:00');
});

test('toSeconds', () => {
  assert.equal(L.toSeconds(5, 0), 300);
  assert.equal(L.toSeconds('12', '30'), 750);
  assert.equal(L.toSeconds(0, 0), 1);
});

test('displayText zeigt Start- und Gesamtdauer', () => {
  const now = 1_000_000;
  const s = L.startSlot(L.defaultState(), 0, { name: 'X', duration: 300 }, now - 75_000).slots[0];
  assert.equal(L.displayText(s, now), '00:01:15 (00:05:00)');
  const free = L.startSlot(L.defaultState(), 0, null, now - 5000).slots[0];
  assert.equal(L.displayText(free, now), '00:00:05');
});

test('slotStatus', () => {
  const now = 1_000_000;
  const st = L.defaultState();
  assert.equal(L.slotStatus(st.slots[0], now), 'empty');
  const run = L.startSlot(st, 0, { name: 'X', duration: 60 }, now - 59_000).slots[0];
  assert.equal(L.slotStatus(run, now), 'running');
  assert.equal(L.slotStatus(run, now + 1000), 'done');
  const free = L.startSlot(st, 0, null, now - 99999999).slots[0];
  assert.equal(L.slotStatus(free, now), 'running');
});

test('progress ist auf 0..1 begrenzt', () => {
  const s = { name: 'X', total: 100, startedAt: 0 };
  assert.equal(L.progress(s, 50_000), 0.5);
  assert.equal(L.progress(s, 500_000), 1);
  assert.equal(L.progress(L.emptySlot(), 5), 0);
});

test('start, restart, clear', () => {
  let st = L.defaultState();
  st = L.startSlot(st, 2, st.cookies[0], 1000);
  assert.equal(st.slots[2].name, st.cookies[0].name);
  assert.equal(st.slots[1].startedAt, null);
  st = L.restartSlot(st, 2, 9000);
  assert.equal(st.slots[2].startedAt, 9000);
  assert.equal(st.slots[2].total, st.cookies[0].duration);
  st = L.clearSlot(st, 2);
  assert.equal(st.slots[2].startedAt, null);
});

test('laufender Timer behaelt Sorte, auch wenn Sorte geloescht wird', () => {
  let st = L.defaultState();
  const c = st.cookies[0];
  st = L.startSlot(st, 0, c, 1);
  st = L.removeCookie(st, c.id);
  assert.equal(st.slots[0].name, c.name);
  assert.equal(st.slots[0].total, c.duration);
});

test('setSlotCount: Grenzen und Erhalt laufender Faecher', () => {
  let st = L.startSlot(L.defaultState(), 1, null, 123);
  st = L.setSlotCount(st, 8);
  assert.equal(st.slots.length, 8);
  assert.equal(st.slots[1].startedAt, 123);
  assert.equal(L.setSlotCount(st, 100).slotCount, L.MAX_SLOTS);
  assert.equal(L.setSlotCount(st, 0).slotCount, L.MIN_SLOTS);
  st = L.startSlot(st, 7, null, 5);
  assert.equal(L.runningInRange(st, 6), 1);
  assert.equal(L.setSlotCount(st, 4).slots.length, 4);
});

test('normalize repariert kaputte Daten', () => {
  assert.equal(L.normalize(null).slots.length, 4);
  assert.equal(L.normalize('muell').slotCount, 4);
  const n = L.normalize({ slotCount: 3, slots: [{ startedAt: 'x' }, { startedAt: 5, total: -1, name: 7 }], cookies: [{ name: '', duration: 5 }, { name: 'A', duration: 10 }], areaTop: 999 });
  assert.equal(n.slots[0].startedAt, null);
  assert.equal(n.slots[1].total, null);
  assert.equal(n.slots[1].name, null);
  assert.equal(n.cookies.length, 1);
  assert.equal(n.areaTop, 40);
});

test('normalize ist idempotent und JSON-sicher', () => {
  const st = L.startSlot(L.defaultState(), 0, L.DEFAULT_COOKIES[0], 42);
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(st))), L.normalize(st));
});

test('Keksliste: add, update, remove', () => {
  let st = L.defaultState();
  const n = st.cookies.length;
  st = L.addCookie(st, ' Spritzgebäck ', 600);
  assert.equal(st.cookies.length, n + 1);
  const added = st.cookies.at(-1);
  assert.equal(added.name, 'Spritzgebäck');
  st = L.updateCookie(st, added.id, { duration: 700 });
  assert.equal(st.cookies.at(-1).duration, 700);
  st = L.removeCookie(st, added.id);
  assert.equal(st.cookies.length, n);
});

test('adjustSlot: + addiert, - zieht ab, nie unter 0 s, leeres Fach unveraendert', () => {
  const now = 1_000_000;
  let st = L.startSlot(L.defaultState(), 0, { name: 'X', duration: 600 }, now - 75_000);
  st = L.adjustSlot(st, 0, 60, now);
  assert.equal(L.elapsedSeconds(st.slots[0], now), 135);
  st = L.adjustSlot(st, 0, -60, now);
  assert.equal(L.elapsedSeconds(st.slots[0], now), 75);
  st = L.adjustSlot(st, 0, -600, now);
  assert.equal(L.elapsedSeconds(st.slots[0], now), 0);
  assert.ok(st.slots[0].startedAt <= now);
  assert.equal(L.adjustSlot(st, 3, 60, now), st);
  assert.equal(st.slots[0].total, 600);
});

test('adjustSlot kann ein Fach auf fertig schieben und zurueck', () => {
  const now = 1_000_000;
  let st = L.startSlot(L.defaultState(), 0, { name: 'X', duration: 120 }, now - 90_000);
  assert.equal(L.slotStatus(st.slots[0], now), 'running');
  st = L.adjustSlot(st, 0, 60, now);
  assert.equal(L.slotStatus(st.slots[0], now), 'done');
  st = L.adjustSlot(st, 0, -60, now);
  assert.equal(L.slotStatus(st.slots[0], now), 'running');
});

test('adjustTimer: mit Sorte aendert es das Soll (min. 60 s), Ist bleibt', () => {
  const now = 1_000_000;
  let st = L.startSlot(L.defaultState(), 0, { name: 'X', duration: 600 }, now - 5000);
  st = L.adjustTimer(st, 0, 60, now);
  assert.equal(st.slots[0].total, 660);
  assert.equal(L.elapsedSeconds(st.slots[0], now), 5);
  st = L.adjustTimer(st, 0, -60, now); st = L.adjustTimer(st, 0, -60, now);
  assert.equal(st.slots[0].total, 540);
  st = L.adjustTimer(st, 0, -6000, now);
  assert.equal(st.slots[0].total, 60);
});

test('adjustTimer: ohne Sorte aendert es das Ist, leeres Fach bleibt', () => {
  const now = 1_000_000;
  let st = L.startSlot(L.defaultState(), 0, null, now - 5000);
  st = L.adjustTimer(st, 0, 60, now);
  assert.equal(L.elapsedSeconds(st.slots[0], now), 65);
  assert.equal(st.slots[0].total, null);
  assert.equal(L.adjustTimer(st, 3, 60, now), st);
});

test('adjustTimer: Soll verlaengern macht ein fertiges Fach wieder laufend', () => {
  const now = 1_000_000;
  let st = L.startSlot(L.defaultState(), 0, { name: 'X', duration: 120 }, now - 130_000);
  assert.equal(L.slotStatus(st.slots[0], now), 'done');
  st = L.adjustTimer(st, 0, 60, now);
  assert.equal(L.slotStatus(st.slots[0], now), 'running');
});

test('soundId: Standard Jingle Bells (erster Ton der Liste), unbekannte Werte werden repariert, gueltige bleiben', () => {
  assert.equal(S.DEFAULT_SOUND, S.SOUNDS[0].id);
  assert.equal(L.defaultState().soundId, 'jinglebells');
  assert.equal(L.normalize({ soundId: 'gibtsnicht' }).soundId, 'jinglebells');
  assert.equal(L.normalize({}).soundId, 'jinglebells');
  assert.equal(L.normalize({ version: 2, soundId: 'kuckuck' }).soundId, 'kuckuck');
  assert.equal(L.normalize({ version: 2, soundId: 'klassisch' }).soundId, 'klassisch'); // bewusst gewaehlt (neue Version) bleibt
});

test('Standard: 4 Faecher', () => {
  const d = L.defaultState();
  assert.equal(d.slotCount, 4); assert.equal(d.slots.length, 4);
});

test('Migration alter Daten (ohne version): alte Standardwerte werden zu den neuen, eigene bleiben', () => {
  // alter Standard: 6 Faecher, klassisch, Faecher 5/6 leer -> neu: 4 Faecher, Jingle Bells; laufende Faecher 1-4 bleiben
  const run = { name: 'X', total: 600, startedAt: 5 };
  const old = { slotCount: 6, soundId: 'klassisch', slots: [run, {}, {}, {}, {}, {}] };
  const n = L.normalize(old);
  assert.equal(n.slotCount, 4); assert.equal(n.soundId, 'jinglebells'); assert.equal(n.slots[0].startedAt, 5); assert.equal(n.version, 2);
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(n))), n); // einmalig: danach stabil
  // Fach 5 laeuft: 6 Faecher bleiben (Ton wird trotzdem migriert)
  const busy = L.normalize({ slotCount: 6, soundId: 'klassisch', slots: [{}, {}, {}, {}, run, {}] });
  assert.equal(busy.slotCount, 6); assert.equal(busy.soundId, 'jinglebells');
  // andere eigene Werte bleiben
  const own = L.normalize({ slotCount: 8, soundId: 'kuckuck', slots: [] });
  assert.equal(own.slotCount, 8); assert.equal(own.soundId, 'kuckuck');
  // Nach der Migration bleibt eine bewusst gewaehlte Anzahl 6 / klassisch bestehen
  const chosen = L.normalize({ version: 2, slotCount: 6, soundId: 'klassisch', slots: [] });
  assert.equal(chosen.slotCount, 6); assert.equal(chosen.soundId, 'klassisch');
  // ein neuer Nutzer ohne Daten
  assert.equal(L.normalize(null).slotCount, 4);
});

test('Stilles WAV fuer das Entsperren ist wirklich still', () => {
  const uri = S.silentWavUri();
  assert.match(uri, /^data:audio\/wav;base64,/);
  const bytes = Buffer.from(uri.split(',')[1], 'base64');
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.ok(bytes.subarray(44).every((b) => b === 0));
});

const sample = { app: 'backofen', version: 1, cookies: [{ name: 'Lebkuchen', duration: 900 }, { name: 'Zimtsterne', duration: 1200 }] };

test('Export liefert JSON mit Name und Dauer, Import liest es wieder', () => {
  const st = L.defaultState();
  const json = L.exportCookies(st);
  const back = JSON.parse(json);
  assert.equal(back.cookies.length, st.cookies.length);
  assert.deepEqual(Object.keys(back.cookies[0]).sort(), ['duration', 'name']);
  const imp = L.parseCookieImport(json);
  assert.deepEqual(imp.map((c) => [c.name, c.duration]), st.cookies.map((c) => [c.name, c.duration]));
  assert.equal(new Set(imp.map((c) => c.id)).size, imp.length);
});

test('Import ignoriert alles ausser dem JSON', () => {
  const j = JSON.stringify(sample);
  const names = (t) => L.parseCookieImport(t).map((c) => c.name);
  assert.deepEqual(names(`Hallo Welt, hier die Liste: ${j} Viele Gruesse {nicht json} ]`), ['Lebkuchen', 'Zimtsterne']);
  assert.deepEqual(names('```json\n' + j + '\n```'), ['Lebkuchen', 'Zimtsterne']);
  assert.deepEqual(names(`[Betreff] <b>${j}</b> }`), ['Lebkuchen', 'Zimtsterne']); // Klammern davor/danach
  assert.deepEqual(names(JSON.stringify(sample.cookies)), ['Lebkuchen', 'Zimtsterne']); // reine Liste
  assert.deepEqual(names('{"cookies":[{"name":"A } ] \\" B","duration":60}]}'), ['A } ] " B']); // Klammern in Strings
  assert.deepEqual(names(`{"x":1} ${j}`), ['Lebkuchen', 'Zimtsterne']); // erstes JSON ohne Kekse wird uebersprungen
});

test('Import: ungueltige Eingaben ergeben null', () => {
  for (const t of ['', '   ', 'kein json', '{kaputt', '{"cookies":[]}', '{"cookies":[{"name":"","duration":5}]}', '[1,2,3]', '{"cookies":"x"}', null, undefined, 42]) {
    assert.equal(L.parseCookieImport(t), null, String(t));
  }
});

test('Import bereinigt Eintraege: Name gekuerzt, Dauer begrenzt, kaputte weg, ids eindeutig', () => {
  const imp = L.parseCookieImport(JSON.stringify({ cookies: [
    { name: ' ' + 'x'.repeat(60) + ' ', duration: 5 * 60 }, { name: 'Zu lang', duration: 999999 }, { name: 'Null', duration: 0 }, { name: 7, duration: 5 },
    { name: 'Text', duration: 'abc' }, null, { name: 'Mit id', duration: 61.9, id: 'dup' }, { name: 'Gleiche id', duration: 10, id: 'dup' }] }));
  assert.deepEqual(imp.map((c) => c.name), ['x'.repeat(40), 'Zu lang', 'Mit id', 'Gleiche id']);
  assert.equal(imp[1].duration, 999 * 60 + 59);
  assert.equal(imp[2].duration, 61);
  assert.equal(new Set(imp.map((c) => c.id)).size, 4);
});

test('Import mit 100 Sorten und Ersetzen der Liste', () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ name: `Sorte ${i + 1}`, duration: 60 + i }));
  const imp = L.parseCookieImport(`vorab ${JSON.stringify({ cookies: many })} danach`);
  assert.equal(imp.length, 100);
  const st = L.replaceCookies(L.defaultState(), imp);
  assert.equal(st.cookies.length, 100);
  assert.equal(L.normalize(JSON.parse(JSON.stringify(st))).cookies.length, 100);
});

test('Alarmtoene: 5 Stueck, jeder hoerbar, 1-8 s lang, nicht uebersteuert, gueltiges WAV', () => {
  assert.equal(S.SOUNDS.length, 5);
  assert.equal(new Set(S.soundIds()).size, 5);
  assert.ok(S.soundIds().includes('klassisch'));
  assert.ok(S.SOUNDS.filter((x) => x.theme).length >= 2);
  const sums = new Set();
  for (const id of S.soundIds()) {
    const x = S.synthesize(id, 22050);
    const secs = x.length / 22050;
    assert.ok(secs >= 1 && secs <= 8, `${id}: ${secs}s`);
    let peak = 0; let sum = 0;
    for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += Math.abs(v); }
    assert.ok(peak > 0.5 && peak <= 0.9, `${id}: Spitze ${peak}`);
    assert.ok(sum / x.length > 0.02, `${id}: zu leise im Mittel`);
    sums.add(sum.toFixed(1));
    const wav = S.toWav(x, 22050);
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
    assert.equal(wav.length, 44 + x.length * 2);
  }
  assert.equal(sums.size, 5); // alle klingen verschieden
});

/* ---------- Vibration getrennt vom Ton, Farbton ---------- */
test('vibrate folgt bei Altdaten dem Ton, sonst eigener Wert', () => {
  assert.equal(L.defaultState().vibrate, true);
  assert.equal(L.normalize({ slotCount: 4, sound: false }).vibrate, false); // alter gemeinsamer Schalter aus
  assert.equal(L.normalize({ slotCount: 4, sound: true }).vibrate, true);
  assert.equal(L.normalize({ sound: false, vibrate: true }).vibrate, true);  // getrennt
  assert.equal(L.normalize({ sound: true, vibrate: false }).sound, true);
  assert.equal(L.normalize({ sound: true, vibrate: false }).vibrate, false);
  assert.equal(L.normalize(null).vibrate, true);
});

test('normalizeHue: Standard ist null, sonst 0..359', () => {
  assert.equal(L.defaultState().hue, null);
  assert.equal(L.normalizeHue(null), null);
  assert.equal(L.normalizeHue(undefined), null);
  assert.equal(L.normalizeHue('abc'), null);
  assert.equal(L.normalizeHue(''), null);
  assert.equal(L.normalizeHue(0), 0);
  assert.equal(L.normalizeHue(215.4), 215);
  assert.equal(L.normalizeHue(360), 0);
  assert.equal(L.normalizeHue(-30), 330);
  assert.equal(L.normalize({ hue: 200 }).hue, 200);
  assert.equal(L.normalize({ hue: 'x' }).hue, null);
});

test('themeColors: Standard liefert nichts (CSS-Werte gelten), sonst alle Variablen', () => {
  assert.equal(L.themeColors(null), null);
  const c = L.themeColors(215);
  for (const k of ['--bg', '--panel', '--line', '--ink', '--muted', '--accent', '--on-accent', '--on-accent-sub', '--slot-bg']) assert.ok(c[k], k);
  assert.match(c['--accent'], /^#[0-9a-f]{6}$/);
  assert.notEqual(c['--accent'], L.themeColors(30)['--accent']);
});

test('hslToRgb stimmt mit dem Standard-Orange ueberein', () => {
  const [r, g, b] = L.hslToRgb(30, 100, 63);
  assert.ok(Math.abs(r - 255) <= 2 && Math.abs(g - 159) <= 4 && Math.abs(b - 67) <= 6, `${r},${g},${b}`);
});

test('Farbschema: bei jedem der 360 Farbtoene bleibt alles lesbar (Kontrast)', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let h = 0; h < 360; h++) {
    const c = L.themeColors(h);
    const at = (a, b) => L.contrast(rgb(c[a]), rgb(c[b]));
    assert.ok(at('--accent', '--on-accent') >= 7, `h=${h}: Schrift auf Akzent ${at('--accent', '--on-accent').toFixed(2)}`);
    assert.ok(at('--ink', '--bg') >= 12, `h=${h}: Text auf Hintergrund`);
    assert.ok(at('--ink', '--panel') >= 10, `h=${h}: Text auf Panel`);
    assert.ok(at('--muted', '--panel') >= 4.5, `h=${h}: gedaempfter Text auf Panel ${at('--muted', '--panel').toFixed(2)}`);
    assert.ok(at('--muted', '--bg') >= 4.5, `h=${h}: gedaempfter Text auf Hintergrund`);
    assert.ok(at('--accent', '--panel') >= 4.5, `h=${h}: Akzent (Ueberschriften) auf Panel`);
    assert.ok(at('--on-accent-sub', '--accent') >= 3, `h=${h}: Zusatztext auf Akzent ${at('--on-accent-sub', '--accent').toFixed(2)}`);
  }
});
