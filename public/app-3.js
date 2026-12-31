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
    name: performerName(),
    avatarId: state.avatar ? state.avatar.id : '',
    genre: state.avatar ? state.avatar.genre : '',
    scene: state.scene ? state.scene.name : '',
    sceneId: state.scene ? state.scene.id : '',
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

  await preloadScalettaFiles();

  if (saved) {
    const av = AVATARS.find((a) => a.id === saved.avatarId);
    if (av) state.avatar = av;
    const sc = SCENES.find((s) => s.id === saved.sceneId);
    if (sc) state.scene = sc;

    if (saved.track && saved.track.key === 'demo') {
      state.track = DEMO_TRACK;
      $('demoBtn').classList.add('selected');
    } else if (saved.track && saved.track.key === 'file') {
      // Il brano scelto si riprende dalla memoria del dispositivo (IndexedDB).
      const blob = await readStoredFile(saved.track.fileId);
      if (blob) {
        state.objectUrl = URL.createObjectURL(blob);
        state.currentFile = blob;
        state.fileId = saved.track.fileId;
        state.track = { name: saved.track.name, src: state.objectUrl, key: 'file' };
        document.querySelector('.track-pick').classList.add('selected');
      } else {
        // File non più disponibile: si chiede di sceglierlo di nuovo.
        if (saved.track.fileId) dropFile(saved.track.fileId);
        lostFile = true;
      }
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
            // Al passo Esibizione, se l'ultima votazione è chiusa, al passo Giuria
            // si apre una votazione nuova per la canzone pronta sul palco.
            if (Number(saved.step) === 4 && !remote.open) state.perfId = null;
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

  state.contestantName = (saved && typeof saved.contestantName === 'string') ? saved.contestantName.slice(0, 40) : '';
  if (contestantInput) contestantInput.value = state.contestantName;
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

const contestantInput = $('contestantName');
if (contestantInput) {
  contestantInput.addEventListener('input', () => {
    state.contestantName = contestantInput.value.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (state.avatar) $('showAvatar').textContent = performerName();
    updateFooter();
    savePalco();
  });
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
