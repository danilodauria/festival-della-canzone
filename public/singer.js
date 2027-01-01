'use strict';

/* ==================================================================
   Festival della Canzone — il cantante canta e si muove.
   - Muove il corpo a tempo con la musica (battito e oscillazione).
   - Apre e chiude la bocca in sincronia con la voce della canzone:
     legge le frequenze della voce dall'analizzatore audio del palco.
   ================================================================== */

(function () {
  const canvas = document.getElementById('mouthOverlay');
  const singer = document.getElementById('singer');
  if (!canvas || !singer) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  /* Riquadro della bocca in ogni ritratto (frazioni dell'immagine 440x592):
     centro x/y e larghezza/altezza a bocca aperta, misurate sulle foto. */
  const MOUTHS = {
    luna:  { x: 0.517, y: 0.416, w: 0.215, h: 0.062, lip: '#b8504c', lipDark: '#8c3634' },
    marco: { x: 0.514, y: 0.377, w: 0.200, h: 0.062, lip: '#a2584a', lipDark: '#7a3a31' },
    aisha: { x: 0.542, y: 0.351, w: 0.228, h: 0.066, lip: '#9c4843', lipDark: '#722e2b' },
    nino:  { x: 0.524, y: 0.417, w: 0.200, h: 0.048, lip: '#ad6557', lipDark: '#804035' },
    sofia: { x: 0.502, y: 0.404, w: 0.195, h: 0.062, lip: '#b2564f', lipDark: '#853633' },
    diego: { x: 0.500, y: 0.464, w: 0.205, h: 0.066, lip: '#a05a4a', lipDark: '#7a3c32' },
    yuki:  { x: 0.489, y: 0.435, w: 0.200, h: 0.062, lip: '#b05056', lipDark: '#84363c' },
    zoe:   { x: 0.498, y: 0.483, w: 0.205, h: 0.066, lip: '#8e4a44', lipDark: '#66302c' },
  };

  let mouthBox = MOUTHS.luna;

  /* La foto è ritagliata con object-fit: cover e object-position: 50% 22%:
     la bocca si posiziona con la stessa proporzione, così resta sul viso. */
  function placeMouth() {
    const id = (typeof state !== 'undefined' && state.avatar) ? state.avatar.id : '';
    const m = MOUTHS[id] || MOUTHS.luna;
    mouthBox = m;
    const img = document.getElementById('avatarImg');
    const frame = canvas.parentElement;
    if (!img || !frame) return;
    const fw = frame.clientWidth;
    const fh = frame.clientHeight;
    if (!fw || !fh) return;
    const nw = img.naturalWidth || 440;
    const nh = img.naturalHeight || 592;
    const scale = Math.max(fw / nw, fh / nh);
    const dispW = nw * scale;
    const dispH = nh * scale;
    const offX = (fw - dispW) * 0.5;
    const offY = (fh - dispH) * 0.22;
    const left = offX + (m.x - m.w / 2) * dispW;
    const top = offY + (m.y - m.h / 2) * dispH;
    canvas.style.left = ((left / fw) * 100).toFixed(2) + '%';
    canvas.style.top = ((top / fh) * 100).toFixed(2) + '%';
    canvas.style.width = ((m.w * dispW / fw) * 100).toFixed(2) + '%';
    canvas.style.height = ((m.h * dispH / fh) * 100).toFixed(2) + '%';
  }

  function drawMouth(m, open) {
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (open < 0.035) {
      canvas.style.opacity = '0';
      return;
    }
    canvas.style.opacity = String(Math.min(1, 0.4 + open * 1.5));

    const cx = W / 2;
    const cy = H / 2;
    // Bocca proporzionata al viso: un po' più piccola, sembra del personaggio.
    const rx = W * (0.33 + 0.04 * open);
    const ry = H * (0.08 + 0.28 * open);

    // Labbra (bordo esterno).
    ctx.fillStyle = m.lip;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.05, ry + H * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();

    // Interno della bocca.
    const innerRx = rx * 0.9;
    const innerRy = Math.max(1, ry * 0.86);
    ctx.fillStyle = '#2c0a10';
    ctx.beginPath();
    ctx.ellipse(cx, cy, innerRx, innerRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Denti in alto e lingua in basso, ritagliati dentro la bocca.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, innerRx, innerRy, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#f6f0e4';
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry * 0.92, rx * 0.72, Math.max(2, ry * 0.50), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9575d';
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.95, rx * 0.55, Math.max(2, ry * 0.45), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* Quanto è forte la voce (frequenze medie, circa 250–3400 Hz) in questo istante. */
  function voiceLevel() {
    if (typeof analyser === 'undefined' || !analyser) return 0;
    if (typeof freqData === 'undefined' || !freqData) return 0;
    try {
      analyser.getByteFrequencyData(freqData);
    } catch {
      return 0;
    }
    const sr = (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.sampleRate) || 44100;
    const hz = (sr / 2) / freqData.length;
    const from = Math.max(1, Math.floor(250 / hz));
    const to = Math.min(freqData.length - 2, Math.ceil(3400 / hz));
    let sum = 0;
    let n = 0;
    let peak = 0;
    for (let i = from; i <= to; i++) {
      const v = freqData[i];
      sum += v;
      if (v > peak) peak = v;
      n++;
    }
    const avg = n ? sum / n / 255 : 0;
    const mix = avg * 0.72 + (peak / 255) * 0.28;
    return Math.min(1, Math.max(0, (mix - 0.05) * 2.0));
  }

  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let raf = 0;
  let open = 0;
  let running = false;

  function loop(now) {
    if (!running) return;
    if (typeof audio !== 'undefined' && audio.paused) {
      stop();
      return;
    }
    const t = now || performance.now();
    const lvl = voiceLevel();

    // Apertura della bocca: si apre in fretta e si richiude più piano.
    const wobble = 0.72 + 0.28 * Math.sin(t * 0.011) * Math.sin(t * 0.0041 + 1.3);
    const target = Math.min(1, lvl * 1.2 * wobble + (lvl > 0.4 ? 0.1 : 0));
    if (target > open) open += (target - open) * 0.5;
    else open += (target - open) * 0.24;
    drawMouth(mouthBox, open);

    // Corpo: rimbalzo sul battito e oscillazione lenta a tempo.
    if (!reduceMotion && typeof stage !== 'undefined') {
      const bass = Number(stage.style.getPropertyValue('--lvl')) || 0;
      const beat = Math.sin(t * 0.0056);
      const sway = Math.sin(t * 0.0021 + 0.4);
      const dy = -(bass * 9 + Math.max(0, beat) * 2.4);
      const rot = sway * (0.9 + bass * 1.4);
      const sc = 1 + bass * 0.02;
      singer.style.transform = `translateX(-50%) translateY(${dy.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    }

    raf = requestAnimationFrame(loop);
  }

  function start() {
    placeMouth();
    if (running) return;
    running = true;
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    open = 0;
    canvas.style.opacity = '0';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    singer.style.transform = '';
  }

  singer.classList.add('live-move');
  placeMouth();
  window.addEventListener('resize', placeMouth);
  window.addEventListener('orientationchange', () => setTimeout(placeMouth, 150));
  const avatarImg = document.getElementById('avatarImg');
  if (avatarImg) avatarImg.addEventListener('load', placeMouth);

  audio.addEventListener('play', start);
  audio.addEventListener('pause', stop);
  audio.addEventListener('ended', stop);

  // Quando cambia il cantante si sposta la bocca sul suo ritratto.
  const baseApplyAvatar = applyAvatar;
  applyAvatar = function () {
    baseApplyAvatar();
    placeMouth();
  };

  const baseResetPlayerUi = resetPlayerUi;
  resetPlayerUi = function () {
    baseResetPlayerUi();
    stop();
  };
})();
