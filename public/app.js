'use strict';

/* ==================================================================
   Festival della Canzone — palco (procedura guidata + giuria)
   ================================================================== */

const AVATARS = [
  {
    id: 'luna',
    name: 'Luna Vale',
    genre: 'Pop',
    bio: 'Voce luminosa, energia da stadio.',
    img: 'img/avatar-luna.webp',
  },
  {
    id: 'marco',
    name: 'Marco Ferro',
    genre: 'Rock',
    bio: 'Chitarra, grinta e cuore.',
    img: 'img/avatar-marco.webp',
  },
  {
    id: 'aisha',
    name: 'Aisha Moon',
    genre: 'R&B / Soul',
    bio: 'Soul caldo, ritmo e classe.',
    img: 'img/avatar-aisha.webp',
  },
  {
    id: 'nino',
    name: 'Nino Riva',
    genre: 'Melodia',
    bio: "Voce d'altri tempi, eleganza e stile.",
    img: 'img/avatar-nino.webp',
  },
];

const SCENES = [
  {
    id: 'arena',
    name: 'Arena',
    mood: 'Stadio · luci ambrate',
    img: 'img/scene-arena.webp',
    accent: '#f6b352',
    accent2: '#ff7a3c',
  },
  {
    id: 'neon',
    name: 'Neon Club',
    mood: 'Club · luci al neon',
    img: 'img/scene-neon.webp',
    accent: '#ff4fd8',
    accent2: '#3ee6ff',
  },
  {
    id: 'opera',
    name: "Teatro dell'Opera",
    mood: 'Teatro · velluto rosso',
    img: 'img/scene-opera.webp',
    accent: '#ffd27a',
    accent2: '#e0483e',
  },
  {
    id: 'tramonto',
    name: 'Festival al Tramonto',
    mood: 'Prato · luce dorata',
    img: 'img/scene-tramonto.webp',
    accent: '#ff9d5c',
    accent2: '#ff4f8a',
  },
];

const DEMO_TRACK = {
  name: 'Luci sul palco (brano di prova)',
  src: 'audio/demo-palco.wav',
  key: 'demo',
};

const STEP_COUNT = 5;

const state = {
  step: 1,
  avatar: AVATARS[0],
  scene: SCENES[0],
  track: null,
  objectUrl: null,
  // giuria
  room: null,
  perfId: null,
  serverState: null,
  sse: null,
  remoteBase: null,
  remoteUrl: '',
};

/* --- Memoria delle scelte: riprende la partita dopo una ricarica --- */

const STORE_KEY = 'fdc_palco_v1';
let ready = false;

function savePalco() {
  if (!ready) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      step: state.step,
      avatarId: state.avatar ? state.avatar.id : null,
      sceneId: state.scene ? state.scene.id : null,
      track: state.track ? { key: state.track.key, name: state.track.name } : null,
      room: state.room ? { code: state.room.code, hostKey: state.room.hostKey } : null,
      perfId: state.perfId,
    }));
  } catch { /* memoria locale non disponibile: si gioca lo stesso */ }
}

function loadPalco() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

const $ = (id) => document.getElementById(id);

const stage = $('stage');
const audio = $('audio');

function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmtAvg(value) {
  if (value == null) return '–';
  return Number(value).toFixed(1).replace('.', ',');
}

/* ------------------------------------------------------------------
   Passo 1 · cantanti
   ------------------------------------------------------------------ */

function renderAvatars() {
  const grid = $('avatarGrid');
  grid.innerHTML = '';
  for (const a of AVATARS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card avatar-card';
    card.dataset.id = a.id;
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML = `
      <img src="${a.img}" alt="${esc(a.name)}">
      <span class="card-meta">
        <span class="card-genre">${esc(a.genre)}</span>
        <strong>${esc(a.name)}</strong>
        <small>${esc(a.bio)}</small>
      </span>`;
    card.addEventListener('click', () => {
      state.avatar = a;
      syncSelection();
    });
    grid.appendChild(card);
  }
}

