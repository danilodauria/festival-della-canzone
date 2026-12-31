'use strict';

/* ==================================================================
   Festival della Canzone — telecomando della giuria (smartphone)
   Pensato per il Wi-Fi instabile: mostra quando la connessione cade,
   riprova da solo l'invio del voto e conferma quando arriva.
   ================================================================== */

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
let code = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
let state = null;
let es = null;
let sending = false;
let vote = { sessionId: null, selected: null, sent: null, pending: null };
let connDown = false;
let lastEventAt = 0;
let retryTimer = null;
let timerDeadline = 0;
let note = '';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* --- identità del giurato (resta sul telefono) --- */

let voterId = '';
try {
  voterId = localStorage.getItem('fdc_voter_id') || '';
  if (!voterId) {
    voterId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('fdc_voter_id', voterId);
  }
} catch {
  voterId = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const STORE_KEY = () => 'fdc_vote_' + code;

function loadVote() {
  try {
    const raw = localStorage.getItem(STORE_KEY());
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        vote = {
          sessionId: data.sessionId ?? null,
          selected: data.selected ?? null,
          sent: data.sent ?? null,
          pending: data.pending ?? null,
        };
      }
    }
  } catch { /* ignora */ }
}

function saveVote() {
  try { localStorage.setItem(STORE_KEY(), JSON.stringify(vote)); } catch { /* ignora */ }
}

function fmtAvg(value) {
  if (value == null) return '–';
  return Number(value).toFixed(1).replace('.', ',');
}

function show(which) {
  $('rJoin').hidden = which !== 'join';
  $('rMain').hidden = which !== 'main';
  $('rError').hidden = which !== 'error';
  document.body.classList.toggle('in-remote', which !== 'join');
}

/* --- avviso di connessione (sotto lo stato della sala) --- */

const netEl = document.createElement('p');
netEl.id = 'rNet';
netEl.className = 'r-msg';
netEl.setAttribute('role', 'status');
netEl.setAttribute('aria-live', 'polite');
netEl.style.cssText = 'color:#f6b352';
netEl.hidden = true;
$('rStatus').after(netEl);

/* --- timer delle votazioni (conto alla rovescia) --- */

const timerEl = document.createElement('p');
timerEl.id = 'rTimer';
timerEl.className = 'r-timer';
timerEl.hidden = true;
netEl.after(timerEl);

function fmtTimer(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  return `${m}:${String(total % 60).padStart(2, '0')}`;
}

function paintTimer() {
  if (!timerDeadline) {
    timerEl.hidden = true;
    timerEl.textContent = '';
    return;
  }
  const left = timerDeadline - Date.now();
  timerEl.hidden = false;
  timerEl.textContent = left > 0
    ? `Tempo rimasto: ${fmtTimer(left)}`
    : 'Tempo scaduto: chiudo le votazioni…';
}

function paintNet() {
  const offline = navigator.onLine === false;
  if (!connDown && !offline) {
    netEl.hidden = true;
    netEl.textContent = '';
    return;
  }
  netEl.hidden = false;
  netEl.textContent = offline
    ? 'Telefono offline: riprovo quando torna la rete…'
    : 'Connessione instabile: riprovo…';
}

function setConn(down) {
  connDown = down;
  paintNet();
}

/* --- nome del giurato (facoltativo, resta sul telefono) --- */

let voterName = '';
try { voterName = localStorage.getItem('fdc_voter_name') || ''; } catch { /* ignora */ }

/* --- punteggi 1..10 --- */

const scoresEl = $('rScores');
for (let n = 1; n <= 10; n++) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'r-score';
  b.dataset.score = String(n);
  b.textContent = String(n);
  b.setAttribute('aria-label', `Voto ${n}`);
  b.addEventListener('click', () => {
    if (!state || !state.open || sending) return;
    vote.selected = n;
    note = '';
    if (vote.pending != null && vote.pending !== n) {
      // Nuova scelta: il vecchio voto in attesa non si invia più.
      vote.pending = null;
      saveVote();
    }
    updateVoteUi();
  });
  scoresEl.appendChild(b);
}

function setNote(text) {
  note = text || '';
}

