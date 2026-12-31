/*
 * Festival della Canzone — server locale.
 * Serve la PWA (cartella public/) e offre le API per la giuria da casa:
 * stanze, voti via smartphone, eventi in tempo reale (SSE).
 * Nessuna dipendenza esterna: si avvia con `node server.mjs` oppure da Electron.
 */
import { createServer } from 'node:http';
import { readFile, stat, writeFile, rename, mkdir } from 'node:fs/promises';
import { writeFileSync, renameSync } from 'node:fs';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { renderDemoWav } from './lib/demo-audio.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

/* ------------------------------------------------------------------
   Stanze della giuria (in memoria)
   ------------------------------------------------------------------ */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 12 * 60 * 60 * 1000; // 12 ore
const MAX_VOTERS = 1000;
const MAX_BODY = 64 * 1024;

/** @type {Map<string, any>} */
const rooms = new Map();

function newRoomCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  throw new Error('Nessun codice stanza disponibile');
}

function cleanText(value, max = 80) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/* Media olimpica: si scartano il voto più alto e il più basso (servono almeno 3 voti). */
function olympicAvgOf(scores) {
  if (!scores || scores.length < 3) return null;
  const sorted = scores.slice().sort((a, b) => a - b);
  const trimmed = sorted.slice(1, -1);
  const sum = trimmed.reduce((a, b) => a + b, 0);
  return Math.round((sum / trimmed.length) * 100) / 100;
}

function tallyOf(room) {
  const votes = Object.values(room.votes);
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
    ranking: room.ranking,
    // Storico delle esibizioni chiuse, con i voti singoli solo se il palco li mostra.
    history: (room.history || []).map((h) => ({ ...h, votes: room.showVotes ? h.votes : [] })),
    remainingMs: room.open && room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
    showVotes: Boolean(room.showVotes),
    votes: room.showVotes
      ? Object.values(room.votes)
          .map((v) => ({ name: v.name || '', score: v.score, at: v.at }))
          .sort((a, b) => a.at - b.at)
      : [],
  };
}

function broadcast(room) {
  room.updatedAt = Date.now();
  scheduleSave();
  if (!room.clients.size) return;
  const payload = `data: ${JSON.stringify(publicState(room))}\n\n`;
  for (const res of room.clients) {
    try {
      res.write(payload);
    } catch {
      room.clients.delete(res);
    }
  }
}

function clearRoomTimer(room) {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

/** Chiude le votazioni, registra il risultato in classifica e avvisa i telefoni. */
function closeRoom(room) {
  clearRoomTimer(room);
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
    room.ranking.push(entry);
    room.ranking.sort((a, b) => (b.avg - a.avg) || (b.count - a.count) || (a.at - b.at));
    if (room.ranking.length > 50) room.ranking.length = 50;
    const voteList = Object.values(room.votes)
      .map((v) => ({ name: v.name || '', score: v.score, at: v.at }))
      .sort((a, b) => a.at - b.at);
    room.history = room.history || [];
    room.history.push({ ...entry, closedAt: entry.at, votes: voteList });
    if (room.history.length > 100) room.history.splice(0, room.history.length - 100);
  }
  broadcast(room);
  return true;
}

function scheduleRoomClose(room) {
  clearRoomTimer(room);
  if (!room.open || !room.deadline) return;
  const ms = Math.max(0, room.deadline - Date.now());
  room.timer = setTimeout(() => {
    room.timer = null;
    if (!room.open || !room.deadline) return;
    if (Date.now() >= room.deadline - 20) closeRoom(room);
    else scheduleRoomClose(room);
  }, Math.min(ms + 25, 3600 * 1000));
  if (room.timer.unref) room.timer.unref();
}

function expireRoom(room) {
  if (room.open && room.deadline && Date.now() >= room.deadline) closeRoom(room);
}

function getRoom(code) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) return null;
  room.updatedAt = Date.now();
  expireRoom(room);
  return room;
}

// Pulizia periodica delle stanze abbandonate
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [code, room] of rooms) {
    if (now - room.updatedAt > ROOM_TTL_MS) {
      clearRoomTimer(room);
      for (const res of room.clients) {
        try { res.end(); } catch { /* ignora */ }
      }
      rooms.delete(code);
      changed = true;
    }
  }
  if (changed) scheduleSave();
}, 30 * 60 * 1000).unref();

