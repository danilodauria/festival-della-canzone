const $ = (id) => document.getElementById(id);

const stage = $('stage');
const audio = $('audio');

/* --- Brano conservato sul dispositivo (IndexedDB): resta dopo una ricarica --- */

function newFileId() {
  return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function storeFile(id, blob) {
  if (!id || !blob || !window.trackStore) return;
  window.trackStore.put(id, blob).catch(() => { /* memoria non disponibile: il file resta in questa sessione */ });
}

function dropFile(id) {
  if (!id || !window.trackStore) return;
  window.trackStore.del(id).catch(() => { /* ignora */ });
}

async function readStoredFile(id) {
  if (!id || !window.trackStore) return null;
  try {
    const blob = await window.trackStore.get(id);
    return blob || null;
  } catch {
    return null;
  }
}

function performerName() {
  return state.contestantName || (state.avatar ? state.avatar.name : 'Cantante');
}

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
  if (track.key !== 'file') {
    state.currentFile = null;
    if (state.fileId) dropFile(state.fileId);
    state.fileId = null;
  }
  $('demoBtn').classList.toggle('selected', track.key === 'demo');
  document.querySelector('.track-pick').classList.toggle('selected', track.key === 'file');
  syncSelection();
}

$('demoBtn').addEventListener('click', () => pickTrack(DEMO_TRACK));

function handleAudioFile(file) {
  if (!file) return;
  const looksAudio = (file.type && file.type.startsWith('audio/'))
    || /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name || '');
  if (!looksAudio) {
    trackStatus.textContent = 'Questo file non sembra audio. Scegli un MP3, WAV, M4A o OGG.';
    trackStatus.classList.add('error');
    return;
  }
  if (state.objectUrl) { try { URL.revokeObjectURL(state.objectUrl); } catch { /* ignora */ } }
  if (state.fileId) dropFile(state.fileId);
  state.objectUrl = URL.createObjectURL(file);
  state.currentFile = file;
  state.pendingScalettaName = '';
  state.fileId = newFileId();
  storeFile(state.fileId, file);
  pickTrack({ name: file.name || 'Brano', src: state.objectUrl, key: 'file' });
  trackStatus.classList.remove('error');
  trackStatus.textContent = `Brano caricato: ${file.name || 'Brano'}. Premi «Avanti: l'esibizione →» per salire sul palco.`;
}

// Il pulsante apre il selettore dei file (funziona anche sui telefoni).
$('pickTrackBtn').addEventListener('click', () => {
  $('songInput').value = '';
  $('songInput').click();
});

// Toccando il campo si riparte da zero: si può riscegliere lo stesso file.
$('songInput').addEventListener('click', (e) => { e.target.value = ''; });

$('songInput').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  handleAudioFile(file);
});

// Trascina e rilascia il brano nella riquadro della canzone.
(function enableTrackDrop() {
  const box = document.getElementById('trackBox');
  if (!box) return;
  ['dragenter', 'dragover'].forEach((type) => {
    box.addEventListener(type, (e) => {
      e.preventDefault();
      box.classList.add('dragover');
    });
  });
  ['dragleave', 'dragend'].forEach((type) => {
    box.addEventListener(type, () => box.classList.remove('dragover'));
  });
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('dragover');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    handleAudioFile(file);
  });
})();

// Se il brano non si riesce a leggere, si dice chiaramente.
audio.addEventListener('error', () => {
  if (!state.track || audio.error == null) return;
  trackStatus.classList.add('error');
  trackStatus.textContent = `Non riesco a leggere il brano «${state.track.name}»: scegli un altro file MP3, WAV o M4A.`;
  $('stageHint').textContent = 'Questo brano non si riesce a leggere';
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
  if (state.avatar) parts.push(`<b>${esc(performerName())}</b>`);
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
  const inScaletta = state.step === 5 && scaletta.length > 0;
  next.textContent = inScaletta ? 'Prossima in scaletta →' : (labels[state.step] || 'Avanti →');
  next.disabled = !canEnter(state.step + (state.step < 5 ? 1 : 0)) && state.step < 5;
  if (state.step === 5) next.disabled = false;
  const addBtn = $('addScalettaBtn');
  if (addBtn) {
    addBtn.hidden = !(state.step === 4 && state.track && !state.track.pending);
    if (!addBtn.classList.contains('added')) {
      addBtn.textContent = scaletta.length ? `+ Scaletta (${scaletta.length})` : '+ Scaletta';
    }
  }
  updateFsBtn();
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
  // Con la scaletta pronta si passa subito alla prossima esibizione.
  if (scaletta.length) {
    const item = scaletta.shift();
    saveScaletta();
    renderScaletta();
    startScalettaItem(item);
    return;
  }
  // Torna all'inizio per un nuovo cantante, tenendo sala e classifica.
  if (state.objectUrl) { try { URL.revokeObjectURL(state.objectUrl); } catch { /* ignora */ } }
  if (state.fileId) dropFile(state.fileId);
  state.fileId = null;
  state.track = null;
  state.perfId = null;
  state.objectUrl = null;
  state.currentFile = null;
  state.contestantName = '';
  if (contestantInput) contestantInput.value = '';
  state.pendingScalettaName = '';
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
  $('showAvatar').textContent = performerName();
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
