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
  assert.equal(L.normalize(null).slots.length, 6);
  assert.equal(L.normalize('muell').slotCount, 6);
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

test('soundId: Standard klassisch, unbekannte Werte werden repariert, gueltige bleiben', () => {
  assert.equal(L.defaultState().soundId, 'klassisch');
  assert.equal(L.normalize({ soundId: 'gibtsnicht' }).soundId, 'klassisch');
  assert.equal(L.normalize({}).soundId, 'klassisch');
  assert.equal(L.normalize({ soundId: 'kuckuck' }).soundId, 'kuckuck');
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
