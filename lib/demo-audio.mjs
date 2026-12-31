/*
 * Brano di prova «Luci sul palco»: strumentale originale, generato al volo.
 * Nessun file audio nel repository: il server crea il WAV in memoria.
 */
const SR = 22050;
const BPM = 100;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;

const CHORDS = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
];
const PROGRESSION = [...CHORDS, ...CHORDS, [48, 52, 55], [48, 52, 55]]; // 10 battute
const DUR = PROGRESSION.length * BAR;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** @returns {Buffer} WAV PCM 16 bit, mono, 22050 Hz, circa 24 secondi */
export function renderDemoWav() {
  const n = Math.round(SR * DUR);
  const buf = new Float64Array(n);

  const add = (start, dur, fn) => {
    const i0 = Math.round(start * SR);
    const len = Math.round(dur * SR);
    for (let k = 0; k < len; k++) {
      const idx = i0 + k;
      if (idx >= n) break;
      buf[idx] += fn(k / SR);
    }
  };

  // Pad morbido
  PROGRESSION.forEach((chord, b) => {
    const t0 = b * BAR;
    for (const note of chord) {
      const f = hz(note + 12);
      add(t0, BAR, (t) => {
        const env = Math.min(1, t / 0.45) * Math.min(1, Math.max(0, (BAR - 0.05 - t) / 0.5));
        return 0.055 * env * (Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(4 * Math.PI * f * t));
      });
    }
  });

  // Arpeggio
  const PATTERN = [0, 1, 2, 1, 0, 1, 2, 1];
  PROGRESSION.forEach((chord, b) => {
    PATTERN.forEach((idx, step) => {
      const t0 = b * BAR + (step * BEAT) / 2;
      const note = chord[idx] + (step % 4 === 2 ? 24 : 12);
      const f = hz(note);
      add(t0, 0.9, (t) => {
        const env = Math.exp(-t * 7) * Math.min(1, t / 0.005);
        const w = 2 * Math.PI * f * t;
        return 0.1 * env * (Math.sin(w) + 0.35 * Math.sin(2 * w) + 0.12 * Math.sin(3 * w));
      });
    });
  });

  // Basso
  PROGRESSION.forEach((chord, b) => {
    const f = hz(chord[0] - 24);
    const t0 = b * BAR;
    add(t0, BAR, (t) => {
      let env = Math.min(1, t / 0.02) * (0.55 + 0.45 * Math.exp(-(t % BEAT) * 6));
      env *= Math.min(1, Math.max(0, (BAR - 0.05 - t) / 0.2));
      const w = 2 * Math.PI * f * t;
      return 0.19 * env * (Math.sin(w) + 0.25 * Math.sin(2 * w));
    });
  });

  // Cassa e hi-hat (rumore pseudo-casuale deterministico)
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  PROGRESSION.forEach((_, b) => {
    for (const beat of [0, 2]) {
      const t0 = b * BAR + beat * BEAT;
      add(t0, 0.5, (t) => {
        const f = 45 + 70 * Math.exp(-t * 28);
        return 0.42 * Math.exp(-t * 11) * Math.sin(2 * Math.PI * f * t);
      });
    }
    for (let step = 0; step < 8; step++) {
      if (step % 2 !== 1) continue;
      const t0 = b * BAR + (step * BEAT) / 2;
      const noise = rnd();
      add(t0, 0.12, (t) => 0.035 * Math.exp(-t * 45) * noise);
    }
  });

  // Dissolvenza, soft clip, PCM 16 bit
  const dataBytes = n * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8);
  out.write('fmt ', 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // mono
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = Math.min(1, t / 0.03) * Math.min(1, (DUR - t) / 1.2);
    let v = Math.tanh(buf[i] * 1.3) * fade;
    v = Math.max(-1, Math.min(1, v));
    out.writeInt16LE(Math.round(v * 32000), 44 + i * 2);
  }
  return out;
}
