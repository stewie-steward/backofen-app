// Alarmtoene: reine Synthese ohne DOM (testbar). Jeder Ton ist eine Notenliste, die zu Samples gerechnet wird.
// Melodien (Jingle Bells, Stille Nacht) sind gemeinfrei.

const N = { // Frequenzen in Hz
  G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

// Klangfarben: Teiltoene [Faktor, Lautstaerke], Abklingzeit in Sekunden (0 = Rechteckhuelle fuer Piepser)
const TIMBRES = {
  beep: { partials: [[1, 1]], decay: 0 },
  bell: { partials: [[1, 1], [2.76, 0.45], [5.4, 0.2], [8.93, 0.08]], decay: 0.55 },
  musicbox: { partials: [[1, 1], [4.0, 0.35], [6.0, 0.12]], decay: 0.4 },
  chime: { partials: [[1, 1], [2.0, 0.3], [3.0, 0.15]], decay: 0.9 },
  cuckoo: { partials: [[1, 1], [2, 0.1]], decay: 0 },
};

const seq = (timbre, items, start = 0) => { // items: [Note, Dauer]; Note null = Pause
  let t = start; const out = [];
  for (const [f, d] of items) { if (f) out.push({ f, t, d, timbre }); t += d; }
  return out;
};

const q = 0.26; // Achtel/Viertel-Grundschlag fuer Jingle Bells
const s = 0.26; // Stille Nacht: Achtel

export const SOUNDS = [
  { id: 'jinglebells', name: 'Jingle Bells (Weihnachten)', theme: true,
    notes: seq('bell', [
      [N.E5, q], [N.E5, q], [N.E5, 2 * q], [N.E5, q], [N.E5, q], [N.E5, 2 * q],
      [N.E5, q], [N.G5, q], [N.C5, 1.5 * q], [N.D5, 0.5 * q], [N.E5, 3 * q],
    ]) },
  { id: 'klassisch', name: 'Klassisch (3 Piepser)', theme: false,
    notes: [0, 1, 2].map((k) => ({ f: 880, t: k * 0.35, d: 0.28, timbre: 'beep' })) },
  { id: 'stillenacht', name: 'Stille Nacht (Spieluhr)', theme: true,
    notes: seq('musicbox', [
      [N.G5, 1.5 * s], [N.A5, 0.5 * s], [N.G5, s], [N.E5, 3 * s],
      [N.G5, 1.5 * s], [N.A5, 0.5 * s], [N.G5, s], [N.E5, 3 * s],
      [N.D6, 2 * s], [N.D6, s], [N.B5, 3 * s],
      [N.C6, 2 * s], [N.C6, s], [N.G5, 3 * s],
    ]) },
  { id: 'tuerklingel', name: 'Türklingel (Ding-Dong)', theme: false,
    notes: [...seq('chime', [[N.E5, 0.55], [N.C5, 0.9]]), ...seq('chime', [[N.E5, 0.55], [N.C5, 0.9]], 1.6)] },
  { id: 'kuckuck', name: 'Kuckucksuhr', theme: false,
    notes: [0, 1, 2].flatMap((k) => seq('cuckoo', [[N.G5, 0.24], [N.E5, 0.34]], k * 0.9)) },
];

export const DEFAULT_SOUND = SOUNDS[0].id; // der erste Ton der Liste ist der Standard (Jingle Bells)
export const soundIds = () => SOUNDS.map((x) => x.id);
export const isSoundId = (id) => SOUNDS.some((x) => x.id === id);

/** Rechnet einen Ton zu Samples (Float, -1..1) bei der Abtastrate `rate`. Normalisiert auf Spitze 0.85. */
export function synthesize(id, rate = 22050) {
  const def = SOUNDS.find((x) => x.id === id) || SOUNDS[0];
  const tailPad = 0.25;
  const end = Math.max(...def.notes.map((n) => n.t + n.d)) + tailPad;
  const out = new Float32Array(Math.ceil(end * rate));
  for (const n of def.notes) {
    const tb = TIMBRES[n.timbre];
    // Glocken klingen nach, auch ueber die Notenlaenge hinaus
    const len = Math.min(out.length - Math.floor(n.t * rate), Math.ceil((n.d + (tb.decay ? tb.decay * 2.2 : 0)) * rate));
    const start = Math.floor(n.t * rate);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      let env;
      if (tb.decay) env = Math.min(1, t / 0.004) * Math.exp(-t / tb.decay);
      else env = Math.min(1, t / 0.01, Math.max(0, (n.d - t) / 0.03));
      if (env <= 0) continue;
      let v = 0;
      for (const [k, a] of tb.partials) v += a * Math.sin(2 * Math.PI * n.f * k * t);
      if (n.timbre === 'cuckoo') v *= 1 + 0.06 * Math.sin(2 * Math.PI * 28 * t); // leichtes Tremolo
      out[start + i] += v * env;
    }
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const k = peak > 0 ? 0.85 / peak : 1;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/** Mono-16-Bit-WAV als Bytes. */
export function toWav(samples, rate = 22050) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Uint8Array(buf);
}

export function wavDataUri(id, rate = 22050) {
  const bytes = toWav(synthesize(id, rate), rate);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/** Kurze Stille (0,1 s). Damit wird das Audio-Element beim Entsperren "aufgewaermt", ohne dass je ein Alarmton anklingen kann. */
export function silentWavUri(rate = 8000) {
  const bytes = toWav(new Float32Array(Math.round(rate * 0.1)), rate);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}
