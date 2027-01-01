'use strict';

/* ==================================================================
   Festival della Canzone — sala locale (senza server).
   Sul sito pubblicato (GitHub Pages) non c'è un server: il palco usa
   una sala nel browser. Voti di prova, timer, classifica, storico,
   media olimpica, riapertura e vincitore funzionano lo stesso.
   I telefoni possono votare solo con il server locale (computer o
   programma desktop): lì questa funzione resta spenta.
   Si carica dopo backup.js e prima di app.js (patch di fetch).
   ================================================================== */

(function () {
  if (!window.fetch) return;

  const STORE = 'fdc_sala_locale_v1';
  const TTL = 12 * 60 * 60 * 1000;
  const MAX_VOTERS = 1000;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const realFetch = window.fetch.bind(window);
  const RealEventSource = window.EventSource;

  let localMode = false;
  let modePromise = null;
  let sala = null;
  let timerId = null;
  const clients = new Set();

  const byId = (id) => document.getElementById(id);

  function cleanText(value, max = 80) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  }

  function json(status, data) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  function pathOf(url) {
    try { return new URL(url, location.href).pathname; } catch { return String(url || ''); }
  }

  function matchRoom(url) {
    const m = /\/api\/rooms\/([A-Za-z0-9]{1,8})(?:\/(events|open|close|vote|reset|show|reopen|discard|timer))?$/.exec(pathOf(url));
    if (!m) return null;
    return { code: m[1].toUpperCase(), action: m[2] || '' };
  }

  /* --- memoria della sala nel browser --- */

  function loadSala() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved && typeof saved === 'object' && saved.code) return saved;
    } catch { /* memoria non disponibile */ }
    return null;
  }

  function storeSala() {
    if (!sala) return;
    sala.updatedAt = Date.now();
    try { localStorage.setItem(STORE, JSON.stringify(sala)); } catch { /* memoria piena: resta in questa pagina */ }
  }

  function newCode() {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }

  function newSala() {
    return {
      code: newCode(),
      hostKey: Math.random().toString(36).slice(2) + Date.now().toString(36),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sessionId: 0,
      open: false,
      deadline: null,
      showVotes: false,
      contestant: null,
      votes: {},
      lastTally: null,
      ranking: [],
      history: [],
    };
  }

  /* --- conteggi, come nel server --- */

  function olympicAvgOf(scores) {
    if (!scores || scores.length < 3) return null;
    const sorted = scores.slice().sort((a, b) => a - b);
    const trimmed = sorted.slice(1, -1);
    const sum = trimmed.reduce((a, b) => a + b, 0);
    return Math.round((sum / trimmed.length) * 100) / 100;
  }

  function tallyOf(room) {
    const votes = Object.values(room.votes || {});
    const dist = Array(10).fill(0);
    let sum = 0;
    const scores = [];
    for (const v of votes) {
      dist[v.score - 1]++;
      sum += v.score;
      scores.push(v.score);
    }
    const count = votes.length;
    return {
      count,
      avg: count ? Math.round((sum / count) * 100) / 100 : null,
      avgOlympic: olympicAvgOf(scores),
      dist,
    };
  }

  function publicState(room) {
    const t = tallyOf(room);
    return {
      code: room.code,
      sessionId: room.sessionId,
      open: room.open,
      contestant: room.contestant,
      count: t.count,
      avg: t.avg,
      dist: t.dist,
      lastTally: room.lastTally,
      ranking: room.ranking || [],
      history: (room.history || []).map((h) => ({ ...h, votes: room.showVotes ? h.votes : [] })),
      remainingMs: room.open && room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
      showVotes: Boolean(room.showVotes),
      votes: room.showVotes
        ? Object.values(room.votes || {})
            .map((v) => ({ name: v.name || '', score: v.score, at: v.at }))
            .sort((a, b) => a.at - b.at)
        : [],
    };
  }

  function notify(room) {
    const payload = JSON.stringify(publicState(room));
    for (const client of Array.from(clients)) {
      if (client._code !== room.code) continue;
      try {
        if (typeof client.onmessage === 'function') client.onmessage({ data: payload });
      } catch { /* ignora */ }
    }
  }

  function touch(room) {
    storeSala();
    if (room) notify(room);
  }

  /* --- timer e chiusura --- */

  function clearTimer() {
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleClose(room) {
    clearTimer();
    if (!room.open || !room.deadline) return;
    const ms = Math.max(0, room.deadline - Date.now());
    timerId = setTimeout(() => {
      timerId = null;
      expire(room);
      if (room.open) scheduleClose(room);
    }, Math.min(ms + 25, 3600 * 1000));
  }

  function closeRoom(room) {
    clearTimer();
    room.deadline = null;
    if (!room.open) return false;
    const t = tallyOf(room);
    room.open = false;
    const entry = {
      id: room.sessionId,
      name: room.contestant ? room.contestant.name : 'Cantante',
      avatarId: room.contestant ? room.contestant.avatarId || '' : '',
      genre: room.contestant ? room.contestant.genre : '',
      scene: room.contestant ? room.contestant.scene || '' : '',
      song: room.contestant ? room.contestant.song : '',
      avg: t.avg,
      avgOlympic: t.avgOlympic,
      count: t.count,
      dist: t.dist,
      at: Date.now(),
    };
    room.lastTally = entry;
    if (t.count > 0) {
      room.ranking = room.ranking || [];
      room.ranking.push(entry);
      room.ranking.sort((a, b) => (b.avg - a.avg) || (b.count - a.count) || (a.at - b.at));
      if (room.ranking.length > 50) room.ranking.length = 50;
      const voteList = Object.values(room.votes || {})
        .map((v) => ({ name: v.name || '', score: v.score, at: v.at }))
        .sort((a, b) => a.at - b.at);
      room.history = room.history || [];
      room.history.push({ ...entry, closedAt: entry.at, votes: voteList });
      if (room.history.length > 100) room.history.splice(0, room.history.length - 100);
    }
    touch(room);
    return true;
  }

  function expire(room) {
    if (room.open && room.deadline && Date.now() >= room.deadline) closeRoom(room);
  }

  /* --- avviso nella scheda della giuria --- */

  function markLocalUi() {
    const card = document.querySelector('.qr-card');
    if (!card || byId('localSalaNote')) return;
    for (const id of ['qrBox', 'copyLink']) {
      const el = byId(id);
      if (el) el.style.display = 'none';
    }
    card.querySelectorAll('.qr-code, .qr-url, .qr-help').forEach((el) => { el.style.display = 'none'; });
    const title = card.querySelector('.card-title');
    if (title) title.textContent = 'Giuria in sala (senza server)';
    const note = document.createElement('p');
    note.id = 'localSalaNote';
    note.className = 'qr-help';
    note.innerHTML = "Versione online senza server: la giuria vota con <b>▶ Prova giuria</b> qui a fianco. Per far votare gli smartphone avvia il gioco sul computer o usa il programma desktop.";
    card.appendChild(note);
  }

  /* --- risposte locali alle stesse richieste del server --- */

  function handleLocal(m, init) {
    const method = (init && init.method) || 'GET';
    let body = {};
    if (init && typeof init.body === 'string') {
      try { body = JSON.parse(init.body) || {}; } catch { body = {}; }
    }

    // Nuova sala
    if (!m.code) {
      if (method !== 'POST') return json(405, { error: 'Metodo non consentito' });
      sala = newSala();
      storeSala();
      markLocalUi();
      return json(201, { code: sala.code, hostKey: sala.hostKey });
    }

    if (!sala || sala.code !== m.code) {
      const saved = loadSala();
      if (saved && saved.code === m.code) sala = saved;
    }
    if (!sala || sala.code !== m.code) return json(404, { error: 'Sala non trovata' });
    if (Date.now() - (sala.updatedAt || 0) > TTL) {
      sala = null;
      return json(404, { error: 'Sala non trovata' });
    }

    expire(sala);
    markLocalUi();

    if (!m.action && method === 'GET') return json(200, publicState(sala));
    if (method !== 'POST') return json(405, { error: 'Metodo non consentito' });

    const hostOk = typeof body.hostKey === 'string' && body.hostKey === sala.hostKey;

    if (m.action === 'open') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      const c = body.contestant && typeof body.contestant === 'object' ? body.contestant : {};
      clearTimer();
      sala.deadline = null;
      sala.sessionId += 1;
      sala.open = true;
      sala.votes = {};
      sala.lastTally = null;
      sala.contestant = {
        name: cleanText(c.name, 60) || 'Cantante',
        avatarId: cleanText(c.avatarId, 24),
        genre: cleanText(c.genre, 40),
        scene: cleanText(c.scene, 60),
        song: cleanText(c.song, 90),
      };
      touch(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'close') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      closeRoom(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'reopen') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      if (sala.open) return json(200, publicState(sala));
      if (!sala.lastTally) return json(409, { error: 'Nessuna votazione da riaprire' });
      const id = sala.lastTally.id;
      sala.ranking = (sala.ranking || []).filter((r) => r.id !== id);
      sala.history = (sala.history || []).filter((h) => h.id !== id);
      sala.open = true;
      sala.lastTally = null;
      sala.deadline = null;
      clearTimer();
      touch(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'discard') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      if (sala.open) return json(409, { error: 'Prima chiudi le votazioni' });
      if (!sala.lastTally) return json(409, { error: 'Nessun risultato da togliere' });
      const id = sala.lastTally.id;
      sala.ranking = (sala.ranking || []).filter((r) => r.id !== id);
      sala.history = (sala.history || []).filter((h) => h.id !== id);
      sala.lastTally = null;
      sala.votes = {};
      sala.deadline = null;
      clearTimer();
      touch(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'timer') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      expire(sala);
      if (!sala.open) return json(409, { error: 'Le votazioni non sono aperte' });
      const secs = Number(body.seconds);
      if (body.seconds == null || !Number.isFinite(secs) || secs <= 0) {
        sala.deadline = null;
        clearTimer();
      } else {
        const clamped = Math.min(3600, Math.max(5, Math.round(secs)));
        sala.deadline = Date.now() + clamped * 1000;
        scheduleClose(sala);
      }
      touch(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'vote') {
      expire(sala);
      if (!sala.open) return json(409, { error: 'Le votazioni sono chiuse' });
      const voterId = cleanText(body.voterId, 64);
      const voterName = cleanText(body.name, 24);
      const score = Number(body.score);
      if (!voterId) return json(400, { error: 'Giurato non identificato' });
      if (!Number.isInteger(score) || score < 1 || score > 10) {
        return json(400, { error: 'Il voto deve essere un numero intero da 1 a 10' });
      }
      if (!sala.votes[voterId] && Object.keys(sala.votes).length >= MAX_VOTERS) {
        return json(429, { error: 'Troppi giurati in questa sala' });
      }
      sala.votes[voterId] = { score, at: Date.now(), name: voterName };
      touch(sala);
      return json(200, { ok: true, score, count: tallyOf(sala).count });
    }

    if (m.action === 'show') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      sala.showVotes = Boolean(body.showVotes);
      touch(sala);
      return json(200, publicState(sala));
    }

    if (m.action === 'reset') {
      if (!hostOk) return json(403, { error: 'Chiave del palco non valida' });
      clearTimer();
      sala.deadline = null;
      sala.ranking = [];
      sala.history = [];
      sala.lastTally = null;
      sala.votes = {};
      sala.showVotes = false;
      touch(sala);
      return json(200, publicState(sala));
    }

    return json(404, { error: 'Azione non trovata' });
  }

  /* --- c'è il server? --- */

  function mode() {
    if (!modePromise) {
      modePromise = (async () => {
        try {
          const res = await realFetch('api/network', { cache: 'no-store' });
          if (res && res.ok) {
            const data = await res.json().catch(() => null);
            if (data && Array.isArray(data.addresses)) return 'server';
          }
        } catch { /* niente server: si gioca in sala locale */ }
        localMode = true;
        return 'locale';
      })();
    }
    return modePromise;
  }

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/\/api\//.test(pathOf(url))) {
      const kind = await mode();
      if (kind === 'locale') {
        const m = matchRoom(url);
        if (m) return handleLocal(m, init);
        if (/\/api\/rooms\/?$/.test(pathOf(url))) return handleLocal({ code: '', action: '' }, init);
      }
    }
    return realFetch(input, init);
  };

  /* --- eventi in tempo reale: finti, ma con le stesse risposte --- */

  function LocalEventSource(url) {
    this.url = String(url);
    this.readyState = 1;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    const m = matchRoom(this.url);
    this._code = m ? m.code : '';
    clients.add(this);
    setTimeout(() => {
      if (typeof this.onopen === 'function') this.onopen({});
      if (sala && sala.code === this._code && typeof this.onmessage === 'function') {
        this.onmessage({ data: JSON.stringify(publicState(sala)) });
      }
    }, 0);
  }

  LocalEventSource.prototype.close = function () {
    clients.delete(this);
    this.readyState = 2;
  };

  LocalEventSource.prototype.addEventListener = function (type, fn) {
    if (type === 'message') this.onmessage = fn;
    else if (type === 'open') this.onopen = fn;
    else if (type === 'error') this.onerror = fn;
  };

  if (RealEventSource) {
    window.EventSource = function (url, opts) {
      const m = matchRoom(url);
      if (m && m.action === 'events' && localMode) return new LocalEventSource(url);
      return new RealEventSource(url, opts);
    };
  }
})();
