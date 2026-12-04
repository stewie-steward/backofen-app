import { DEFAULT_SOUND, isSoundId } from './sounds.js';
// Reine Logik ohne DOM: gut testbar.
export const MIN_SLOTS = 1;
export const MAX_SLOTS = 12;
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
    slotCount: 6,
    slots: Array.from({ length: 6 }, emptySlot),
    cookies: DEFAULT_COOKIES.map((c) => ({ ...c })),
    areaTop: 8,      // Prozent der Bildhoehe, in dem die Faecher beginnen
    areaBottom: 8,   // Prozent Abstand unten
    sound: true,
    soundId: DEFAULT_SOUND,
    hasImage: false,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Macht beliebige (auch alte/kaputte) gespeicherte Daten zu einem gueltigen State. */
export function normalize(input) {
  const base = defaultState();
  const s = input && typeof input === 'object' ? input : {};
  const raw = Math.round(Number(s.slotCount));
  const slotCount = clamp(Number.isFinite(raw) ? raw : base.slotCount, MIN_SLOTS, MAX_SLOTS);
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
    slotCount,
    slots,
    cookies,
    areaTop: clamp(Number.isFinite(s.areaTop) ? s.areaTop : base.areaTop, 0, 40),
    areaBottom: clamp(Number.isFinite(s.areaBottom) ? s.areaBottom : base.areaBottom, 0, 40),
    sound: s.sound !== false,
    soundId: isSoundId(s.soundId) ? s.soundId : DEFAULT_SOUND,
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