function updateVoteUi() {
  const open = Boolean(state && state.open);
  scoresEl.querySelectorAll('.r-score').forEach((b) => {
    const n = Number(b.dataset.score);
    b.classList.toggle('sel', vote.selected === n);
    b.classList.toggle('sent', vote.sent === n);
    b.disabled = !open || sending;
  });

  const btn = $('rSend');
  if (!open) {
    btn.disabled = true;
    btn.textContent = 'Votazioni chiuse';
  } else if (sending) {
    btn.disabled = true;
    btn.textContent = 'Invio…';
  } else if (vote.selected == null) {
    btn.disabled = true;
    btn.textContent = 'Scegli un voto';
  } else if (vote.sent === vote.selected) {
    btn.disabled = true;
    btn.textContent = 'Voto inviato ✓';
  } else if (vote.pending != null) {
    btn.disabled = false;
    btn.textContent = 'Riprova invio';
  } else if (vote.sent == null) {
    btn.disabled = false;
    btn.textContent = 'Invia voto';
  } else {
    btn.disabled = false;
    btn.textContent = 'Cambia voto';
  }

  const msg = $('rMsg');
  if (note) {
    msg.textContent = note;
  } else if (vote.pending != null && open) {
    msg.textContent = `Nessuna connessione: il voto ${vote.pending} non è ancora arrivato. Riprovo da solo appena torna la rete.`;
  } else if (vote.sent != null) {
    msg.textContent = `Voto registrato: ${vote.sent}. Puoi cambiarlo finché le votazioni sono aperte.`;
  } else {
    msg.textContent = '';
  }
}

/* --- disegna lo stato ricevuto dal palco --- */

function applyState(s) {
  state = s;
  lastEventAt = Date.now();
  connDown = false;
  paintNet();

  $('rRoomCode').textContent = s.code;
  $('rPrivacy').textContent = s.showVotes
    ? 'Sul palco i voti singoli si vedono con il tuo nome.'
    : 'Voto segreto: sul palco si vede solo la media.';

  if (s.open && s.remainingMs != null) timerDeadline = Date.now() + s.remainingMs;
  else timerDeadline = 0;
  paintTimer();

  // Nuova esibizione: azzera il voto locale
  if (vote.sessionId !== s.sessionId) {
    vote = { sessionId: s.sessionId, selected: null, sent: null, pending: null };
    note = '';
    saveVote();
  }

  const statusEl = $('rStatus');
  const contestantEl = $('rContestant');
  const voteBox = $('rVote');
  const resultEl = $('rResult');
  const countEl = $('rCount');

  if (s.open) {
    statusEl.textContent = 'Le votazioni sono aperte';
    statusEl.classList.add('open');
    contestantEl.hidden = false;
    const parts = [];
    if (s.contestant && s.contestant.name) parts.push(s.contestant.name);
    if (s.contestant && s.contestant.song) parts.push(s.contestant.song);
    contestantEl.textContent = parts.join(' — ') || 'Esibizione in corso';
    voteBox.hidden = false;
    resultEl.hidden = true;
    countEl.textContent = s.count ? `${s.count} ${s.count === 1 ? 'voto ricevuto' : 'voti ricevuti'}` : 'Ancora nessun voto';
    updateVoteUi();
    if (vote.pending != null && !sending) scheduleRetry(400);
    return;
  }

  // Votazioni chiuse o in attesa
  statusEl.classList.remove('open');
  voteBox.hidden = true;

  if (vote.pending != null) {
    // Le votazioni sono finite: il voto in attesa non può più partire.
    vote.pending = null;
    saveVote();
  }

  if (s.lastTally && s.sessionId > 0) {
    statusEl.textContent = 'Votazioni chiuse';
    contestantEl.hidden = false;
    contestantEl.textContent = [s.lastTally.name, s.lastTally.song].filter(Boolean).join(' — ');
    resultEl.hidden = false;
    resultEl.innerHTML = s.lastTally.count > 0
      ? `Media <b>${fmtAvg(s.lastTally.avg)}</b> · ${s.lastTally.count} ${s.lastTally.count === 1 ? 'voto' : 'voti'}<br><small>Guarda il palco per la classifica.</small>`
      : 'Nessun voto ricevuto per questa esibizione.';
    countEl.textContent = '';
  } else {
    statusEl.textContent = 'Il palco sta preparando la prossima esibizione…';
    contestantEl.hidden = true;
    resultEl.hidden = true;
    countEl.textContent = '';
  }
  updateVoteUi();
}

/* --- connessione e aggiornamento dello stato --- */

async function refreshState() {
  if (!code) return false;
  try {
    const res = await fetch(`api/rooms/${code}`, { cache: 'no-store' });
    if (res.status === 404) {
      show('error');
      $('rErrorText').textContent = 'La sala non esiste più. Controlla il codice o fai mostrare di nuovo il QR sul palco.';
      return false;
    }
    if (!res.ok) throw new Error('http');
    applyState(await res.json());
    setConn(false);
    return true;
  } catch {
    setConn(true);
    return false;
  }
}