/* ------------------------------------------------------------------
   Passo 2 · scenografie
   ------------------------------------------------------------------ */

function renderScenes() {
  const grid = $('sceneGrid');
  grid.innerHTML = '';
  for (const s of SCENES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card scene-card';
    card.dataset.id = s.id;
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML = `
      <img src="${s.img}" alt="Scenografia ${esc(s.name)}">
      <span class="card-meta">
        <strong>${esc(s.name)}</strong>
        <small>${esc(s.mood)}</small>
      </span>`;
    card.addEventListener('click', () => {
      state.scene = s;
      syncSelection();
    });
    grid.appendChild(card);
  }
}

function renderPills() {
  const wrap = $('scenePills');
  wrap.innerHTML = '';
  for (const s of SCENES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill';
    btn.dataset.id = s.id;
    btn.innerHTML = `<span class="dot" style="background:${s.accent}"></span>${esc(s.name)}`;
    btn.addEventListener('click', () => {
      if (state.scene.id === s.id) return;
      state.scene = s;
      applyScene();
      syncSelection();
    });
    wrap.appendChild(btn);
  }
}

/* ------------------------------------------------------------------
   Passo 3 · canzone
   ------------------------------------------------------------------ */

const trackStatus = $('trackStatus');

function pickTrack(track) {
  state.track = track;
  $('demoBtn').classList.toggle('selected', track.key === 'demo');
  document.querySelector('.track-pick').classList.toggle('selected', track.key === 'file');
  syncSelection();
}

$('demoBtn').addEventListener('click', () => pickTrack(DEMO_TRACK));

$('songInput').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name)) {
    trackStatus.textContent = 'Questo file non sembra audio. Scegli un MP3, WAV, M4A o OGG.';
    trackStatus.classList.add('error');
    return;
  }
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  pickTrack({ name: file.name, src: state.objectUrl, key: 'file' });
});

/* ------------------------------------------------------------------
   Stato delle scelte (card, riepilogo, pulsanti)
   ------------------------------------------------------------------ */

