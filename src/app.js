import * as L from './lib.js';
import { createSound } from './sound.js';
import { SOUNDS } from './sounds.js';

const $ = (id) => document.getElementById(id);
let state = L.defaultState();
let imageData = null;
const alerts = new Map(); // Fachindex -> { count, nextAt } fuer fertige Faecher (Alarm wiederholt sich, bis quittiert)
const ALERT_REPEATS = 6;      // so oft piept ein fertiges Fach insgesamt
const ALERT_EVERY_MS = 8000;
let wakeLock = null;
const sound = createSound();

/* ---------- Speicher (Browserstore) ---------- */
function load() {
  try { state = L.normalize(JSON.parse(localStorage.getItem(L.STORAGE_KEY))); } catch { state = L.defaultState(); }
  try { imageData = localStorage.getItem(L.IMAGE_KEY); } catch { imageData = null; }
  state.hasImage = !!imageData;
}
function save() {
  try { localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state)); } catch { /* voll/gesperrt */ }
}
function saveImage(data) {
  try {
    if (data) localStorage.setItem(L.IMAGE_KEY, data); else localStorage.removeItem(L.IMAGE_KEY);
    imageData = data; state.hasImage = !!data; return true;
  } catch { return false; }
}
function update(next) { state = next; save(); render(); }

/* ---------- Ofen rendern ---------- */
function applyOvenLayout() {
  const oven = $('oven');
  oven.style.setProperty('--area-top', `${state.areaTop}%`);
  oven.style.setProperty('--area-bottom', `${state.areaBottom}%`);
  oven.style.backgroundImage = imageData ? `url("${imageData}")` : '';
}

function render() {
  applyOvenLayout();
  const racks = $('racks');
  racks.textContent = '';
  state.slots.forEach((slot, i) => {
    const b = document.createElement('div');
    b.className = 'slot';
    b.dataset.i = i;
    b.innerHTML = '<button type="button" class="slot-main"><span class="num"></span><span class="name"></span><span class="time"></span></button>' +
      '<div class="adj"><button type="button" class="adj-btn minus" aria-label="1 Minute weniger">\u2212</button>' +
      '<button type="button" class="adj-btn plus" aria-label="1 Minute mehr">+</button></div><span class="bar-fill"></span>';
    b.querySelector('.num').textContent = i + 1;
    b.querySelector('.slot-main').addEventListener('click', () => onSlotClick(i));
    b.querySelector('.minus').addEventListener('click', () => adjust(i, -L.ADJUST_STEP));
    b.querySelector('.plus').addEventListener('click', () => adjust(i, L.ADJUST_STEP));
    racks.appendChild(b);
  });
  tick();
}

function tick() {
  const now = Date.now();
  $('clock').textContent = new Date(now).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  document.querySelectorAll('.slot').forEach((el) => {
    const i = Number(el.dataset.i);
    const slot = state.slots[i];
    if (!slot) return;
    const status = L.slotStatus(slot, now);
    el.className = `slot ${status}`;
    const name = el.querySelector('.name');
    const time = el.querySelector('.time');
    if (status === 'empty') {
      name.textContent = 'Frei';
      time.textContent = 'Tippen zum Starten';
    } else {
      name.innerHTML = '';
      name.append(slot.name || 'Ohne Sorte');
      if (status === 'done') {
        const s = document.createElement('small');
        s.append('FERTIG');
        const more = document.createElement('span'); more.className = 'lbl-long'; more.textContent = ' – Blech rausnehmen'; s.append(more);
        name.append(s);
      }
      const e = L.formatTime(L.elapsedSeconds(slot, now));
      time.textContent = e;
      if (slot.total != null) {
        const t = document.createElement('span');
        t.className = 'tot';
        t.textContent = `(${L.formatTime(slot.total)})`;
        time.append(t);
      }
    }
    el.querySelector('.slot-main').setAttribute('aria-label', `Fach ${i + 1}: ${status === 'empty' ? 'frei' : `${slot.name || 'Ohne Sorte'}, ${L.displayText(slot, now)}`}`);
    const planned = status !== 'empty' && slot.total != null; // mit Sorte: +/- aendert das Soll
    el.querySelector('.minus').setAttribute('aria-label', planned ? 'Gesamtdauer 1 Minute kürzer' : '1 Minute weniger');
    el.querySelector('.plus').setAttribute('aria-label', planned ? 'Gesamtdauer 1 Minute länger' : '1 Minute mehr');
    el.querySelector('.bar-fill').style.width = `${Math.round(L.progress(slot, now) * 100)}%`;
    el.dataset.status = status;
    handleAlert(i, status, now);
  });
  $('sound-hint').hidden = !(state.sound && !sound.isUnlocked());
}

