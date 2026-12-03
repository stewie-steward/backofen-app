import * as L from './lib.js';

const $ = (id) => document.getElementById(id);
let state = L.defaultState();
let imageData = null;
const notified = new Set(); // "index:startedAt" der Faecher, die schon gepiept haben
let wakeLock = null;
let audioCtx = null;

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
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slot';
    b.dataset.i = i;
    b.innerHTML = '<span class="num"></span><span class="name"></span><span class="time"></span><span class="bar-fill"></span>';
    b.querySelector('.num').textContent = i + 1;
    b.addEventListener('click', () => onSlotClick(i));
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
        s.textContent = 'FERTIG – Blech rausnehmen';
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
    el.setAttribute('aria-label', `Fach ${i + 1}: ${status === 'empty' ? 'frei' : `${slot.name || 'Ohne Sorte'}, ${L.displayText(slot, now)}`}`);
    el.querySelector('.bar-fill').style.width = `${Math.round(L.progress(slot, now) * 100)}%`;
    el.dataset.status = status;
    if (status === 'done') alertDone(i, slot);
  });
}

function alertDone(i, slot) {
  const key = `${i}:${slot.startedAt}`;
  if (notified.has(key)) return;
  notified.add(key);
  if (!state.sound || justLoaded) return;
  beep();
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch { /* egal */ }
}
let justLoaded = true; // beim Start schon fertige Faecher nicht erneut melden

function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    for (let k = 0; k < 3; k++) {
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      const t = audioCtx.currentTime + k * 0.35;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.start(t); o.stop(t + 0.3);
    }
  } catch { /* kein Audio */ }
}

/* ---------- Interaktion ---------- */
let pickIndex = -1;
let slotIndex = -1;

function onSlotClick(i) {
  unlockAudio();
  const slot = state.slots[i];
  if (!L.isRunning(slot)) openPicker(i); else openSlotDialog(i);
}
function unlockAudio() {
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume && audioCtx.resume(); } catch { /* */ }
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
  };
  state.cookies.forEach((c) => mk(c.name, L.formatTime(c.duration), c));
  mk('Ohne Sorte', 'nur Stoppuhr', null);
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
  else if (v === 'restart') { notified.delete(`${slotIndex}:${state.slots[slotIndex].startedAt}`); update(L.restartSlot(state, slotIndex, Date.now())); }
  $('dlg-slot').returnValue = '';
});

/* ---------- Einstellungen ---------- */
function renderSettings() {
  $('slots-count').textContent = state.slotCount;
  $('area-top').value = state.areaTop; $('top-val').textContent = `${state.areaTop}%`;
  $('area-bottom').value = state.areaBottom; $('bottom-val').textContent = `${state.areaBottom}%`;
  $('sound').checked = state.sound;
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
$('sound').addEventListener('change', (e) => { state.sound = e.target.checked; save(); });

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

load();
render();
justLoaded = false;
setInterval(tick, 250);
keepAwake();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Test-Hook
window.__backofen = { get state() { return state; } };
