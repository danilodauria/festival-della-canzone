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
  currentFile: null,
  pendingScalettaName: '',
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

/* --- Albo d'oro: la classifica resta salvata nel browser ---
   Serve dopo la scadenza della sala o la chiusura del festival.
   Si puo copiare, salvare come immagine o scaricare come CSV. --- */

const ALBO_KEY = 'fdc_albo_v1';
let savedAlbo = null;
let shownRanking = [];
let showingSavedAlbo = false;

function loadAlbo() {
  try {
    const data = JSON.parse(localStorage.getItem(ALBO_KEY) || 'null');
    if (!data || !Array.isArray(data.entries) || !data.entries.length) return null;
    return { at: Number(data.at) || Date.now(), entries: data.entries };
  } catch {
    return null;
  }
}

function saveAlbo(entries) {
  try {
    if (!entries || !entries.length) {
      localStorage.removeItem(ALBO_KEY);
      return;
    }
    localStorage.setItem(ALBO_KEY, JSON.stringify({ at: Date.now(), entries }));
  } catch { /* memoria piena: la classifica resta solo nella sala */ }
}

function clearAlbo() {
  try { localStorage.removeItem(ALBO_KEY); } catch { /* ignora */ }
  savedAlbo = null;
}

function fmtAlboDate(at) {
  const d = new Date(at);
  return d.toLocaleDateString('it-IT') + ' ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

function rankingAsText(entries) {
  const lines = [`Festival della Canzone - Albo d'oro (${new Date().toLocaleDateString('it-IT')})`];
  entries.forEach((r, i) => {
    const sub = r.song ? ` - ${r.song}` : '';
    lines.push(`${i + 1}. ${r.name}${sub} · ${fmtAvg(r.avg)} (${r.count} ${r.count === 1 ? 'voto' : 'voti'})`);
  });
  return lines.join('\n');
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function rankingCsv(entries) {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['posizione', 'cantante', 'genere', 'brano', 'media', 'voti'].map(q).join(',')];
  entries.forEach((r, i) => {
    rows.push([i + 1, r.name, r.genre || '', r.song || '', fmtAvg(r.avg), r.count].map(q).join(','));
  });
  return '\ufeff' + rows.join('\r\n');
}

function drawRankingImage(entries) {
  const W = 1080;
  const pad = 64;
  const rowH = 92;
  const H = pad * 2 + 200 + entries.length * rowH + 70;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1b1230');
  bg.addColorStop(1, '#0a0812');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(232,195,122,.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  const serif = 'Georgia, "Times New Roman", serif';
  const sans = 'system-ui, -apple-system, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8c37a';
  ctx.font = `600 52px ${serif}`;
  ctx.fillText('FESTIVAL DELLA CANZONE', W / 2, pad + 78);
  ctx.fillStyle = '#f3e9d2';
  ctx.font = `italic 40px ${serif}`;
  ctx.fillText("Albo d'oro", W / 2, pad + 136);
  ctx.fillStyle = '#b9b2c9';
  ctx.font = `26px ${sans}`;
  ctx.fillText(new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, pad + 182);

  let y = pad + 250;
  entries.forEach((r, i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#e8c37a' : '#b9b2c9';
    ctx.font = `700 44px ${sans}`;
    ctx.fillText(String(i + 1), pad + 10, y + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 38px ${sans}`;
    ctx.fillText(String(r.name || 'Cantante').slice(0, 30), pad + 96, y + 38);
    ctx.fillStyle = '#b9b2c9';
    ctx.font = `24px ${sans}`;
    const sub = `${r.song || 'Esibizione'} · ${r.count} ${r.count === 1 ? 'voto' : 'voti'}`;
    ctx.fillText(sub.slice(0, 54), pad + 96, y + 72);
    ctx.textAlign = 'right';
    ctx.fillStyle = i === 0 ? '#e8c37a' : '#f3e9d2';
    ctx.font = `700 48px ${sans}`;
    ctx.fillText(fmtAvg(r.avg), W - pad - 10, y + 54);
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad + 10, y + rowH - 6);
    ctx.lineTo(W - pad - 10, y + rowH - 6);
    ctx.stroke();
    y += rowH;
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#8d86a0';
  ctx.font = `22px ${sans}`;
  ctx.fillText("Festival della Canzone · gioco originale", W / 2, H - pad + 8);
  return canvas;
}

function buildAlboTools() {
  if ($('alboTools')) return;
  const wrap = document.createElement('div');
  wrap.id = 'alboTools';
  wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 6px';
  wrap.innerHTML = `
    <button id="copyRankBtn" class="mini-btn" type="button">Copia classifica</button>
    <button id="saveRankImgBtn" class="mini-btn" type="button">Salva come immagine</button>
    <button id="saveRankCsvBtn" class="mini-btn" type="button">Scarica CSV</button>
    <p id="alboNote" role="status" aria-live="polite" style="flex-basis:100%;margin:2px 0 0;font-size:.8rem;color:#b9b2c9"></p>`;
  const anchor = $('resetRankBtn');
  anchor.parentNode.insertBefore(wrap, anchor);

  $('copyRankBtn').addEventListener('click', async () => {
    if (!shownRanking.length) return;
    const btn = $('copyRankBtn');
    try {
      await navigator.clipboard.writeText(rankingAsText(shownRanking));
      btn.textContent = 'Copiato ✓';
    } catch {
      btn.textContent = 'Copia non riuscita';
    }
    setTimeout(() => { btn.textContent = 'Copia classifica'; }, 1800);
  });

  $('saveRankCsvBtn').addEventListener('click', () => {
    if (!shownRanking.length) return;
    downloadBlob('albo-doro-festival.csv', new Blob([rankingCsv(shownRanking)], { type: 'text/csv;charset=utf-8' }));
  });

  $('saveRankImgBtn').addEventListener('click', () => {
    if (!shownRanking.length) return;
    const btn = $('saveRankImgBtn');
    const canvas = drawRankingImage(shownRanking);
    if (!canvas) {
      $('alboNote').textContent = 'Questo browser non permette di creare immagini.';
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) downloadBlob('albo-doro-festival.png', blob);
      else $('alboNote').textContent = 'Non riesco a creare immagine.';
    }, 'image/png');
    btn.textContent = 'Immagine pronta';
    setTimeout(() => { btn.textContent = 'Salva come immagine'; }, 1800);
  });

  updateAlboUi();
}

function updateAlboUi() {
  const note = $('alboNote');
  if (!note) return;
  const has = shownRanking.length > 0;
  $('copyRankBtn').disabled = !has;
  $('saveRankImgBtn').disabled = !has;
  $('saveRankCsvBtn').disabled = !has;
  if (!has) {
    note.textContent = '';
  } else if (showingSavedAlbo && savedAlbo) {
    note.textContent = `Albo d'oro salvato in questo browser il ${fmtAlboDate(savedAlbo.at)}. In questa sala non c'è ancora una classifica.`;
  } else if (state.room) {
    note.textContent = `Classifica della sala ${state.room.code}, salvata in questo browser.`;
  } else {
    note.textContent = '';
  }
}

/* --- Scaletta del festival: esibizioni pronte in fila --- */

const SCALA_KEY = 'fdc_scaletta_v1';
let scaletta = [];
const scalettaFiles = new Map(); // file audio scelti, solo per questa sessione

function loadScaletta() {
  try {
    const data = JSON.parse(localStorage.getItem(SCALA_KEY) || '[]');
    return Array.isArray(data)
      ? data.filter((it) => it && typeof it.id === 'string' && typeof it.avatarId === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveScaletta() {
  try {
    if (!scaletta.length) localStorage.removeItem(SCALA_KEY);
    else localStorage.setItem(SCALA_KEY, JSON.stringify(scaletta));
  } catch { /* memoria piena: la scaletta resta in questa sessione */ }
}

function scalettaLabel(it) {
  const av = AVATARS.find((a) => a.id === it.avatarId);
  const sc = SCENES.find((s) => s.id === it.sceneId);
  return `${av ? av.name : 'Cantante'} · ${sc ? sc.name : 'Palco'} · ${it.trackName}`;
}

function renderScaletta() {
  const list = $('scalettaList');
  if (!list) return;
  if (!scaletta.length) {
    list.innerHTML = '<li class="rank-empty">Nessuna esibizione in scaletta. Scegli cantante, palco e canzone, poi premi «+ Scaletta» al passo Esibizione.</li>';
  } else {
    list.innerHTML = scaletta.map((it, i) => {
      const av = AVATARS.find((a) => a.id === it.avatarId);
      const sc = SCENES.find((s) => s.id === it.sceneId);
      const needFile = it.trackKey === 'file' && !scalettaFiles.has(it.id);
      const label = scalettaLabel(it);
      return `
      <li class="rank-item">
        <span class="rank-pos">${i + 1}</span>
        <span class="rank-info">
          <strong>${esc(av ? av.name : 'Cantante')}</strong>
          <small>${esc(sc ? sc.name : 'Palco')} · ${esc(it.trackName)}${needFile ? ' · file da ricaricare' : ''}</small>
        </span>
        <button class="mini-btn" type="button" data-play="${esc(it.id)}" title="Metti in scena subito" aria-label="Metti in scena subito: ${esc(label)}">▶</button>
        <button class="mini-btn" type="button" data-del="${esc(it.id)}" title="Togli dalla scaletta" aria-label="Togli dalla scaletta: ${esc(label)}">✕</button>
      </li>`;
    }).join('');
  }
  const count = $('scalettaCount');
  if (count) count.textContent = scaletta.length ? `· ${scaletta.length} in attesa` : '';
  updateFooter();
}

function addCurrentToScaletta() {
  if (!state.avatar || !state.scene || !state.track || state.track.pending) return;
  const item = {
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    avatarId: state.avatar.id,
    sceneId: state.scene.id,
    trackKey: state.track.key,
    trackName: state.track.name,
  };
  if (state.track.key === 'file' && state.currentFile) scalettaFiles.set(item.id, state.currentFile);
  scaletta.push(item);
  saveScaletta();
  $('scalettaMsg').textContent = `Aggiunta alla scaletta: ${scalettaLabel(item)}.`;
  renderScaletta();
}

function removeScalettaItem(id) {
  scaletta = scaletta.filter((it) => it.id !== id);
  scalettaFiles.delete(id);
  saveScaletta();
  renderScaletta();
}

function onScalettaClick(e) {
  const del = e.target.closest('[data-del]');
  if (del) {
    removeScalettaItem(del.dataset.del);
    return;
  }
  const play = e.target.closest('[data-play]');
  if (!play) return;
  const i = scaletta.findIndex((it) => it.id === play.dataset.play);
  if (i < 0) return;
  const [it] = scaletta.splice(i, 1);
  saveScaletta();
  renderScaletta();
  startScalettaItem(it);
}

function startScalettaItem(item) {
  const av = AVATARS.find((a) => a.id === item.avatarId) || AVATARS[0];
  const sc = SCENES.find((s) => s.id === item.sceneId) || SCENES[0];
  state.avatar = av;
  state.scene = sc;
  state.perfId = null;
  state.pendingScalettaName = '';
  state.track = null;
  state.currentFile = null;
  state.objectUrl = null;
  $('songInput').value = '';
  $('demoBtn').classList.remove('selected');
  document.querySelector('.track-pick').classList.remove('selected');
  trackStatus.classList.remove('error');

  if (item.trackKey === 'demo') {
    pickTrack(DEMO_TRACK);
    goToStep(4);
    return;
  }
  const file = scalettaFiles.get(item.id);
  if (file) {
    state.objectUrl = URL.createObjectURL(file);
    state.currentFile = file;
    pickTrack({ name: item.trackName, src: state.objectUrl, key: 'file' });
    goToStep(4);
    return;
  }
  state.pendingScalettaName = item.trackName;
  syncSelection();
  trackStatus.classList.remove('error');
  trackStatus.textContent = `Carica di nuovo il file «${item.trackName}» per l'esibizione in scaletta.`;
  goToStep(3);
}

function buildScalettaUi() {
  scaletta = loadScaletta();
  const grid = $('avatarGrid');
  const box = document.createElement('div');
  box.id = 'scalettaBox';
  box.className = 'jury-card';
  box.style.cssText = 'margin-bottom:18px';
  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <h2 class="card-title" style="margin:0">Scaletta del festival <span id="scalettaCount" style="font-size:.8rem;color:#b9b2c9"></span></h2>
      <button id="clearScalettaBtn" class="text-btn" type="button">Svuota scaletta</button>
    </div>
    <ol id="scalettaList" class="ranking" style="margin-top:8px"></ol>
    <p id="scalettaMsg" role="status" aria-live="polite" style="margin:6px 0 0;font-size:.8rem;color:#b9b2c9"></p>`;
  grid.parentNode.insertBefore(box, grid);

  const addBtn = document.createElement('button');
  addBtn.id = 'addScalettaBtn';
  addBtn.type = 'button';
  addBtn.className = 'ghost-btn';
  addBtn.textContent = '+ Scaletta';
  addBtn.title = 'Aggiungi questa esibizione alla scaletta';
  addBtn.hidden = true;
  $('nextBtn').parentNode.insertBefore(addBtn, $('nextBtn'));
  addBtn.addEventListener('click', addCurrentToScaletta);

  $('clearScalettaBtn').addEventListener('click', () => {
    scaletta = [];
    scalettaFiles.clear();
    saveScaletta();
    $('scalettaMsg').textContent = 'Scaletta svuotata.';
    renderScaletta();
  });
  $('scalettaList').addEventListener('click', onScalettaClick);
  renderScaletta();
}

/* --- Schermo intero: palco grande e QR grande per TV o proiettore --- */

let fsStyleDone = false;

function injectFsStyles() {
  if (fsStyleDone) return;
  fsStyleDone = true;
  const st = document.createElement('style');
  st.id = 'fsStyles';
  st.textContent = `
    body.fs-mode .topbar,
    body.fs-mode .stepper,
    body.fs-mode .wizard-foot,
    body.fs-mode .panel-head,
    body.fs-mode .scene-pills { display: none !important; }
    body.fs-mode .wizard { max-width: none; padding: 0; }
    body.fs-mode .panel[data-panel="4"].active {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 8px;
      min-height: 100vh;
      padding: 14px 18px 60px;
      box-sizing: border-box;
    }
    body.fs-mode .show-top { max-width: none; justify-content: center; margin-bottom: 2px; }
    body.fs-mode .stage { width: min(100%, calc((100vh - 180px) * 16 / 9)); max-height: none; }
    body.fs-mode .controls { max-width: none; margin-top: 6px; }
    body.fs-mode .panel[data-panel="5"].active {
      padding: 14px 18px 64px;
      min-height: 100vh;
      box-sizing: border-box;
    }
    body.fs-mode .jury-grid { grid-template-columns: minmax(260px, 44vmin) 1fr; gap: 22px; }
    body.fs-mode .qr-card { position: sticky; top: 12px; }
    body.fs-mode .qr-box { width: min(44vmin, 560px); padding: 14px; border-radius: 20px; }
    body.fs-mode .qr-code b { font-size: 34px; }
    body.fs-mode .qr-url { max-width: 100%; font-size: 13px; }
    body.fs-mode .qr-help { display: none; }
    @media (max-width: 700px) {
      body.fs-mode .jury-grid { grid-template-columns: 1fr; }
      body.fs-mode .qr-card { position: static; }
    }
  `;
  document.head.appendChild(st);
}

function isFullscreenOn() {
  return document.body.classList.contains('fs-mode');
}

async function toggleFullscreen() {
  if (isFullscreenOn()) {
    document.body.classList.remove('fs-mode');
    if (document.fullscreenElement && document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch { /* ignora */ }
    }
  } else {
    injectFsStyles();
    document.body.classList.add('fs-mode');
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      try { await el.requestFullscreen(); } catch { /* resta la modalita in pagina */ }
    }
  }
  updateFsBtn();
}

function updateFsBtn() {
  const btn = $('fsBtn');
  if (!btn) return;
  const on = isFullscreenOn();
  btn.textContent = on ? '✕ Esci' : '⛶ Schermo intero';
  btn.setAttribute('aria-pressed', String(on));
  btn.hidden = !(state.step === 4 || state.step === 5);
}

function buildFullscreenUi() {
  const btn = document.createElement('button');
  btn.id = 'fsBtn';
  btn.type = 'button';
  btn.className = 'mini-btn';
  btn.textContent = '⛶ Schermo intero';
  btn.title = 'Palco a schermo intero, per TV o proiettore';
  btn.setAttribute('aria-pressed', 'false');
  btn.style.cssText = 'position:fixed;top:10px;right:12px;z-index:60';
  btn.hidden = true;
  document.body.appendChild(btn);
  btn.addEventListener('click', toggleFullscreen);

  document.addEventListener('fullscreenchange', () => {
    // Uscita con Esc o con il pulsante del browser: si torna alla vista normale.
    if (!document.fullscreenElement && document.body.classList.contains('fs-mode') && document.fullscreenEnabled) {
      document.body.classList.remove('fs-mode');
      updateFsBtn();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.step !== 4 && state.step !== 5) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    toggleFullscreen();
  });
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
  if (track.key !== 'file') state.currentFile = null;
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
  state.currentFile = file;
  state.pendingScalettaName = '';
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
  const inScaletta = state.step === 5 && scaletta.length > 0;
  next.textContent = inScaletta ? 'Prossima in scaletta →' : (labels[state.step] || 'Avanti →');
  next.disabled = !canEnter(state.step + (state.step < 5 ? 1 : 0)) && state.step < 5;
  if (state.step === 5) next.disabled = false;
  const addBtn = $('addScalettaBtn');
  if (addBtn) addBtn.hidden = !(state.step === 4 && state.track && !state.track.pending);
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
  state.track = null;
  state.perfId = null;
  state.objectUrl = null;
  state.currentFile = null;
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

  // Classifica (con albo d'oro salvato nel browser)
  const rankingEl = $('ranking');
  const serverRanking = s ? s.ranking : [];
  let ranking = serverRanking;
  showingSavedAlbo = false;
  if (ranking.length) {
    saveAlbo(ranking);
    savedAlbo = { at: Date.now(), entries: ranking };
  } else if (savedAlbo && savedAlbo.entries.length) {
    ranking = savedAlbo.entries;
    showingSavedAlbo = true;
  }
  shownRanking = ranking;
  updateAlboUi();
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
    clearAlbo();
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
  savedAlbo = loadAlbo();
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
buildScalettaUi();
syncSelection();
updateOnlineBadge();
buildAlboTools();
buildFullscreenUi();
boot();
