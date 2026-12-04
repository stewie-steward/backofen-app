import { wavDataUri, synthesize, DEFAULT_SOUND } from './sounds.js';

// Signalton: Web Audio plus <audio>-Fallback (letzteres wird vom iOS-Stummschalter nicht blockiert).
// Browser erlauben Ton erst nach einer Beruehrung und sperren ihn nach Unterbrechungen (Display aus, App im Hintergrund)
// wieder. Deshalb wird bei JEDER Beruehrung neu entsperrt, nicht nur einmal.

export function createSound() {
  let ctx = null; let el = null; let unlocked = false; let primed = false; let soundId = DEFAULT_SOUND;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f(unlocked));

  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nicht unterstuetzt */ }

  function getCtx() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
    return ctx;
  }
  function getEl() {
    if (!el) { try { el = new Audio(wavDataUri(soundId)); el.preload = 'auto'; } catch { el = null; } }
    return el;
  }

  /** In einer Beruehrung aufrufen: entsperrt Web Audio und das Audio-Element. */
  function unlock() {
    const c = getCtx();
    if (c) {
      try {
        if (c.state !== 'running' && c.resume) c.resume().catch(() => {});
        const b = c.createBuffer(1, 1, 22050); const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
      } catch { /* */ }
    }
    const a = getEl();
    if (a && !primed) {
      primed = true;
      try {
        a.muted = true;
        const p = a.play();
        const done = () => { try { a.pause(); a.currentTime = 0; } catch { /* */ } a.muted = false; };
        if (p && p.then) p.then(done, () => { a.muted = false; }); else done();
      } catch { /* */ }
    }
    if (!unlocked) { unlocked = true; emit(); }
  }

  function beepWebAudio() {
    const c = getCtx();
    if (!c) return false;
    const go = () => {
      const rate = 22050; const data = synthesize(soundId, rate);
      const buf = c.createBuffer(1, data.length, rate);
      if (buf.copyToChannel) buf.copyToChannel(data, 0); else if (buf.getChannelData) buf.getChannelData(0).set(data);
      const src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination); src.start(0);
    };
    try {
      if (c.state === 'running') go(); else if (c.resume) c.resume().then(go, () => {});
      return true;
    } catch { return false; }
  }

  /** Waehlt den Alarmton. Das Audio-Element bleibt dasselbe (iOS-Entsperrung bleibt erhalten), nur die Quelle wechselt. */
  function setSound(id) {
    if (id === soundId) return;
    soundId = id;
    if (el) { try { el.src = wavDataUri(soundId); el.load && el.load(); } catch { /* */ } }
  }

  /** Spielt den Alarm. Bevorzugt das Audio-Element (stummschalter-fest), sonst Web Audio. */
  function play() {
    const a = getEl();
    let viaEl = false;
    if (a) {
      try {
        a.muted = false; a.volume = 1; a.currentTime = 0;
        const p = a.play();
        viaEl = true;
        if (p && p.catch) p.catch(() => { beepWebAudio(); });
      } catch { viaEl = false; }
    }
    if (!viaEl) beepWebAudio();
  }

  return { unlock, play, setSound, isUnlocked: () => unlocked, onChange: (f) => { listeners.add(f); } };
}
