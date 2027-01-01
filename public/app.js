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
  {
    id: 'sofia',
    name: 'Sofia Blu',
    genre: 'Cantautorato',
    bio: 'Storie semplici, voce calda.',
    img: 'img/avatar-sofia.webp',
  },
  {
    id: 'diego',
    name: 'Diego Sol',
    genre: 'Latin Pop',
    bio: 'Ritmo latino, sole e allegria.',
    img: 'img/avatar-diego.webp',
  },
  {
    id: 'yuki',
    name: 'Yuki Hana',
    genre: 'Elettronica',
    bio: 'Suoni moderni, stile elettrico.',
    img: 'img/avatar-yuki.webp',
  },
  {
    id: 'zoe',
    name: 'Zoe Flash',
    genre: 'Rap',
    bio: 'Parole veloci, carattere forte.',
    img: 'img/avatar-zoe.webp',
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
  fileId: null,
  contestantName: '',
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
      track: state.track ? { key: state.track.key, name: state.track.name, fileId: state.fileId || null } : null,
      contestantName: state.contestantName || '',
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
  const who = it.contestantName || (av ? av.name : 'Cantante');
  return `${who} · ${sc ? sc.name : 'Palco'} · ${it.trackName}`;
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
      const first = i === 0;
      const last = i === scaletta.length - 1;
      return `
      <li class="rank-item">
        <span class="rank-pos">${i + 1}</span>
        <span class="rank-info">
          <strong>${esc(it.contestantName || (av ? av.name : 'Cantante'))}</strong>
          <small>${esc(sc ? sc.name : 'Palco')} · ${esc(it.trackName)}${needFile ? ' · file da ricaricare' : ''}</small>
        </span>
        <span class="scal-actions">
          <button class="mini-btn" type="button" data-up="${esc(it.id)}" title="Sposta su" aria-label="Sposta su: ${esc(label)}"${first ? ' disabled' : ''}>↑</button>
          <button class="mini-btn" type="button" data-down="${esc(it.id)}" title="Sposta giù" aria-label="Sposta giù: ${esc(label)}"${last ? ' disabled' : ''}>↓</button>
          <button class="mini-btn" type="button" data-play="${esc(it.id)}" title="Metti in scena subito" aria-label="Metti in scena subito: ${esc(label)}">▶</button>
          <button class="mini-btn" type="button" data-del="${esc(it.id)}" title="Togli dalla scaletta" aria-label="Togli dalla scaletta: ${esc(label)}">✕</button>
        </span>
      </li>`;
    }).join('');
  }
  const count = $('scalettaCount');
  if (count) count.textContent = scaletta.length ? `· ${scaletta.length} in attesa` : '';
  updateFooter();
}

/** Messaggio breve in basso, visibile da qualsiasi passo. */
function showToast(text) {
  let el = document.getElementById('fdcToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fdcToast';
    el.className = 'fdc-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function addCurrentToScaletta() {
  if (!state.avatar || !state.scene || !state.track) {
    showToast('Prima scegli cantante, palco e canzone.');
    return;
  }
  if (state.track.pending) {
    showToast('Carica il file audio di questa esibizione, poi riprova.');
    return;
  }
  const item = {
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    avatarId: state.avatar.id,
    sceneId: state.scene.id,
    contestantName: state.contestantName || '',
    trackKey: state.track.key,
    trackName: state.track.name,
    fileId: state.track.key === 'file' ? (state.fileId || null) : null,
  };
  if (state.track.key === 'file' && state.currentFile) scalettaFiles.set(item.id, state.currentFile);
  scaletta.push(item);
  saveScaletta();
  $('scalettaMsg').textContent = `Aggiunta alla scaletta: ${scalettaLabel(item)}.`;
  renderScaletta();
  const n = scaletta.length;
  showToast(`✓ Aggiunta alla scaletta · ${n} ${n === 1 ? 'esibizione' : 'esibizioni'} in attesa. La trovi al passo Cantante.`);
  const btn = $('addScalettaBtn');
  if (btn) {
    btn.textContent = '✓ Aggiunta';
    btn.classList.add('added');
    clearTimeout(addCurrentToScaletta._t);
    addCurrentToScaletta._t = setTimeout(() => {
      btn.classList.remove('added');
      updateFooter();
    }, 1800);
  }
}

function removeScalettaItem(id) {
  const old = scaletta.find((it) => it.id === id);
  if (old && old.fileId && old.fileId !== state.fileId) dropFile(old.fileId);
  scaletta = scaletta.filter((it) => it.id !== id);
  scalettaFiles.delete(id);
  saveScaletta();
  renderScaletta();
}

/** Riprende dai file salvati sul dispositivo i brani della scaletta. */
async function preloadScalettaFiles() {
  let changed = false;
  for (const it of scaletta) {
    if (it.trackKey !== 'file' || scalettaFiles.has(it.id) || !it.fileId) continue;
    const blob = await readStoredFile(it.fileId);
    if (blob) scalettaFiles.set(it.id, blob);
    else {
      it.fileId = null;
      changed = true;
    }
  }
  if (changed) saveScaletta();
  renderScaletta();
}

function moveScalettaItem(id, dir) {
  const i = scaletta.findIndex((it) => it.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= scaletta.length) return;
  [scaletta[i], scaletta[j]] = [scaletta[j], scaletta[i]];
  saveScaletta();
  renderScaletta();
}

function onScalettaClick(e) {
  const del = e.target.closest('[data-del]');
  if (del) {
    removeScalettaItem(del.dataset.del);
    return;
  }
  const up = e.target.closest('[data-up]');
  const down = e.target.closest('[data-down]');
  if (up || down) {
    const id = up ? up.dataset.up : down.dataset.down;
    moveScalettaItem(id, up ? -1 : 1);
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

async function startScalettaItem(item) {
  const av = AVATARS.find((a) => a.id === item.avatarId) || AVATARS[0];
  const sc = SCENES.find((s) => s.id === item.sceneId) || SCENES[0];
  if (state.objectUrl) { try { URL.revokeObjectURL(state.objectUrl); } catch { /* ignora */ } }
  if (state.fileId && state.fileId !== item.fileId) dropFile(state.fileId);
  state.avatar = av;
  state.scene = sc;
  state.contestantName = item.contestantName || '';
  if (contestantInput) contestantInput.value = state.contestantName;
  state.perfId = null;
  state.pendingScalettaName = '';
  state.track = null;
  state.currentFile = null;
  state.fileId = null;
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
  let file = scalettaFiles.get(item.id);
  if (!file && item.fileId) {
    file = await readStoredFile(item.fileId);
    if (file) scalettaFiles.set(item.id, file);
  }
  if (file) {
    state.objectUrl = URL.createObjectURL(file);
    state.currentFile = file;
    state.fileId = item.fileId || null;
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
    for (const it of scaletta) {
      if (it.fileId && it.fileId !== state.fileId) dropFile(it.fileId);
    }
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
  btn.style.cssText = 'position:fixed;top:56px;right:12px;z-index:60';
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