/* Alarm: einmal beim Erreichen der Dauer, dann alle 8 s, bis das Fach angetippt wird (max. 6x). */
function handleAlert(i, status, now) {
  if (status !== 'done') { alerts.delete(i); return; }
  let a = alerts.get(i);
  if (!a) {
    a = { count: justLoaded ? ALERT_REPEATS : 0, nextAt: now }; // beim Start schon fertige Faecher nicht melden
    alerts.set(i, a);
  }
  if (a.count >= ALERT_REPEATS || now < a.nextAt) return;
  a.count++; a.nextAt = now + ALERT_EVERY_MS;
  if (state.sound) sound.play();
  if (state.vibrate) vibrate([300, 150, 300]);
}
function vibrate(pattern) { try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* egal */ } }
function silence(i) { const a = alerts.get(i); if (a) a.count = ALERT_REPEATS; }

function adjust(i, deltaSeconds) {
  update(L.adjustTimer(state, i, deltaSeconds, Date.now()));
}

let justLoaded = true; // beim Start schon fertige Faecher nicht erneut melden

/* ---------- Interaktion ---------- */
let pickIndex = -1;
let slotIndex = -1;

function onSlotClick(i) {
  silence(i);
  const slot = state.slots[i];
  if (!L.isRunning(slot)) openPicker(i); else openSlotDialog(i);
}
function openPicker(i) {
  pickIndex = i;
  $('pick-title').textContent = `Fach ${i + 1} starten`;
  const grid = $('pick-grid');
  grid.textContent = '';
  const mk = (title, sub, cookie) => {
    const b = document.createElement('button');
    b.className = 'btn'; b.type = 'button'; b.dataset.cookie = cookie ? cookie.id : '';
    b.append(title);
    const s = document.createElement('small'); s.textContent = sub; b.append(s);
    b.addEventListener('click', () => {
      $('dlg-pick').close();
      update(L.startSlot(state, pickIndex, cookie, Date.now()));
    });
    grid.append(b);
    return b;
  };
  mk('Ohne Sorte', 'nur Stoppuhr', null).classList.add('no-cookie');
  state.cookies.forEach((c) => mk(c.name, L.formatTime(c.duration), c));
  $('dlg-pick').showModal();
}

function openSlotDialog(i) {
  slotIndex = i;
  const slot = state.slots[i];
  $('slot-title').textContent = `Fach ${i + 1}: ${slot.name || 'Ohne Sorte'}`;
  $('slot-info').textContent = L.displayText(slot, Date.now());
  $('dlg-slot').showModal();
}

$('dlg-slot').addEventListener('close', () => {
  const v = $('dlg-slot').returnValue;
  if (v === 'remove') update(L.clearSlot(state, slotIndex));
  else if (v === 'restart') { update(L.restartSlot(state, slotIndex, Date.now())); }
  $('dlg-slot').returnValue = '';
});

/* ---------- Einstellungen ---------- */
function renderSettings() {
  $('slots-count').textContent = state.slotCount;
  $('area-top').value = state.areaTop; $('top-val').textContent = `${state.areaTop}%`;
  $('area-bottom').value = state.areaBottom; $('bottom-val').textContent = `${state.areaBottom}%`;
  $('sound').checked = state.sound;
  $('vibrate').checked = state.vibrate;
  const canVibrate = typeof navigator.vibrate === 'function';
  $('vibrate').disabled = !canVibrate;
  $('vibrate-note').hidden = canVibrate;
  $('vibrate-test').hidden = !canVibrate;
  renderSoundOptions();
  renderTheme();
  const list = $('sound-list');
  list.textContent = '';
  SOUNDS.forEach((x) => {
    const lab = document.createElement('label');
    lab.className = 'sound-opt';
    const r = Object.assign(document.createElement('input'), { type: 'radio', name: 'sound-id', value: x.id, checked: x.id === state.soundId });
    r.addEventListener('change', () => {
      state.soundId = x.id; save(); sound.setSound(x.id); sound.unlock(); sound.play();
    });
    r.disabled = !state.sound;
    lab.append(r, ` ${x.name}`);
    list.append(lab);
  });
  const ul = $('cookie-list');
  ul.textContent = '';
  state.cookies.forEach((c) => {
    const li = document.createElement('li');
    li.className = 'cookie-row'; li.dataset.id = c.id;
    const name = Object.assign(document.createElement('input'), { type: 'text', value: c.name, maxLength: 40 });
    name.setAttribute('aria-label', 'Sortenname');
    const min = Object.assign(document.createElement('input'), { type: 'number', min: 0, max: 999, value: Math.floor(c.duration / 60) });
    const sec = Object.assign(document.createElement('input'), { type: 'number', min: 0, max: 59, value: c.duration % 60 });
    min.setAttribute('aria-label', 'Minuten'); sec.setAttribute('aria-label', 'Sekunden');
    min.inputMode = sec.inputMode = 'numeric';
    const commit = () => {
      if (!name.value.trim()) return;
      update(L.updateCookie(state, c.id, { name: name.value.trim(), duration: L.toSeconds(min.value, sec.value) }));
    };
    [name, min, sec].forEach((el) => el.addEventListener('change', commit));
    const del = document.createElement('button');
    del.className = 'btn'; del.type = 'button'; del.textContent = 'Löschen';
    del.setAttribute('aria-label', `${c.name} löschen`);
    del.addEventListener('click', () => { update(L.removeCookie(state, c.id)); renderSettings(); });
    const mkdur = (inp, unit) => { const l = document.createElement('label'); l.className = 'dur'; l.append(inp, unit); return l; };
    li.append(name, mkdur(min, ' min'), mkdur(sec, ' s'), del);
    ul.append(li);
  });
}

