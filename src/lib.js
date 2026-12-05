import { DEFAULT_SOUND, isSoundId } from './sounds.js';

const LEGACY_SOUND = 'klassisch'; // bis Version 1 der Standardton
// Reine Logik ohne DOM: gut testbar.
export const MIN_SLOTS = 1;
export const MAX_SLOTS = 12;
export const DEFAULT_SLOTS = 4;      // Standardanzahl Faecher
export const LEGACY_SLOTS = 6;       // bis Version 1 der Standard
export const STATE_VERSION = 2;      // 2: Standard 4 Faecher und Jingle Bells (steuert nur die einmalige Migration; neue Felder brauchen keine Version)
export const STORAGE_KEY = 'backofen-app/v1';
export const IMAGE_KEY = 'backofen-app/v1/image';

export const DEFAULT_COOKIES = [
  { id: 'vanillekipferl', name: 'Vanillekipferl', duration: 12 * 60 },
  { id: 'butterplaetzchen', name: 'Butterplätzchen', duration: 10 * 60 },
  { id: 'linzer', name: 'Linzer Augen', duration: 11 * 60 },
  { id: 'lebkuchen', name: 'Lebkuchen', duration: 15 * 60 },
  { id: 'zimtsterne', name: 'Zimtsterne', duration: 20 * 60 },
  { id: 'kokosmakronen', name: 'Kokosmakronen', duration: 18 * 60 },
];

export function pad(n) { return String(n).padStart(2, '0'); }

/** Sekunden -> "HH:MM:SS" */
export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Minuten + Sekunden (Strings oder Zahlen) -> Sekunden, mindestens 1 */
export function toSeconds(minutes, seconds = 0) {
  const m = Math.max(0, Math.floor(Number(minutes) || 0));
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.max(1, m * 60 + s);
}

export function emptySlot() { return { name: null, total: null, startedAt: null }; }

