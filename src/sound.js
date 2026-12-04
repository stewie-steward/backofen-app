// Signalton: Web Audio plus <audio>-Fallback (letzteres wird vom iOS-Stummschalter nicht blockiert).
// Browser erlauben Ton erst nach einer Beruehrung und sperren ihn nach Unterbrechungen (Display aus, App im Hintergrund)
// wieder. Deshalb wird bei JEDER Beruehrung neu entsperrt, nicht nur einmal.

function wavDataUri() {
  const rate = 8000, beeps = 3, beepLen = 0.28, gap = 0.07;
  const n = Math.round(rate * (beeps * (beepLen + gap)));
  const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate, within = t % (beepLen + gap);
    let a = 0;
    if (within < beepLen) a = Math.sin(2 * Math.PI * 880 * t) * Math.min(1, within / 0.01, (beepLen - within) / 0.03) * 0.8;
    v.setInt16(44 + i * 2, a * 32767, true);
  }
  let bin = ''; const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export function createSound() {
  let ctx = null; let el = null; let unlocked = false;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f(unlocked));

  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nicht unterstuetzt */ }

  function getCtx() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
    return ctx;
  }
  function getEl() {
    if (!el) { try { el = new Audio(wavDataUri()); el.preload = 'auto'; } catch { el = null; } }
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
    if (a && !unlocked) {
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
      for (let k = 0; k < 3; k++) {
        const o = c.createOscillator(); const g = c.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(c.destination);
        const t = c.currentTime + k * 0.35;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        o.start(t); o.stop(t + 0.3);
      }
    };
    try {
      if (c.state === 'running') go(); else if (c.resume) c.resume().then(go, () => {});
      return true;
    } catch { return false; }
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

  return { unlock, play, isUnlocked: () => unlocked, onChange: (f) => { listeners.add(f); } };
}