function syncSelection() {
  document.querySelectorAll('.avatar-card').forEach((c) => {
    const on = c.dataset.id === state.avatar.id;
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('.scene-card').forEach((c) => {
    const on = c.dataset.id === state.scene.id;
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
  if (state.track) {
    trackStatus.classList.remove('error');
    trackStatus.textContent = `In programma: ${state.track.name}`;
  } else if (!trackStatus.classList.contains('error')) {
    trackStatus.textContent = 'Scegli il brano di prova oppure carica un tuo file audio.';
  }
  updateFooter();
  savePalco();
}

/* ------------------------------------------------------------------
   Procedura guidata
   ------------------------------------------------------------------ */

function canEnter(step) {
  if (step <= 1) return true;
  if (step === 2) return Boolean(state.avatar);
  if (step === 3) return Boolean(state.scene);
  if (step === 4) return Boolean(state.track);
  if (step === 5) return Boolean(state.track);
  return false;
}

function updateStepper() {
  document.querySelectorAll('#stepper button').forEach((btn) => {
    const n = Number(btn.dataset.step);
    btn.classList.toggle('active', n === state.step);
    btn.classList.toggle('done', n < state.step);
    btn.disabled = !canEnter(n);
    if (n === state.step) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  });
}

function updateFooter() {
  const back = $('backBtn');
  const next = $('nextBtn');
  const summary = $('summary');

  back.hidden = state.step === 1;
  back.textContent = state.step === 5 ? '← Torna al palco' : '← Indietro';

  const parts = [];
  if (state.avatar) parts.push(`<b>${esc(state.avatar.name)}</b>`);
  if (state.scene) parts.push(`<b>${esc(state.scene.name)}</b>`);
  if (state.track) parts.push(`<b>${esc(state.track.name)}</b>`);
  summary.innerHTML = parts.join(' <i aria-hidden="true">·</i> ') || 'Scegli cantante, palco e canzone';

  const labels = {
    1: 'Avanti: il palco →',
    2: 'Avanti: la canzone →',
    3: "Avanti: l'esibizione →",
    4: 'Apri le votazioni →',
    5: 'Nuova esibizione →',
  };
  next.textContent = labels[state.step] || 'Avanti →';
  next.disabled = !canEnter(state.step + (state.step < 5 ? 1 : 0)) && state.step < 5;
  if (state.step === 5) next.disabled = false;
}

function goToStep(n) {
  if (n < 1 || n > STEP_COUNT || !canEnter(n)) return;
  if (state.step === 4 && n !== 4) audio.pause();

  state.step = n;
  document.querySelectorAll('.panel').forEach((p) => {
    p.classList.toggle('active', Number(p.dataset.panel) === n);
  });
  updateStepper();
  updateFooter();
  savePalco();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

  if (n === 4) prepareStage();
  if (n === 5) enterJury();
}

$('backBtn').addEventListener('click', () => {
  if (state.step > 1) goToStep(state.step - 1);
});

$('nextBtn').addEventListener('click', () => {
  if (state.step < 5) {
    goToStep(state.step + 1);
  } else {
    newPerformance();
  }
});

document.querySelectorAll('#stepper button').forEach((btn) => {
  btn.addEventListener('click', () => goToStep(Number(btn.dataset.step)));
});

function newPerformance() {
  // Torna all'inizio per un nuovo cantante, tenendo sala e classifica.
  state.track = null;
  state.perfId = null;
  state.objectUrl = null;
  $('songInput').value = '';
  $('demoBtn').classList.remove('selected');
  document.querySelector('.track-pick').classList.remove('selected');
  trackStatus.classList.remove('error');
  trackStatus.textContent = 'Scegli il brano di prova oppure carica un tuo file audio.';
  syncSelection();
  goToStep(1);
}

/* ------------------------------------------------------------------
   Passo 4 · palco
   ------------------------------------------------------------------ */

const layers = [$('sceneA'), $('sceneB')];
let frontIdx = -1;

function showSceneImage(animate = true) {
  if (frontIdx === -1) {
    layers[0].src = state.scene.img;
    layers[0].dataset.id = state.scene.id;
    layers[0].classList.add('active');
    frontIdx = 0;
    return;
  }
  const front = layers[frontIdx];
  if (front.dataset.id === state.scene.id) return;
  if (!animate) {
    layers.forEach((l) => l.classList.remove('active'));
    front.src = state.scene.img;
    front.dataset.id = state.scene.id;
    front.classList.add('active');
    return;
  }
  const nextIdx = frontIdx === 0 ? 1 : 0;
  const back = layers[nextIdx];
  back.dataset.id = state.scene.id;
  const swap = () => {
    back.classList.add('active');
    front.classList.remove('active');
    frontIdx = nextIdx;
  };
  back.onload = () => requestAnimationFrame(swap);
  back.src = state.scene.img;
}

function applyScene(animate = true) {
  stage.style.setProperty('--acc', state.scene.accent);
  stage.style.setProperty('--acc2', state.scene.accent2);
  stage.dataset.scene = state.scene.id;
  showSceneImage(animate);
  $('showScene').textContent = state.scene.name;
  document.querySelectorAll('.pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.id === state.scene.id);
  });
}

function applyAvatar() {
  $('avatarImg').src = state.avatar.img;
  $('avatarImg').alt = state.avatar.name;
  $('tagAvatar').textContent = state.avatar.name;
  $('showAvatar').textContent = state.avatar.name;
}

function resetPlayerUi() {
  stage.classList.remove('playing');
  $('playBtn').classList.remove('playing');
  $('playBtn').setAttribute('aria-label', 'Play');
  $('overlayPlay').setAttribute('aria-label', "Avvia l'esibizione");
  $('stageHint').textContent = 'Premi play e il palco si accende';
  $('curTime').textContent = '0:00';
  $('durTime').textContent = '0:00';
  $('seek').value = 0;
  $('seek').style.setProperty('--p', '0%');
  stage.style.setProperty('--lvl', '0');
  bars.forEach((b) => { b.style.height = '3%'; });
}

function prepareStage() {
  if (!state.track) return;
  audio.pause();
  applyAvatar();
  applyScene(false);
  resetPlayerUi();
  audio.src = state.track.src;
  audio.load();
  $('trackName').textContent = state.track.name;
}

/* --- equalizzatore --- */

const EQ_BARS = 56;
const eq = $('eq');
const bars = [];
for (let i = 0; i < EQ_BARS; i++) {
  const bar = document.createElement('i');
  eq.appendChild(bar);
  bars.push(bar);
}

/* --- grafo audio --- */

let audioCtx = null;
let analyser = null;
let freqData = null;
let rafId = 0;

function ensureAudioGraph() {
  if (audioCtx) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audioCtx = new Ctx();
  const source = audioCtx.createMediaElementSource(audio);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.78;
  source.connect(analyser);
  analyser.connect(audioCtx.destination);
  freqData = new Uint8Array(analyser.frequencyBinCount);
}

function frame() {
  if (!analyser || audio.paused) return;
  analyser.getByteFrequencyData(freqData);

  let bass = 0;
  for (let i = 1; i < 9; i++) bass += freqData[i];
  bass = bass / 8 / 255;
  stage.style.setProperty('--lvl', Math.min(1, bass * 1.35).toFixed(2));

  const usable = Math.floor(freqData.length * 0.72);
  for (let i = 0; i < EQ_BARS; i++) {
    const bin = 1 + Math.floor((i / EQ_BARS) * usable);
    const v = freqData[bin] / 255;
    const arc = 0.45 + 0.55 * Math.sin((i / (EQ_BARS - 1)) * Math.PI);
    const h = 3 + v * v * 97 * arc;
    bars[i].style.height = h.toFixed(1) + '%';
  }
  rafId = requestAnimationFrame(frame);
}

function stopVisuals() {
  cancelAnimationFrame(rafId);
  stage.style.setProperty('--lvl', '0');
  bars.forEach((b) => { b.style.height = '3%'; });
}

/* --- play / pausa --- */

function play() {
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  const p = audio.play();
  if (p && p.catch) {
    p.catch((err) => {
      if (err && err.name === 'NotAllowedError') {
        $('stageHint').textContent = "Tocca di nuovo play per avviare l'audio";
      }
    });
  }
}

function togglePlay() {
  if (audio.paused) {
    if (!state.track) return;
    if (audio.ended || (audio.duration && audio.currentTime >= audio.duration - 0.05)) {
      audio.currentTime = 0;
    }
    ensureAudioGraph();
    play();
  } else {
    audio.pause();
  }
}

$('playBtn').addEventListener('click', togglePlay);
$('overlayPlay').addEventListener('click', togglePlay);

audio.addEventListener('play', () => {
  stage.classList.add('playing');
  $('playBtn').classList.add('playing');
  $('playBtn').setAttribute('aria-label', 'Pausa');
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(frame);
});

audio.addEventListener('pause', () => {
  stage.classList.remove('playing');
  $('playBtn').classList.remove('playing');
  $('playBtn').setAttribute('aria-label', 'Play');
  stopVisuals();
});

audio.addEventListener('ended', () => {
  stage.classList.remove('playing');
  $('playBtn').classList.remove('playing');
  $('playBtn').setAttribute('aria-label', 'Ripeti');
  $('overlayPlay').setAttribute('aria-label', "Ripeti l'esibizione");
  $('stageHint').textContent = 'Fine esibizione — premi play per ripetere';
  stopVisuals();
});

/* --- tempo e avanzamento --- */

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

audio.addEventListener('loadedmetadata', () => {
  $('durTime').textContent = fmtTime(audio.duration);
});

audio.addEventListener('timeupdate', () => {
  $('curTime').textContent = fmtTime(audio.currentTime);
  if (audio.duration && isFinite(audio.duration)) {
    const pct = Math.min(100, (audio.currentTime / audio.duration) * 100);
    $('seek').value = pct;
    $('seek').style.setProperty('--p', pct + '%');
  }
});

$('seek').addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  $('seek').style.setProperty('--p', pct + '%');
  if (audio.duration && isFinite(audio.duration)) {
    audio.currentTime = (pct / 100) * audio.duration;
  }
});

document.addEventListener('keydown', (e) => {
  if (state.step !== 4) return;
  if (e.code === 'Space' && (e.target === document.body || e.target === document.documentElement)) {
    e.preventDefault();
    togglePlay();
  }
});

/* ------------------------------------------------------------------
   Passo 5 · giuria (QR + voti in tempo reale + classifica)
   ------------------------------------------------------------------ */

async function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
}