/* ------------------------------------------------------------------
   Salvataggio delle stanze su disco
   Serve a riprendere la partita dopo un riavvio del server o del
   programma desktop. Le stanze scadute non si salvano.
   ------------------------------------------------------------------ */

let dataFile = null;
let saveTimer = null;

function roomsSnapshot() {
  const now = Date.now();
  const list = [];
  for (const room of rooms.values()) {
    if (now - room.updatedAt > ROOM_TTL_MS) continue;
    list.push({
      code: room.code,
      hostKey: room.hostKey,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      sessionId: room.sessionId,
      open: room.open,
      deadline: room.deadline || null,
      showVotes: Boolean(room.showVotes),
      contestant: room.contestant,
      votes: room.votes,
      lastTally: room.lastTally,
      ranking: room.ranking,
      history: room.history || [],
    });
  }
  return JSON.stringify({ savedAt: now, rooms: list });
}

function saveRoomsSync() {
  if (!dataFile) return;
  try {
    const tmp = dataFile + '.tmp';
    writeFileSync(tmp, roomsSnapshot(), 'utf8');
    renameSync(tmp, dataFile);
  } catch { /* disco non disponibile: si continua in memoria */ }
}

function scheduleSave() {
  if (!dataFile || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveRoomsSync();
  }, 200);
  if (saveTimer.unref) saveTimer.unref();
}

async function loadRooms() {
  if (!dataFile) return;
  try {
    const parsed = JSON.parse(await readFile(dataFile, 'utf8'));
    const now = Date.now();
    for (const r of parsed.rooms || []) {
      if (!r || typeof r.code !== 'string' || typeof r.hostKey !== 'string') continue;
      if (now - Number(r.updatedAt || 0) > ROOM_TTL_MS) continue;
      rooms.set(r.code, {
        code: r.code,
        hostKey: r.hostKey,
        createdAt: Number(r.createdAt) || now,
        updatedAt: Number(r.updatedAt) || now,
        sessionId: Number(r.sessionId) || 0,
        open: Boolean(r.open),
        deadline: Number(r.deadline) || null,
        showVotes: Boolean(r.showVotes),
        contestant: r.contestant || null,
        votes: Object.assign(Object.create(null), r.votes || {}),
        lastTally: r.lastTally || null,
        ranking: Array.isArray(r.ranking) ? r.ranking : [],
        history: Array.isArray(r.history) ? r.history : [],
        clients: new Set(),
        timer: null,
      });
    }
    for (const room of rooms.values()) {
      if (room.open && room.deadline) {
        if (room.deadline <= Date.now()) expireRoom(room);
        else scheduleRoomClose(room);
      }
    }
  } catch { /* nessun file salvato: si parte da zero */ }
}

process.on('exit', () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveRoomsSync();
});