function connectSse() {
  if (!code) return;
  if (es) {
    try { es.close(); } catch { /* ignora */ }
    es = null;
  }
  es = new EventSource(`api/rooms/${code}/events`);
  es.onopen = () => {
    lastEventAt = Date.now();
    setConn(false);
    if ($('rStatus').textContent.startsWith('Server non raggiungibile')) {
      refreshState();
    }
    scheduleRetry(400);
  };
  es.onmessage = (ev) => {
    try {
      applyState(JSON.parse(ev.data));
    } catch { /* messaggio non valido: ignora */ }
  };
  es.onerror = () => {
    setConn(true);
    if (!state || !state.open) {
      $('rStatus').textContent = 'Connessione persa, riprovo…';
    }
    // Se il browser ha chiuso del tutto il collegamento, si riapre subito.
    if (es && es.readyState === 2) {
      setTimeout(() => {
        if (code && document.visibilityState === 'visible') connectSse();
      }, 1500);
    }
  };
}

async function connect() {
  if (!code) {
    show('join');
    return;
  }
  show('main');
  $('rRoomCode').textContent = code;
  $('rStatus').textContent = 'Connessione…';
  loadVote();

  const ok = await refreshState();
  if (!ok && !$('rError').hidden) return;

  connectSse();
  scheduleRetry(600);
}

/* --- invio del voto, con tentativi automatici --- */

function scheduleRetry(ms = 2500) {
  if (retryTimer) return;
  if (sending || !state || !state.open || vote.pending == null) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (sending || !state || !state.open || vote.pending == null) return;
    if (navigator.onLine === false) {
      scheduleRetry(3000);
      return;
    }
    sendVote(vote.pending, true);
  }, ms);
}

async function sendVote(score, auto = false) {
  if (sending || !code || !state || !state.open || score == null) return;
  if (auto && navigator.onLine === false) {
    scheduleRetry(3000);
    return;
  }
  sending = true;
  note = '';
  vote.selected = score;
  updateVoteUi();

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await delay(attempt === 1 ? 900 : 2200);
    if (!state || !state.open) break;
    try {
      const res = await fetch(`api/rooms/${code}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterId, score, name: voterName }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        sending = false;
        vote.sent = score;
        vote.pending = null;
        note = '';
        saveVote();
        setConn(false);
        updateVoteUi();
        return;
      }
      if (res.status === 409) {
        sending = false;
        vote.pending = null;
        saveVote();
        setNote('Le votazioni sono appena state chiuse.');
        updateVoteUi();
        refreshState();
        return;
      }
      if (res.status >= 400 && res.status < 500) {
        sending = false;
        vote.pending = null;
        saveVote();
        setNote(data.error || 'Invio non riuscito. Riprova.');
        updateVoteUi();
        return;
      }
      // Errore del server (5xx): si riprova.
    } catch {
      setConn(true);
    }
  }

  sending = false;
  if (!state || !state.open) {
    updateVoteUi();
    return;
  }
  vote.pending = score;
  vote.selected = score;
  saveVote();
  updateVoteUi();
  scheduleRetry(2500);
}

/* --- nome del giurato --- */

const nameInput = $('rName');
nameInput.value = voterName;
nameInput.addEventListener('input', () => {
  voterName = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, 24);
  try { localStorage.setItem('fdc_voter_name', voterName); } catch { /* ignora */ }
});

$('rSend').addEventListener('click', () => {
  if (vote.selected == null) return;
  sendVote(vote.selected);
});

/* --- rete del telefono: eventi e controllo periodico --- */

window.addEventListener('online', () => {
  paintNet();
  if (code) {
    refreshState();
    connectSse();
  }
  scheduleRetry(500);
});

window.addEventListener('offline', () => {
  paintNet();
  if (state && state.open) setConn(true);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !code) return;
  refreshState();
  if (!es || es.readyState === 2) connectSse();
  scheduleRetry(400);
});

// Conto alla rovescia del timer: si aggiorna ogni quarto di secondo.
setInterval(paintTimer, 250);

// Controllo periodico: riapre il collegamento se si è chiuso e
// riprova il voto in attesa. Non fa nulla quando il gioco è chiuso.
setInterval(() => {
  if (!code || document.visibilityState !== 'visible' || $('rMain').hidden) return;
  if (!es || es.readyState === 2) connectSse();
  if (Date.now() - lastEventAt > 60000) refreshState();
  scheduleRetry(0);
}, 12000);

/* --- ingresso con codice --- */

$('rJoinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const typed = $('rCodeInput').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (typed.length < 4) {
    $('rJoin').querySelector('.r-text').textContent = 'Il codice della sala ha 5 caratteri. Guardalo sul palco.';
    return;
  }
  location.href = `remote.html?room=${encodeURIComponent(typed)}`;
});

$('rRetry').addEventListener('click', () => {
  connect();
});

/* --- PWA --- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* ignora */ });
  });
}

/* Avvio */
connect();