/** Indirizzo da mettere nel QR: se il palco gira in locale, usa l'IP del Wi-Fi. */
async function computeRemoteBase() {
  const host = location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  if (!isLocal) {
    return new URL('./', location.href).href;
  }
  try {
    const res = await fetch('api/network');
    if (res.ok) {
      const net = await res.json();
      const ip = (net.addresses || [])[0];
      if (ip) return `http://${ip}:${net.port}/`;
    }
  } catch { /* senza rete: si resta su localhost */ }
  return new URL('./', location.href).href;
}

function qrSvg(text) {
  if (typeof window.qrcode !== 'function') {
    return '<span class="qr-fallback">QR non disponibile</span>';
  }
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const size = count + quiet * 2;
  let path = '';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR per votare"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#0a0812"/></svg>`;
}

function renderQr() {
  if (!state.room) return;
  state.remoteUrl = `${state.remoteBase || new URL('./', location.href).href}remote.html?room=${state.room.code}`;
  $('qrBox').innerHTML = qrSvg(state.remoteUrl);
  $('roomCode').textContent = state.room.code;
  $('remoteUrl').textContent = state.remoteUrl;
}

$('copyLink').addEventListener('click', async () => {
  if (!state.remoteUrl) return;
  const btn = $('copyLink');
  try {
    await navigator.clipboard.writeText(state.remoteUrl);
    btn.textContent = 'Copiato ✓';
  } catch {
    btn.textContent = 'Copia non riuscita';
  }
  setTimeout(() => { btn.textContent = 'Copia link'; }, 1800);
});

function currentPerfContestant() {
  return {
    name: state.avatar ? state.avatar.name : 'Cantante',
    genre: state.avatar ? state.avatar.genre : '',
    scene: state.scene ? state.scene.name : '',
    song: state.track ? state.track.name : '',
  };
}

function connectSse() {
  if (!state.room) return;
  if (state.sse) {
    state.sse.close();
    state.sse = null;
  }
  const es = new EventSource(`api/rooms/${state.room.code}/events`);
  state.sse = es;
  es.onopen = () => {
    $('juryMsg').textContent = '';
  };
  es.onmessage = (ev) => {
    try {
      state.serverState = JSON.parse(ev.data);
      renderJury();
    } catch { /* messaggio non valido: ignora */ }
  };
  es.onerror = () => {
    // EventSource riprova da solo; avvisiamo solo se il problema resta
    if (state.step === 5) {
      $('juryMsg').textContent = 'Connessione in tempo reale interrotta, riprovo…';
    }
  };
}

async function enterJury() {
  audio.pause();
  const msg = $('juryMsg');
  msg.textContent = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!state.remoteBase) state.remoteBase = await computeRemoteBase();

      if (!state.room) {
        const res = await fetch('api/rooms', { method: 'POST' });
        if (!res.ok) throw new Error('room');
        state.room = await res.json();
        renderQr();
        savePalco();
      }
      renderQr();

      if (state.perfId == null) {
        const res = await postJson(`api/rooms/${state.room.code}/open`, {
          hostKey: state.room.hostKey,
          contestant: currentPerfContestant(),
        });
        if (!res.ok) throw new Error('open');
        state.serverState = await res.json();
        state.perfId = state.serverState.sessionId;
        savePalco();
        connectSse();
      } else if (!state.sse) {
        connectSse();
      }

      renderJury();
      return;
    } catch (err) {
      // La stanza potrebbe essere scaduta (server riavviato): si ricrea.
      if (state.sse) { state.sse.close(); state.sse = null; }
      state.room = null;
      state.perfId = null;
      state.serverState = null;
      savePalco();
    }
  }

  msg.textContent = 'Non riesco a collegarmi al server delle votazioni. Il palco funziona lo stesso: riprova tra poco.';
  renderJury();
}

function renderJury() {
  const s = state.serverState;
  const live = $('liveDot');
  const label = $('sessionLabel');
  const contestantEl = $('juryContestant');
  const songEl = $('jurySong');
  const countEl = $('voteCount');
  const avgEl = $('voteAvg');
  const distEl = $('dist');
  const resultEl = $('juryResult');
  const closeBtn = $('closeVoteBtn');

  const open = Boolean(s && s.open);
  live.classList.toggle('on', open);
  label.textContent = open ? 'Votazioni aperte' : (s && s.lastTally ? 'Votazioni chiuse' : 'In attesa');

  const shown = open && s ? s.contestant : (s && s.lastTally ? s.lastTally : null);
  contestantEl.textContent = shown ? shown.name : (state.avatar ? state.avatar.name : '—');
  songEl.textContent = shown ? [shown.song, shown.genre].filter(Boolean).join(' · ') : '';

  const dist = s ? (open ? s.dist : (s.lastTally ? s.lastTally.dist : Array(10).fill(0))) : Array(10).fill(0);
  const count = s ? (open ? s.count : (s.lastTally ? s.lastTally.count : 0)) : 0;
  const avg = s ? (open ? s.avg : (s.lastTally ? s.lastTally.avg : null)) : null;

  countEl.textContent = String(count);
  avgEl.textContent = count ? fmtAvg(avg) : '–';

  // Barre della distribuzione dei voti (da 1 a 10)
  const max = Math.max(1, ...dist);
  distEl.innerHTML = dist.map((n, i) => {
    const h = n ? Math.max(6, Math.round((n / max) * 100)) : 2;
    return `<span class="dist-col" title="Voto ${i + 1}: ${n}"><i style="height:${h}%" class="${n ? '' : 'zero'}"></i><em>${i + 1}</em></span>`;
  }).join('');

  if (s && !open && s.lastTally && s.lastTally.count > 0) {
    resultEl.hidden = false;
    resultEl.innerHTML = `<b>${esc(s.lastTally.name)}</b> entra in classifica con media <b>${fmtAvg(s.lastTally.avg)}</b> · ${s.lastTally.count} ${s.lastTally.count === 1 ? 'voto' : 'voti'}`;
  } else if (s && !open && s.lastTally && s.lastTally.count === 0) {
    resultEl.hidden = false;
    resultEl.textContent = 'Nessun voto ricevuto per questa esibizione.';
  } else {
    resultEl.hidden = true;
    resultEl.textContent = '';
  }

  closeBtn.disabled = !open;
  closeBtn.textContent = open ? 'Chiudi votazioni' : (s && s.lastTally ? 'Votazioni chiuse' : 'Chiudi votazioni');

  // Classifica
  const rankingEl = $('ranking');
  const ranking = s ? s.ranking : [];
  if (!ranking.length) {
    rankingEl.innerHTML = '<li class="rank-empty">Nessuna esibizione votata. Chiudi le votazioni per entrare in classifica.</li>';
  } else {
    rankingEl.innerHTML = ranking.map((r, i) => `
      <li class="rank-item">
        <span class="rank-pos">${i + 1}</span>
        <span class="rank-info">
          <strong>${esc(r.name)}</strong>
          <small>${esc(r.song || 'Esibizione')} · ${r.count} ${r.count === 1 ? 'voto' : 'voti'}</small>
        </span>
        <span class="rank-score">${fmtAvg(r.avg)}</span>
      </li>`).join('');
  }
}

$('closeVoteBtn').addEventListener('click', async () => {
  if (!state.room || !state.serverState || !state.serverState.open) return;
  const btn = $('closeVoteBtn');
  btn.disabled = true;
  try {
    const res = await postJson(`api/rooms/${state.room.code}/close`, { hostKey: state.room.hostKey });
    if (!res.ok) throw new Error('close');
    state.serverState = await res.json();
    renderJury();
  } catch {
    $('juryMsg').textContent = 'Non riesco a chiudere le votazioni. Controlla la connessione.';
    btn.disabled = false;
  }
});

$('resetRankBtn').addEventListener('click', async () => {
  if (!state.room) return;
  if (!window.confirm('Azzerare la classifica del festival? I voti già registrati non si possono recuperare.')) return;
  try {
    const res = await postJson(`api/rooms/${state.room.code}/reset`, { hostKey: state.room.hostKey });
    if (!res.ok) throw new Error('reset');
    state.serverState = await res.json();
    renderJury();
  } catch {
    $('juryMsg').textContent = 'Non riesco ad azzerare il festival. Controlla la connessione.';
  }
});

/* ------------------------------------------------------------------
   Offline / PWA
   ------------------------------------------------------------------ */

function updateOnlineBadge() {
  $('offlineBadge').hidden = navigator.onLine !== false;
}
window.addEventListener('online', updateOnlineBadge);
window.addEventListener('offline', updateOnlineBadge);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* niente PWA: il gioco funziona lo stesso */ });
  });
}

/* ------------------------------------------------------------------
   Avvio
   ------------------------------------------------------------------ */

async function boot() {
  const saved = loadPalco();
  let lostFile = false;
  let roomLost = false;

  if (saved) {
    const av = AVATARS.find((a) => a.id === saved.avatarId);
    if (av) state.avatar = av;
    const sc = SCENES.find((s) => s.id === saved.sceneId);
    if (sc) state.scene = sc;

    if (saved.track && saved.track.key === 'demo') {
      state.track = DEMO_TRACK;
      $('demoBtn').classList.add('selected');
    } else if (saved.track && saved.track.key === 'file') {
      // Il file scelto non si può rileggere dopo la ricarica: si chiede di nuovo.
      lostFile = true;
    }

    if (saved.room && saved.room.code && saved.room.hostKey) {
      if (lostFile) {
        roomLost = true;
      } else {
        try {
          const res = await fetch(`api/rooms/${encodeURIComponent(saved.room.code)}`);
          if (res.ok) {
            const remote = await res.json();
            state.room = { code: saved.room.code, hostKey: saved.room.hostKey };
            state.serverState = remote;
            state.perfId = remote.sessionId > 0 ? remote.sessionId : null;
          } else {
            roomLost = true;
          }
        } catch {
          // Server non raggiungibile (offline): si tiene la sala salvata e si riprova.
          state.room = { code: saved.room.code, hostKey: saved.room.hostKey };
          state.perfId = saved.perfId == null ? null : saved.perfId;
        }
      }
    }
  }

  syncSelection();

  let target = Number(saved && saved.step) || 1;
  if (target >= 4 && !state.track) target = 3;
  if (target === 5 && !state.room) target = state.track ? 4 : 3;
  if (target < 1 || target > STEP_COUNT) target = 1;

  if (lostFile) {
    trackStatus.classList.remove('error');
    trackStatus.textContent = 'Dopo la ricarica il file audio va scelto di nuovo: carica il tuo MP3 oppure usa il brano di prova.';
  }
  if (roomLost) {
    $('juryMsg').textContent = "La sala della giuria non c'è più: al passo Giuria ne creo una nuova.";
  }

  ready = true;
  goToStep(target);
}

renderAvatars();
renderScenes();
renderPills();
syncSelection();
updateOnlineBadge();
boot();