/* ------------------------------------------------------------------
   Utilità HTTP
   ------------------------------------------------------------------ */

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': MIME['.json'],
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolvePromise, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Body troppo grande'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolvePromise({});
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolvePromise(data && typeof data === 'object' ? data : {});
      } catch {
        reject(Object.assign(new Error('JSON non valido'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function hostOk(room, body) {
  return typeof body.hostKey === 'string' && body.hostKey === room.hostKey;
}

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method || 'GET';

  // Rete locale: serve a Electron per mostrare il QR con l'indirizzo giusto
  if (pathname === '/api/network') {
    const addresses = [];
    for (const list of Object.values(networkInterfaces())) {
      for (const ni of list || []) {
        if (ni.family === 'IPv4' && !ni.internal) addresses.push(ni.address);
      }
    }
    return sendJson(res, 200, { port: req.socket.localPort, addresses });
  }

  // Crea una stanza (solo il palco)
  if (pathname === '/api/rooms' && method === 'POST') {
    const code = newRoomCode();
    const room = {
      code,
      hostKey: randomBytes(16).toString('hex'),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sessionId: 0,
      open: false,
      deadline: null,
      showVotes: false,
      contestant: null,
      votes: Object.create(null),
      lastTally: null,
      ranking: [],
      history: [],
      clients: new Set(),
      timer: null,
    };
    rooms.set(code, room);
    scheduleSave();
    return sendJson(res, 201, { code, hostKey: room.hostKey });
  }

  const match = /^\/api\/rooms\/([A-Za-z0-9]{1,8})(?:\/(events|open|close|vote|reset|show|reopen|discard|timer))?$/.exec(pathname);
  if (!match) return sendJson(res, 404, { error: 'Risorsa non trovata' });

  const room = getRoom(match[1]);
  const action = match[2] || '';
  if (!room) return sendJson(res, 404, { error: 'Sala non trovata' });

  // Lettura stato (telecomando e palco)
  if (!action && method === 'GET') {
    return sendJson(res, 200, publicState(room));
  }

  // Eventi in tempo reale (SSE)
  if (action === 'events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: 2500\n`);
    res.write(`data: ${JSON.stringify(publicState(room))}\n\n`);
    room.clients.add(res);
    const ping = setInterval(() => {
      try { res.write(': ping\n\n'); } catch { /* ignora */ }
    }, 20000);
    req.on('close', () => {
      clearInterval(ping);
      room.clients.delete(res);
    });
    return undefined;
  }

  if (method !== 'POST') return sendJson(res, 405, { error: 'Metodo non consentito' });

  let body;
  try {
    body = await readJson(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.message });
  }

  // Apre le votazioni per un'esibizione
  if (action === 'open') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    const c = body.contestant && typeof body.contestant === 'object' ? body.contestant : {};
    clearRoomTimer(room);
    room.deadline = null;
    room.sessionId += 1;
    room.open = true;
    room.votes = Object.create(null);
    room.lastTally = null;
    room.contestant = {
      name: cleanText(c.name, 60) || 'Cantante',
      avatarId: cleanText(c.avatarId, 24),
      genre: cleanText(c.genre, 40),
      scene: cleanText(c.scene, 60),
      song: cleanText(c.song, 90),
    };
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  // Chiude le votazioni e registra il risultato in classifica
  if (action === 'close') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    closeRoom(room);
    return sendJson(res, 200, publicState(room));
  }

  // Riapre l'ultima votazione chiusa e toglie il suo risultato dalla classifica
  if (action === 'reopen') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    if (room.open) return sendJson(res, 200, publicState(room));
    if (!room.lastTally) return sendJson(res, 409, { error: 'Nessuna votazione da riaprire' });
    const id = room.lastTally.id;
    room.ranking = room.ranking.filter((r) => r.id !== id);
    room.history = (room.history || []).filter((h) => h.id !== id);
    room.open = true;
    room.lastTally = null;
    room.deadline = null;
    clearRoomTimer(room);
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  // Toglie l'ultimo risultato dalla classifica (senza riaprire le votazioni)
  if (action === 'discard') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    if (room.open) return sendJson(res, 409, { error: 'Prima chiudi le votazioni' });
    if (!room.lastTally) return sendJson(res, 409, { error: 'Nessun risultato da togliere' });
    const id = room.lastTally.id;
    room.ranking = room.ranking.filter((r) => r.id !== id);
    room.history = (room.history || []).filter((h) => h.id !== id);
    room.lastTally = null;
    room.votes = Object.create(null);
    room.deadline = null;
    clearRoomTimer(room);
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  // Timer delle votazioni: chiude da solo quando scade il tempo
  if (action === 'timer') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    expireRoom(room);
    if (!room.open) return sendJson(res, 409, { error: 'Le votazioni non sono aperte' });
    const secs = Number(body.seconds);
    if (body.seconds == null || !Number.isFinite(secs) || secs <= 0) {
      room.deadline = null;
      clearRoomTimer(room);
    } else {
      const clamped = Math.min(3600, Math.max(5, Math.round(secs)));
      room.deadline = Date.now() + clamped * 1000;
      scheduleRoomClose(room);
    }
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  // Voto di un giurato (dal telecomando)
  if (action === 'vote') {
    expireRoom(room);
    if (!room.open) return sendJson(res, 409, { error: 'Le votazioni sono chiuse' });
    const voterId = cleanText(body.voterId, 64);
    const voterName = cleanText(body.name, 24);
    const score = Number(body.score);
    if (!voterId) return sendJson(res, 400, { error: 'Giurato non identificato' });
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return sendJson(res, 400, { error: 'Il voto deve essere un numero intero da 1 a 10' });
    }
    if (!room.votes[voterId] && Object.keys(room.votes).length >= MAX_VOTERS) {
      return sendJson(res, 429, { error: 'Troppi giurati in questa sala' });
    }
    room.votes[voterId] = { score, at: Date.now(), name: voterName };
    broadcast(room);
    return sendJson(res, 200, { ok: true, score, count: tallyOf(room).count });
  }

  // Mostra o nasconde i voti singoli con i nomi dei giurati
  if (action === 'show') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    room.showVotes = Boolean(body.showVotes);
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  // Azzera la classifica del festival
  if (action === 'reset') {
    if (!hostOk(room, body)) return sendJson(res, 403, { error: 'Chiave del palco non valida' });
    clearRoomTimer(room);
    room.deadline = null;
    room.ranking = [];
    room.history = [];
    room.lastTally = null;
    room.votes = Object.create(null);
    room.showVotes = false;
    broadcast(room);
    return sendJson(res, 200, publicState(room));
  }

  return sendJson(res, 404, { error: 'Azione non trovata' });
}

