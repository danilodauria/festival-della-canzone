'use strict';

/* ==================================================================
   Festival della Canzone — applausi e tifo.
   Suoni creati dal browser (nessun file e nessun diritto d'autore):
   - applausi a fine esibizione;
   - tifo quando la giuria dà una media alta (8 o più, con 3 voti).
   Il pulsante «Applausi: sì/no» li accende o li spegne.
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);
  const FX_KEY = 'fdc_applausi_v1';

  let enabled = true;
  let fx = null;
  let noise = null;
  let btn = null;
  let lastCheerId = null;

  try { enabled = localStorage.getItem(FX_KEY) !== '0'; } catch { /* ignora */ }

  function ensureFx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!fx) {
      try { fx = new Ctx(); } catch { fx = null; return null; }
      // Rumore bianco di base, riusato per ogni battito di mani.
      const len = Math.floor(fx.sampleRate * 0.25);
      noise = fx.createBuffer(1, len, fx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (fx.state === 'suspended') { try { fx.resume(); } catch { /* ignora */ } }
    return fx;
  }

  /* Una manciata di applausi: tanti battiti di mani brevi in fila. */
  function playApplause() {
    if (!enabled) return;
    const ctx = ensureFx();
    if (!ctx || !noise) return;
    const t0 = ctx.currentTime + 0.02;
    const dur = 2.8;
    const claps = 70;
    for (let i = 0; i < claps; i++) {
      const at = t0 + Math.random() * dur;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.playbackRate.value = 0.8 + Math.random() * 0.6;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 1700;
      bp.Q.value = 0.9;
      const g = ctx.createGain();
      const vol = 0.05 + Math.random() * 0.07;
      const decay = 0.025 + Math.random() * 0.04;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(at, Math.random() * 0.12, decay + 0.02);
    }
  }

  /* Tifo: un «oooh» del pubblico che sale e cala. */
  function playCheer() {
    if (!enabled) return;
    const ctx = ensureFx();
    if (!ctx || !noise) return;
    const t0 = ctx.currentTime + 0.02;
    const dur = 1.8;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(420, t0);
    bp.frequency.linearRampToValueAtTime(1500, t0 + dur * 0.45);
    bp.frequency.linearRampToValueAtTime(600, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.11, t0 + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.08, t0 + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  function paintBtn() {
    if (!btn) return;
    btn.textContent = enabled ? 'Applausi: sì' : 'Applausi: no';
    btn.setAttribute('aria-pressed', String(enabled));
  }

  function init() {
    if (byId('fxBtn')) return;

    btn = document.createElement('button');
    btn.id = 'fxBtn';
    btn.type = 'button';
    btn.className = 'mini-btn fx-btn';
    btn.title = 'Applausi a fine esibizione e tifo per la media alta';
    const pills = byId('scenePills');
    if (pills && pills.parentNode) pills.parentNode.appendChild(btn);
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
