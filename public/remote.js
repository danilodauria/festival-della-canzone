'use strict';

/* ==================================================================
   Festival della Canzone — telecomando della giuria (smartphone)
   ================================================================== */

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
let code = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
let state = null;
let es = null;
let sending = false;
let vote = { sessionId: null, selected: null, sent: null };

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
        vote = { sessionId: data.sessionId ?? null, selected: data.selected ?? null, sent: data.sent ?? null };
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
    if (!state || !state.open) return;
    vote.selected = n;
    $('rMsg').textContent = '';
    updateVoteUi();
  });
  scoresEl.appendChild(b);
}

function updateVoteUi() {
  const open = Boolean(state && state.open);
  scoresEl.querySelectorAll('.r-score').forEach((b) => {
    const n = Number(b.dataset.score);
    b.classList.toggle('sel', vote.selected === n);
    b.classList.toggle('sent', vote.sent === n);
    b.disabled = !open;
  });

  const btn = $('rSend');
  if (!open) {
    btn.disabled = true;
  } else if (vote.selected == null) {
    btn.disabled = true;
    btn.textContent = 'Scegli un voto';
  } else if (vote.sent === vote.selected) {
    btn.disabled = true;
    btn.textContent = 'Voto inviato ✓';
  } else if (vote.sent == null) {
    btn.disabled = false;
    btn.textContent = 'Invia voto';
  } else {
    btn.disabled = false;
    btn.textContent = 'Cambia voto';
  }

  if (vote.sent != null) {
    $('rMsg').textContent = `Il tuo voto: ${vote.sent}`;
  } else if (state && state.open) {
    $('rMsg').textContent = '';
  }
}

/* --- disegna lo stato ricevuto dal palco --- */

function applyState(s) {
  state = s;

  $('rRoomCode').textContent = s.code;

  // Nuova esibizione: azzera il voto locale
  if (vote.sessionId !== s.sessionId) {
    vote = { sessionId: s.sessionId, selected: null, sent: null };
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
    return;
  }

  // Votazioni chiuse o in attesa
  statusEl.classList.remove('open');
  voteBox.hidden = true;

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
}

/* --- connessione --- */

async function connect() {
  if (!code) {
    show('join');
    return;
  }
  show('main');
  $('rRoomCode').textContent = code;
  $('rStatus').textContent = 'Connessione…';
  loadVote();

  try {
    const res = await fetch(`api/rooms/${code}`, { cache: 'no-store' });
    if (res.status === 404) {
      show('error');
      $('rErrorText').textContent = 'La sala non esiste più. Controlla il codice o fai mostrare di nuovo il QR sul palco.';
      return;
    }
    if (!res.ok) throw new Error('http');
    applyState(await res.json());
  } catch {
    $('rStatus').textContent = 'Server non raggiungibile. Riprovo…';
  }

  if (es) es.close();
  es = new EventSource(`api/rooms/${code}/events`);
  es.onopen = () => {
    if ($('rStatus').textContent.startsWith('Server non raggiungibile')) {
      $('rStatus').textContent = 'Connessione ripristinata';
    }
  };
  es.onmessage = (ev) => {
    try {
      applyState(JSON.parse(ev.data));
    } catch { /* messaggio non valido: ignora */ }
  };
  es.onerror = () => {
    if (state && state.open) return; // EventSource riprova da solo
    $('rStatus').textContent = 'Connessione persa, riprovo…';
  };
}

/* --- invio voto --- */

$('rSend').addEventListener('click', async () => {
  if (sending || !state || !state.open || vote.selected == null) return;
  sending = true;
  const btn = $('rSend');
  btn.disabled = true;
  try {
    const res = await fetch(`api/rooms/${code}/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voterId, score: vote.selected }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      vote.sent = vote.selected;
      saveVote();
      $('rMsg').textContent = `Voto registrato: ${vote.sent}`;
      updateVoteUi();
    } else if (res.status === 409) {
      $('rMsg').textContent = 'Le votazioni sono appena state chiuse.';
      try {
        const fresh = await fetch(`api/rooms/${code}`, { cache: 'no-store' });
        if (fresh.ok) applyState(await fresh.json());
      } catch { /* ignora */ }
    } else {
      $('rMsg').textContent = data.error || 'Invio non riuscito. Riprova.';
      btn.disabled = false;
    }
  } catch {
    $('rMsg').textContent = 'Nessuna connessione. Riprova tra poco.';
    btn.disabled = false;
  } finally {
    sending = false;
  }
});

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