/* ------------------------------------------------------------------
   File statici (con supporto alle richieste parziali per l'audio)
   ------------------------------------------------------------------ */

/** Invia dati binari con supporto alle richieste parziali (Range). */
function sendWithRange(req, res, data, type) {
  const headers = {
    'Content-Type': type,
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
  };
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] !== '' || m[2] !== '')) {
      let start;
      let end;
      if (m[1] === '') {
        start = Math.max(0, data.length - parseInt(m[2], 10));
        end = data.length - 1;
      } else {
        start = parseInt(m[1], 10);
        end = m[2] === '' ? data.length - 1 : Math.min(parseInt(m[2], 10), data.length - 1);
      }
      if (start > end || start >= data.length) {
        res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }).end();
        return;
      }
      const chunk = data.subarray(start, end + 1);
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${data.length}`,
        'Content-Length': chunk.length,
      });
      res.end(req.method === 'HEAD' ? undefined : chunk);
      return;
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}

let demoWavCache = null;

async function handleStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';

  // Brano di prova: generato in memoria, nessun file audio nel progetto
  if (pathname === '/audio/demo-palco.wav') {
    if (!demoWavCache) demoWavCache = renderDemoWav();
    sendWithRange(req, res, demoWavCache, 'audio/wav');
    return;
  }

  const filePath = normalize(join(ROOT, pathname));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  let info;
  try {
    info = await stat(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  if (!info.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }

  const data = await readFile(filePath);
  const headers = {
    'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Accept-Ranges': 'bytes',
  };

  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] !== '' || m[2] !== '')) {
      let start;
      let end;
      if (m[1] === '') {
        start = Math.max(0, data.length - parseInt(m[2], 10));
        end = data.length - 1;
      } else {
        start = parseInt(m[1], 10);
        end = m[2] === '' ? data.length - 1 : Math.min(parseInt(m[2], 10), data.length - 1);
      }
      if (start > end || start >= data.length) {
        res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }).end();
        return;
      }
      const chunk = data.subarray(start, end + 1);
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${data.length}`,
        'Content-Length': chunk.length,
      });
      res.end(req.method === 'HEAD' ? undefined : chunk);
      return;
    }
  }

  res.writeHead(200, { ...headers, 'Content-Length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}

/* ------------------------------------------------------------------
   Server
   ------------------------------------------------------------------ */

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await handleStatic(req, res, url);
    }
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Errore interno');
    } else {
      try { res.end(); } catch { /* ignora */ }
    }
    console.error(err);
  }
});

/**
 * Avvia il server.
 * @param {{port?: number, host?: string, quiet?: boolean, dataDir?: string | null}} [options]
 *   dataDir: cartella del file `rooms.json`; `null` disattiva il salvataggio su disco.
 * @returns {Promise<{server: import('node:http').Server, port: number}>}
 */
export async function startServer({ port = Number(process.env.PORT || 3008), host = '0.0.0.0', quiet = false, dataDir } = {}) {
  const dir = dataDir === undefined
    ? (process.env.FESTIVAL_DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), '.data'))
    : dataDir;
  dataFile = dir ? join(dir, 'rooms.json') : null;
  if (dataFile) {
    try { await mkdir(dir, { recursive: true }); } catch { dataFile = null; }
  }
  await loadRooms();
  return new Promise((resolvePromise, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      const actualPort = server.address().port;
      if (!quiet) console.log(`Festival della Canzone pronto su http://localhost:${actualPort}`);
      resolvePromise({ server, port: actualPort });
    });
  });
}

// Avvio diretto: `node server.mjs`
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer().catch((err) => {
    console.error('Avvio non riuscito:', err.message);
    process.exit(1);
  });
}