$('btn-settings').addEventListener('click', () => { renderSettings(); $('dlg-settings').showModal(); });
$('settings-close').addEventListener('click', () => $('dlg-settings').close());

function changeSlots(delta) {
  const n = Math.min(L.MAX_SLOTS, Math.max(L.MIN_SLOTS, state.slotCount + delta));
  if (n === state.slotCount) return;
  if (n < state.slotCount && L.runningInRange(state, n) > 0 &&
      !confirm('Ein Fach mit laufendem Timer wird entfernt. Trotzdem?')) return;
  update(L.setSlotCount(state, n)); renderSettings();
}
$('slots-minus').addEventListener('click', () => changeSlots(-1));
$('slots-plus').addEventListener('click', () => changeSlots(1));

$('area-top').addEventListener('input', (e) => { state.areaTop = Number(e.target.value); $('top-val').textContent = `${state.areaTop}%`; save(); applyOvenLayout(); });
$('area-bottom').addEventListener('input', (e) => { state.areaBottom = Number(e.target.value); $('bottom-val').textContent = `${state.areaBottom}%`; save(); applyOvenLayout(); });
function renderSoundOptions() {
  document.querySelectorAll('#sound-list input').forEach((r) => { r.disabled = !state.sound; });
  $('sound-test').disabled = !state.sound;
  $('sound-list').classList.toggle('off', !state.sound);
  $('sound-extra').hidden = !state.sound;
}
// Ton aus: kein Audio-Zugriff mehr (siehe sound.js), damit z.B. Spotify nicht unterbrochen wird.
$('sound').addEventListener('change', (e) => {
  state.sound = e.target.checked; save();
  sound.setEnabled(state.sound);
  if (state.sound) sound.unlock(); // der Klick auf den Schalter ist die Beruehrung, die den Ton wieder freigibt
  renderSoundOptions(); tick();
});
$('vibrate').addEventListener('change', (e) => { state.vibrate = e.target.checked; save(); if (state.vibrate) vibrate(200); });
$('sound-test').addEventListener('click', () => { if (!state.sound) return; sound.unlock(); sound.play(); });
$('vibrate-test').addEventListener('click', () => vibrate([300, 150, 300]));

/* ---------- Farbschema ---------- */
const THEME_KEY = `${L.STORAGE_KEY}/theme`; // fertige Farbwerte, damit index.html sie vor dem ersten Zeichnen setzen kann
const THEME_VARS = ['--bg', '--panel', '--line', '--ink', '--muted', '--accent', '--on-accent', '--on-accent-sub', '--slot-bg'];
const SWATCHES = [['Orange', 30], ['Gold', 48], ['Grün', 135], ['Türkis', 180], ['Blau', 215], ['Violett', 280], ['Pink', 330]];
function applyTheme() {
  const colors = L.themeColors(state.hue);
  const root = document.documentElement;
  THEME_VARS.forEach((v) => (colors ? root.style.setProperty(v, colors[v]) : root.style.removeProperty(v)));
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', colors ? colors['--bg'] : '#1c1410');
  try { if (colors) localStorage.setItem(THEME_KEY, JSON.stringify(colors)); else localStorage.removeItem(THEME_KEY); } catch { /* */ }
}
function setHue(h) { state.hue = L.normalizeHue(h); save(); applyTheme(); renderTheme(); }
function renderTheme() {
  const cur = state.hue == null ? L.DEFAULT_HUE : state.hue;
  $('hue').value = cur;
  $('hue-val').textContent = state.hue == null ? 'Orange (Standard)' : `${state.hue}°`;
  $('hue-reset').disabled = state.hue == null;
  document.querySelectorAll('#swatches .swatch').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.hue) === cur && (state.hue != null || cur === L.DEFAULT_HUE))));
}
$('hue').addEventListener('input', (e) => setHue(Number(e.target.value)));
$('hue-reset').addEventListener('click', () => setHue(null));
(() => {
  const box = $('swatches');
  SWATCHES.forEach(([name, h]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'swatch'; b.dataset.hue = h; b.title = name; b.setAttribute('aria-label', `Farbe ${name}`);
    b.style.background = L.themeColors(h)['--accent'];
    b.addEventListener('click', () => setHue(h === L.DEFAULT_HUE ? null : h));
    box.append(b);
  });
})();