export function defaultState() {
  return {
    version: STATE_VERSION,
    slotCount: DEFAULT_SLOTS,
    slots: Array.from({ length: DEFAULT_SLOTS }, emptySlot),
    cookies: DEFAULT_COOKIES.map((c) => ({ ...c })),
    areaTop: 8,      // Prozent der Bildhoehe, in dem die Faecher beginnen
    areaBottom: 8,   // Prozent Abstand unten
    sound: true,     // Signalton (Audio)
    vibrate: true,   // Vibration, unabhaengig vom Ton
    hue: null,       // Farbton 0..359, null = Standard (Orange)
    soundId: DEFAULT_SOUND,
    hasImage: false,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Farbton 0..359 (ganzzahlig) oder null (= Standard Orange). */
export function normalizeHue(h) {
  if (h == null || h === '' || !Number.isFinite(Number(h))) return null;
  return ((Math.round(Number(h)) % 360) + 360) % 360;
}

/** Macht beliebige (auch alte/kaputte) gespeicherte Daten zu einem gueltigen State. */
export function normalize(input) {
  const base = defaultState();
  const s = input && typeof input === 'object' ? input : {};
  const raw = Math.round(Number(s.slotCount));
  let slotCount = clamp(Number.isFinite(raw) ? raw : base.slotCount, MIN_SLOTS, MAX_SLOTS);
  let soundId = isSoundId(s.soundId) ? s.soundId : DEFAULT_SOUND;
  // Einmalige Migration alter Daten (ohne version): Wer noch die alten Standardwerte hat (6 Faecher, klassischer Ton,
  // die Faecher 5 und 6 leer), bekommt die neuen Standardwerte. Eigene Einstellungen bleiben unberuehrt.
  if (!(s.version >= STATE_VERSION) && s.slotCount != null) {
    const tail = Array.isArray(s.slots) ? s.slots.slice(DEFAULT_SLOTS) : [];
    const idle = tail.every((o) => !o || typeof o !== 'object' || !Number.isFinite(o.startedAt));
    if (slotCount === LEGACY_SLOTS && idle) slotCount = DEFAULT_SLOTS;
    if (soundId === LEGACY_SOUND) soundId = DEFAULT_SOUND;
  }
  const slots = Array.from({ length: slotCount }, (_, i) => {
    const o = Array.isArray(s.slots) ? s.slots[i] : null;
    if (!o || typeof o !== 'object' || !Number.isFinite(o.startedAt)) return emptySlot();
    return {
      name: typeof o.name === 'string' ? o.name : null,
      total: Number.isFinite(o.total) && o.total > 0 ? o.total : null,
      startedAt: o.startedAt,
    };
  });
  let cookies = base.cookies;
  if (Array.isArray(s.cookies)) {
    cookies = s.cookies
      .filter((c) => c && typeof c.name === 'string' && c.name.trim() && Number.isFinite(c.duration) && c.duration > 0)
      .map((c, i) => ({ id: String(c.id || `c${i}-${c.name}`), name: c.name.trim(), duration: Math.floor(c.duration) }));
  }
  return {
    version: STATE_VERSION,
    slotCount,
    slots,
    cookies,
    areaTop: clamp(Number.isFinite(s.areaTop) ? s.areaTop : base.areaTop, 0, 40),
    areaBottom: clamp(Number.isFinite(s.areaBottom) ? s.areaBottom : base.areaBottom, 0, 40),
    sound: s.sound !== false,
    // Altdaten: "Signalton und Vibration" war ein gemeinsamer Schalter, die Vibration folgt deshalb dem Ton
    vibrate: typeof s.vibrate === 'boolean' ? s.vibrate : s.sound !== false,
    hue: normalizeHue(s.hue),
    soundId,
    hasImage: s.hasImage === true,
  };
}

export function isRunning(slot) { return slot.startedAt != null; }

export function elapsedSeconds(slot, now) {
  if (!isRunning(slot)) return 0;
  return Math.max(0, Math.floor((now - slot.startedAt) / 1000));
}

/** 'empty' | 'running' | 'done' (Gesamtdauer erreicht oder ueberschritten) */
export function slotStatus(slot, now) {
  if (!isRunning(slot)) return 'empty';
  if (slot.total != null && elapsedSeconds(slot, now) >= slot.total) return 'done';
  return 'running';
}

/** Anzeige wie "00:01:15 (00:05:00)"; ohne Sorte/Dauer nur "00:01:15". */
export function displayText(slot, now) {
  const e = formatTime(elapsedSeconds(slot, now));
  return slot.total != null ? `${e} (${formatTime(slot.total)})` : e;
}

export function progress(slot, now) {
  if (!isRunning(slot) || slot.total == null) return 0;
  return clamp(elapsedSeconds(slot, now) / slot.total, 0, 1);
}

export function startSlot(state, index, cookie, now) {
  const slots = state.slots.slice();
  slots[index] = cookie
    ? { name: cookie.name, total: cookie.duration, startedAt: now }
    : { name: null, total: null, startedAt: now };
  return { ...state, slots };
}

export function clearSlot(state, index) {
  const slots = state.slots.slice();
  slots[index] = emptySlot();
  return { ...state, slots };
}

export function restartSlot(state, index, now) {
  const slots = state.slots.slice();
  slots[index] = { ...slots[index], startedAt: now };
  return { ...state, slots };
}

export function runningInRange(state, from) {
  return state.slots.slice(from).filter(isRunning).length;
}

export function setSlotCount(state, count) {
  return normalize({ ...state, slotCount: count });
}

export function addCookie(state, name, duration) {
  const id = `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  return { ...state, cookies: [...state.cookies, { id, name: name.trim(), duration }] };
}

export function updateCookie(state, id, patch) {
  return { ...state, cookies: state.cookies.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function removeCookie(state, id) {
  return { ...state, cookies: state.cookies.filter((c) => c.id !== id) };
}

export const ADJUST_STEP = 60; // Sekunden pro Druck auf + / -

/** Verschiebt die Laufzeit eines laufenden Fachs: delta > 0 = mehr Zeit vergangen, < 0 = weniger. Nie unter 0 s. */
export function adjustSlot(state, index, deltaSeconds, now) {
  const slot = state.slots[index];
  if (!slot || !isRunning(slot)) return state;
  const slots = state.slots.slice();
  slots[index] = { ...slot, startedAt: Math.min(now, slot.startedAt - deltaSeconds * 1000) };
  return { ...state, slots };
}

export const MIN_TOTAL = 60; // kuerzeste Gesamtdauer (Soll), auf die man mit - kommt

/** Die Taste - / + eines Fachs: Mit Sorte aendert sie das Soll (Gesamtdauer, nie unter 1 Minute),
 *  ohne Sorte gibt es kein Soll und sie verschiebt das Ist wie adjustSlot. Ein leeres Fach bleibt unveraendert. */
export function adjustTimer(state, index, deltaSeconds, now) {
  const slot = state.slots[index];
  if (!slot || !isRunning(slot)) return state;
  if (slot.total == null) return adjustSlot(state, index, deltaSeconds, now);
  const slots = state.slots.slice();
  slots[index] = { ...slot, total: Math.max(MIN_TOTAL, slot.total + deltaSeconds) };
  return { ...state, slots };
}

/* ---------- Export / Import der Keksliste ---------- */
export const MAX_NAME = 40;
export const MAX_DURATION = 999 * 60 + 59; // wie die Eingabefelder: 999 min 59 s
export const MAX_IMPORT_COOKIES = 1000;

/** Keksliste als JSON-Text fuer die Zwischenablage, z.B.
 *  {"app":"backofen","version":1,"cookies":[{"name":"Lebkuchen","duration":900}]}   (duration in Sekunden) */
export function exportCookies(state) {
  return JSON.stringify({ app: 'backofen', version: 1, cookies: state.cookies.map((c) => ({ name: c.name, duration: c.duration })) }, null, 2);
}

/** Findet im Text alle Teile, die wie JSON aussehen: ab jedem "{" oder "[" bis zur passenden schliessenden Klammer
 *  (Anfuehrungszeichen und Escapes werden beachtet). Alles andere im Text wird ignoriert. */
export function jsonCandidates(text) {
  const out = [];
  const src = String(text ?? '');
  for (let i = 0; i < src.length; i++) {
    const open = src[i];
    if (open !== '{' && open !== '[') continue;
    const stack = [open === '{' ? '}' : ']'];
    let inStr = false; let esc = false; let j = i + 1;
    for (; j < src.length && stack.length; j++) {
      const ch = src[j];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === stack[stack.length - 1]) stack.pop();
      else if (ch === '}' || ch === ']') break; // falsch geschachtelt
    }
    if (!stack.length) {
      try { out.push({ value: JSON.parse(src.slice(i, j)), start: i, end: j }); i = j - 1; } catch { /* kein gueltiges JSON, weitersuchen */ }
    }
  }
  return out;
}

/** Macht aus einem importierten Wert eine gueltige Keksliste (oder []). Unbrauchbare Eintraege fallen weg. */
export function cookiesFromJson(value) {
  const list = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray(value.cookies) ? value.cookies : null;
  if (!list) return [];
  const used = new Set();
  const out = [];
  for (const c of list.slice(0, MAX_IMPORT_COOKIES)) {
    if (!c || typeof c !== 'object' || typeof c.name !== 'string') continue;
    const name = c.name.trim().slice(0, MAX_NAME);
    const d = Number(c.duration);
    if (!name || !Number.isFinite(d) || d < 1) continue;
    let id = typeof c.id === 'string' && c.id && !used.has(c.id) ? c.id : '';
    for (let n = out.length; !id || used.has(id); n++) id = `i${n}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    used.add(id);
    out.push({ id, name, duration: Math.min(MAX_DURATION, Math.floor(d)) });
  }
  return out;
}

/** Liest beliebigen Text (auch mit Geschwaetz davor und danach, Markdown-Zaeunen usw.): Alles ausser dem JSON wird ignoriert.
 *  Gibt die Keksliste des ersten JSON-Teils mit mindestens einer gueltigen Sorte zurueck, sonst null. */
export function parseCookieImport(text) {
  for (const c of jsonCandidates(text)) {
    const cookies = cookiesFromJson(c.value);
    if (cookies.length) return cookies;
  }
  return null;
}

export function replaceCookies(state, cookies) { return { ...state, cookies }; }

/* ---------- Farbschema ---------- */
export const DEFAULT_HUE = 30; // Orange: Farbton des Standard-Akzents (#ff9f43)

export function hslToRgb(h, sat, light) { // h 0..360, sat/light 0..100 -> [r,g,b] 0..255
  const s = sat / 100; const l = light / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}
export const rgbToHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Alle Farbvariablen fuer einen Farbton (null = Standard: dann gelten die Werte aus style.css).
 *  Der Akzent wird so hell gewaehlt, dass die dunkle Schrift darauf (Primaerknoepfe) mindestens Kontrast 7 hat. */
export function themeColors(hue) {
  const h = normalizeHue(hue);
  if (h == null) return null;
  const base = (h - 6 + 360) % 360; // Braun-Grundton leicht zum Akzent versetzt, wie im Standard (24 zu 30)
  const onAccent = hslToRgb(h, 70, 9);
  let light = 63; let accent = hslToRgb(h, 100, light);
  while (light < 90 && contrast(accent, onAccent) < 7) { light += 1; accent = hslToRgb(h, 100, light); }
  return {
    '--bg': rgbToHex(hslToRgb(base, 29, 9)),
    '--panel': rgbToHex(hslToRgb(base, 24, 13)),
    '--line': rgbToHex(hslToRgb(base, 22, 24)),
    '--ink': rgbToHex(hslToRgb(base, 50, 93)),
    '--muted': rgbToHex(hslToRgb(base, 19, 65)),
    '--accent': rgbToHex(accent),
    '--on-accent': rgbToHex(onAccent),
    '--on-accent-sub': rgbToHex(hslToRgb(h, 55, 22)),
    '--slot-bg': `rgba(${hslToRgb(base, 50, 6).join(', ')}, .62)`,
  };
}
