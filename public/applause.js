'use strict';

/* ==================================================================
   Festival della Canzone — applausi e tifo.
   Suoni creati dal browser (nessun file e nessun diritto d'autore):
   - applausi a fine esibizione: tante persone che battono le mani
     ognuna col suo ritmo, vicine e lontane, con il brusio del pubblico;
   - tifo quando la giuria dà una media alta (8 o più, con 3 voti):
     applausi, voci del pubblico e qualche fischio.
   Il pulsante «Applausi: sì/no» li accende o li spegne.
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);
  const FX_KEY = 'fdc_applausi_v1';
  const VOL_KEY = 'fdc_applausi_vol_v1';
  const MAX_GAIN = 1.45; // guadagno massimo: già provato per non distorcere

  let enabled = true;
  let volume = 1; // 0..1, regolato dal cursore «Volume»
  let fx = null;
  let master = null;
  let btn = null;
  let volRange = null;
  let volVal = null;
  let lastCheerId = null;
  const noiseCache = new WeakMap();

  try { enabled = localStorage.getItem(FX_KEY) !== '0'; } catch { /* ignora */ }
  try {
    const rawVol = localStorage.getItem(VOL_KEY);
    if (rawVol != null) {
      const v = Number(rawVol);
      if (Number.isFinite(v)) volume = Math.min(1, Math.max(0, v / 100));
    }
  } catch { /* ignora */ }

  /* Due basi di rumore, riusate per tutti i suoni:
     - bianco: secco, per il battito delle mani;
     - rosa: morbido, per il brusio della folla. */
  function noiseBank(ctx) {
    let bank = noiseCache.get(ctx);
    if (bank) return bank;
    const sr = ctx.sampleRate;

    const wLen = Math.floor(sr * 1.8);
    const white = ctx.createBuffer(1, wLen, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < wLen; i++) w[i] = Math.random() * 2 - 1;

    const pLen = Math.floor(sr * 1.4);
    const pink = ctx.createBuffer(2, pLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = pink.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < pLen; i++) {
        const x = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + x * 0.0990460;
        b1 = 0.96300 * b1 + x * 0.2965164;
        b2 = 0.57000 * b2 + x * 1.0526913;
        d[i] = Math.tanh((b0 + b1 + b2 + x * 0.1848) * 0.55);
      }
    }

    bank = { white, pink };
    noiseCache.set(ctx, bank);
    return bank;
  }

  function ensureFx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!fx) {
      try { fx = new Ctx(); } catch { fx = null; return null; }
      master = fx.createGain();
      master.gain.value = MAX_GAIN * volume;
      let out = master;
      // Limitatore: alza il volume senza far gracchiare i suoni forti.
      if (fx.createDynamicsCompressor) {
        const comp = fx.createDynamicsCompressor();
        comp.threshold.value = -2.5;
        comp.knee.value = 4;
        comp.ratio.value = 20;
        comp.attack.value = 0.001;
        comp.release.value = 0.1;
        master.connect(comp);
        out = comp;
      }
      out.connect(fx.destination);
    }
    if (fx.state === 'suspended') { try { fx.resume(); } catch { /* ignora */ } }
    return fx;
  }

  function pannerOut(ctx, dest, amount) {
    const g = ctx.createGain();
    if (!ctx.createStereoPanner) {
      g.connect(dest);
      return { input: g, output: g };
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() * 2 - 1) * amount;
    g.connect(pan);
    pan.connect(dest);
    return { input: g, output: pan };
  }

  /* --- mani che battono --- */

  function oneClap(ctx, dest, white, at, vol, fc, decay, rate, cutoff) {
    const src = ctx.createBufferSource();
    src.buffer = white;
    src.playbackRate.value = rate;

    // Taglia i rumori sotto le mani e mette in risalto il "clac".
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = cutoff;
    hp.Q.value = 0.6;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fc;
    bp.Q.value = 0.7 + Math.random() * 0.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.0008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);

    const out = pannerOut(ctx, dest, 0.85);
    src.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(out.input);

    const offset = Math.random() * (white.duration - 0.2);
    src.start(at, offset, decay + 0.02);
    src.stop(at + decay + 0.03);
  }

  function scheduleClaps(ctx, dest, t0, opts) {
    const o = opts || {};
    const duration = o.duration || 3.2;
    const density = o.density == null ? 1 : o.density;
    const people = Math.round(55 * density); // quante persone battono le mani
    const white = noiseBank(ctx).white;

    for (let p = 0; p < people; p++) {
      // Ogni persona ha il suo ritmo, il suo volume e il suo timbro.
      const rate = 2.6 + Math.random() * 1.5; // battiti al secondo
      const start = t0 + Math.pow(Math.random(), 1.6) * 0.30; // entra scaglionata
      const stopAt = t0 + duration * (0.50 + Math.random() * 0.34);
      const far = Math.random() < 0.32; // qualcuno è in fondo alla sala
      const baseVol = (0.55 + Math.random() * 0.45) * (far ? 0.5 : 1);
      const fc = far ? 700 + Math.random() * 900 : 1200 + Math.random() * 2300;
      const cutoff = far ? 300 + Math.random() * 200 : 520 + Math.random() * 260;
      const decay = far ? 0.014 + Math.random() * 0.018 : 0.006 + Math.random() * 0.012;
      const rateSrc = 0.9 + Math.random() * 0.25;
      let at = start;

      while (at < stopAt) {
        // Piccole variazioni di ritmo, come una persona vera.
        at += (1 / rate) * (0.82 + Math.random() * 0.36);
        if (at >= stopAt) break;
        const fade = Math.min(1, (stopAt - at) / 0.22); // ultimi battiti più piano
        const vol = baseVol * fade * (0.85 + Math.random() * 0.3) * 0.9;
        oneClap(ctx, dest, white, at, vol, fc + (Math.random() * 160 - 80), decay * (0.85 + Math.random() * 0.3), rateSrc, cutoff);
        if (Math.random() < 0.12) at += 0.04 + Math.random() * 0.06; // piccola pausa
      }
    }
  }

  /* Brusio della folla: un soffio largo che sale e scende. */
  function scheduleCrowd(ctx, dest, t0, duration, level) {
    const pink = noiseBank(ctx).pink;
    const src = ctx.createBufferSource();
    src.buffer = pink;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.45;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;

    const g = ctx.createGain();
    const L = level || 0.08;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(L, t0 + 0.35);
    g.gain.setValueAtTime(L, t0 + duration * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(dest);
    src.start(t0);
    src.stop(t0 + duration + 0.05);
  }

  /* --- voci del pubblico (formanti delle vocali) --- */

  const VOWELS = [
    [320, 800, 2300],  // u / o
    [450, 900, 2400],  // oh
    [650, 1100, 2500], // ah
    [530, 1700, 2500], // eh / yeah
  ];

  function scheduleVoices(ctx, dest, t0, count) {
    const n = count || 7;
    for (let v = 0; v < n; v++) {
      const at = t0 + Math.random() * 0.55;
      const dur = 1.1 + Math.random() * 1.1;
      const base = 150 + Math.random() * 190; // voce più grave o più acuta
      const vowel = VOWELS[Math.floor(Math.random() * VOWELS.length)];
      const peak = 0.06 + Math.random() * 0.06;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.16);
      g.gain.setValueAtTime(peak, at + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);

      const out = pannerOut(ctx, dest, 0.7);
      g.connect(out.input);

      // Due oscillatori leggermente scordati: effetto coro.
      for (const det of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(base * 0.86, at);
        osc.frequency.linearRampToValueAtTime(base * 1.10, at + dur * 0.35);
        osc.frequency.linearRampToValueAtTime(base * 0.88, at + dur);
        osc.detune.value = det + (Math.random() * 10 - 5);

        const gains = [1, 0.55, 0.22];
        for (let i = 0; i < 3; i++) {
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = vowel[i];
          f.Q.value = 5 + i * 2;
          const fg = ctx.createGain();
          fg.gain.value = gains[i] * 0.6;
          osc.connect(f);
          f.connect(fg);
          fg.connect(g);
        }
        osc.start(at);
        osc.stop(at + dur + 0.05);
      }
    }
  }

  /* --- fischi --- */

  function scheduleWhistles(ctx, dest, t0, count) {
    const n = count || 3;
    for (let i = 0; i < n; i++) {
      const at = t0 + 0.1 + Math.random() * 1.1;
      const dur = 0.45 + Math.random() * 0.5;
      const f0 = 1500 + Math.random() * 700;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, at);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.45, at + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.2, at + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(0.045, at + 0.04);
      g.gain.setValueAtTime(0.045, at + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);

      const out = pannerOut(ctx, dest, 0.8);
      osc.connect(g);
      g.connect(out.input);
      osc.start(at);
      osc.stop(at + dur + 0.05);
    }
  }

  /* --- suoni completi --- */

  function buildApplause(ctx, dest, t0, opts) {
    const o = opts || {};
    const dur = o.duration || 3.4;
    const density = o.density == null ? 1 : o.density;
    scheduleCrowd(ctx, dest, t0, dur + 0.4, 0.03 * density);
    scheduleClaps(ctx, dest, t0, { duration: dur, density });
  }

  function buildCheer(ctx, dest, t0, opts) {
    const o = opts || {};
    const dur = o.duration || 3.0;
    scheduleCrowd(ctx, dest, t0, dur + 0.4, 0.032);
    scheduleClaps(ctx, dest, t0, { duration: dur, density: 1 });
    scheduleVoices(ctx, dest, t0 + 0.05, 7);
    scheduleWhistles(ctx, dest, t0 + 0.1, 3);
  }

  function playApplause() {
    if (!enabled) return;
    const ctx = ensureFx();
    if (!ctx) return;
    buildApplause(ctx, master, ctx.currentTime + 0.02);
  }

  function playCheer() {
    if (!enabled) return;
    const ctx = ensureFx();
    if (!ctx) return;
    buildCheer(ctx, master, ctx.currentTime + 0.02);
  }

  // Utile per le prove: si possono disegnare i suoni anche fuori dal palco.
  window.fdcFx = { playApplause, playCheer, buildApplause, buildCheer, setVolume };

  function applyVolume() {
    if (master) master.gain.value = MAX_GAIN * volume;
  }

  function paintVol() {
    if (!volRange) return;
    const pct = Math.round(volume * 100);
    volRange.value = String(pct);
    volRange.style.setProperty('--p', pct + '%');
    volRange.disabled = !enabled;
    if (volVal) volVal.textContent = pct + '%';
  }

  /** Cambia il volume di applausi e tifo (0..100) e lo ricorda nel browser. */
  function setVolume(percent) {
    const p = Number(percent);
    if (!Number.isFinite(p)) return;
    volume = Math.min(100, Math.max(0, p)) / 100;
    applyVolume();
    paintVol();
    try { localStorage.setItem(VOL_KEY, String(Math.round(volume * 100))); } catch { /* ignora */ }
  }

  function paintBtn() {
    if (!btn) return;
    btn.textContent = enabled ? 'Applausi: sì' : 'Applausi: no';
    btn.setAttribute('aria-pressed', String(enabled));
    paintVol();
  }

  function init() {
    if (byId('fxBtn')) return;

    btn = document.createElement('button');
    btn.id = 'fxBtn';
    btn.type = 'button';
    btn.className = 'mini-btn fx-btn';
    btn.title = 'Applausi a fine esibizione e tifo per la media alta';

    const ctrl = document.createElement('div');
    ctrl.className = 'fx-ctrl';
    ctrl.appendChild(btn);

    const vol = document.createElement('label');
    vol.className = 'fx-vol';
    vol.title = 'Volume di applausi e tifo';
    vol.innerHTML = `
      <input id="fxVol" class="fx-vol-range" type="range" min="0" max="100" step="5" aria-label="Volume di applausi e tifo">
      <span id="fxVolVal" class="fx-vol-val">100%</span>`;
    ctrl.appendChild(vol);

    const pills = byId('scenePills');
    if (pills && pills.parentNode) pills.parentNode.appendChild(ctrl);
    volRange = byId('fxVol');
    volVal = byId('fxVolVal');
    if (volRange) volRange.addEventListener('input', () => setVolume(volRange.value));
    paintBtn();

    btn.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem(FX_KEY, enabled ? '1' : '0'); } catch { /* ignora */ }
      paintBtn();
    });

    // Il suono del browser si accende solo dopo un tocco o un clic.
    document.addEventListener('pointerdown', () => { ensureFx(); }, { passive: true });

    const audioEl = byId('audio');
    if (audioEl) audioEl.addEventListener('ended', playApplause);

    // Tifo quando la giuria chiude con una media alta.
    const baseRender = renderJury;
    renderJury = function () {
      baseRender();
      const s = state.serverState;
      const t = s && !s.open ? s.lastTally : null;
      if (t && t.id !== lastCheerId && t.count >= 3 && t.avg >= 8) {
        lastCheerId = t.id;
        playCheer();
      }
      if (s && s.open) lastCheerId = null;
    };
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
  else init();
})();