/* ---------- Export / Import der Keksliste ---------- */
function ioMessage(text, isErr = false) { const m = $('io-msg'); m.textContent = text; m.classList.toggle('err', isErr); }
const sortenText = (n) => `${n} ${n === 1 ? 'Sorte' : 'Sorten'}`;

function importFrom(text) {
  const cookies = L.parseCookieImport(text);
  if (!cookies) { ioMessage('Kein JSON mit Keksen gefunden. Es wurde nichts geändert.', true); return; }
  if (state.cookies.length && !confirm(`${sortenText(cookies.length)} importieren? Die aktuelle Liste (${sortenText(state.cookies.length)}) wird ersetzt.`)) {
    ioMessage('Import abgebrochen.'); return;
  }
  update(L.replaceCookies(state, cookies)); renderSettings();
  ioMessage(`${sortenText(cookies.length)} importiert.`);
}

// Zwischenablage-Zugriffe muessen direkt im Klick passieren (iOS), deshalb kein await davor.
$('cookies-export').addEventListener('click', () => {
  const json = L.exportCookies(state);
  const box = $('io-text');
  box.value = json;
  const n = state.cookies.length;
  const fallback = () => {
    try { box.focus(); box.select(); box.setSelectionRange(0, json.length); if (document.execCommand('copy')) { ioMessage(`${sortenText(n)} in die Zwischenablage kopiert.`); return; } } catch { /* */ }
    ioMessage('Kopieren nicht erlaubt. Der Text steht im Feld, bitte von Hand kopieren.', true);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(json).then(() => ioMessage(`${sortenText(n)} in die Zwischenablage kopiert.`), fallback);
  } else fallback();
});

$('cookies-import').addEventListener('click', () => {
  const typed = $('io-text').value;
  if (typed.trim()) { importFrom(typed); return; }
  if (navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then((t) => { $('io-text').value = t; importFrom(t); },
      () => ioMessage('Zwischenablage nicht lesbar. Bitte den Text in das Feld einfügen und noch einmal auf Importieren tippen.', true));
  } else ioMessage('Bitte den Text in das Feld einfügen und auf Importieren tippen.', true);
});

$('cookie-add').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('new-name').value.trim();
  if (!name) return;
  update(L.addCookie(state, name, L.toSeconds($('new-min').value, $('new-sec').value)));
  $('new-name').value = ''; renderSettings();
});

/* Eigenes Bild: verkleinern, damit es in den Browserstore passt */
function downscale(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}
$('image-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  try {
    let data = await downscale(f, 1600);
    if (!saveImage(data)) { data = await downscale(f, 1000); if (!saveImage(data)) { alert('Bild ist zu groß für den Speicher.'); return; } }
    update(state);
  } catch (err) { alert(err.message); }
  e.target.value = '';
});
$('image-reset').addEventListener('click', () => { saveImage(null); update(state); });

/* ---------- Start ---------- */
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* nicht erlaubt */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); tick(); } });
document.addEventListener('click', keepAwake, { once: true });
// Ton bei jeder Beruehrung (neu) entsperren: Browser sperren ihn nach Display-Aus oder App-Wechsel wieder.
['pointerdown', 'touchend', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { if (state.sound) sound.unlock(); tick(); }, { capture: true, passive: true }));
$('sound-hint').addEventListener('click', () => { if (state.sound) sound.unlock(); });

load();
sound.setEnabled(state.sound);
sound.setSound(state.soundId);
applyTheme();
render();
justLoaded = false;
setInterval(tick, 250);
keepAwake();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Test-Hook
window.__backofen = { get state() { return state; } };
