/*
 * Test automatici del server del Festival della Canzone.
 * Si avviano con `node --test` (nessuna dipendenza esterna).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.mjs';

let srv;
let base;
let dataDir;

test.before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'fdc-test-'));
  srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true, dataDir });
  base = `http://127.0.0.1:${srv.port}`;
});

test.after(async () => {
  await new Promise((resolve) => srv.server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
});

async function post(path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function getRoom(code) {
  const res = await fetch(`${base}/api/rooms/${code}`);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function newRoom() {
  const r = await post('/api/rooms');
  assert.equal(r.status, 201);
  return r.data;
}

const CONTESTANT = {
  name: 'Nonna Rosa',
  avatarId: 'luna',
  genre: 'Pop',
  scene: 'Arena',
  sceneId: 'arena',
  song: 'Luci sul palco',
};

test('sala, voti, chiusura e classifica', async () => {
  const room = await newRoom();
  const opened = await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  assert.equal(opened.status, 200);
  assert.equal(opened.data.open, true);

  let r = await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 8, name: 'Giulia' });
  assert.equal(r.status, 200);
  r = await post(`/api/rooms/${room.code}/vote`, { voterId: 'g2', score: 6, name: 'Luca' });
  assert.equal(r.status, 200);

  r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  assert.equal(r.status, 200);
  assert.equal(r.data.open, false);
  assert.equal(r.data.lastTally.count, 2);
  assert.equal(r.data.lastTally.avg, 7);
  assert.equal(r.data.ranking.length, 1);
  const entry = r.data.ranking[0];
  assert.equal(entry.name, 'Nonna Rosa');
  assert.equal(entry.avatarId, 'luna');
  assert.equal(entry.song, 'Luci sul palco');
  assert.equal(entry.count, 2);

  // I voti singoli restano segreti finché il palco non li mostra.
  assert.equal(r.data.showVotes, false);
  assert.deepEqual(r.data.votes, []);

  // Votazioni chiuse: un altro voto viene rifiutato.
  r = await post(`/api/rooms/${room.code}/vote`, { voterId: 'g3', score: 5 });
  assert.equal(r.status, 409);

  // Voto non valido.
  const room2 = await newRoom();
  await post(`/api/rooms/${room2.code}/open`, { hostKey: room2.hostKey, contestant: CONTESTANT });
  r = await post(`/api/rooms/${room2.code}/vote`, { voterId: 'g1', score: 11 });
  assert.equal(r.status, 400);
});

test('voti singoli: mostra, nascondi e chiave del palco', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 9, name: 'Giulia' });

  let r = await post(`/api/rooms/${room.code}/show`, { hostKey: room.hostKey, showVotes: true });
  assert.equal(r.status, 200);
  assert.equal(r.data.showVotes, true);
  assert.equal(r.data.votes.length, 1);
  assert.equal(r.data.votes[0].name, 'Giulia');
  assert.equal(r.data.votes[0].score, 9);

  r = await post(`/api/rooms/${room.code}/show`, { hostKey: 'chiave-sbagliata', showVotes: false });
  assert.equal(r.status, 403);

  r = await post(`/api/rooms/${room.code}/show`, { hostKey: room.hostKey, showVotes: false });
  assert.equal(r.data.showVotes, false);
  assert.deepEqual(r.data.votes, []);
});

test('azzera il festival: classifica, voti singoli e visibilita', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 9, name: 'Giulia' });
  await post(`/api/rooms/${room.code}/show`, { hostKey: room.hostKey, showVotes: true });
  await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });

  // Chiave sbagliata: rifiutato, niente cambia.
  let r = await post(`/api/rooms/${room.code}/reset`, { hostKey: 'sbagliata' });
  assert.equal(r.status, 403);

  r = await post(`/api/rooms/${room.code}/reset`, { hostKey: room.hostKey });
  assert.equal(r.status, 200);
  assert.equal(r.data.showVotes, false);
  assert.deepEqual(r.data.votes, []);
  assert.equal(r.data.count, 0);
  assert.equal(r.data.ranking.length, 0);
  assert.equal(r.data.lastTally, null);

  // Anche su disco la sala resta azzerata.
  await new Promise((resolve) => setTimeout(resolve, 350));
  const saved = JSON.parse(await readFile(join(dataDir, 'rooms.json'), 'utf8'));
  const onDisk = saved.rooms.find((x) => x.code === room.code);
  assert.ok(onDisk, 'la sala deve essere salvata su disco');
  assert.equal(onDisk.showVotes, false);
  assert.equal(onDisk.ranking.length, 0);
  assert.equal(onDisk.lastTally, null);
  assert.equal(Object.keys(onDisk.votes).length, 0);
});

test('riapri ultima votazione e togli ultimo risultato', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 6 });
  await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });

  // Riapri: il risultato esce dalla classifica, le votazioni tornano aperte,
  // i voti già dati restano e si possono cambiare.
  let r = await post(`/api/rooms/${room.code}/reopen`, { hostKey: room.hostKey });
  assert.equal(r.status, 200);
  assert.equal(r.data.open, true);
  assert.equal(r.data.ranking.length, 0);
  assert.equal(r.data.lastTally, null);
  assert.equal(r.data.count, 1);
  assert.equal(r.data.sessionId, 1);

  r = await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 9 });
  assert.equal(r.status, 200);
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g2', score: 7 });
  r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  assert.equal(r.data.ranking.length, 1);
  assert.equal(r.data.ranking[0].avg, 8);
  assert.equal(r.data.ranking[0].count, 2);

  // Togli l'ultimo risultato: esce dalla classifica e i voti si perdono.
  r = await post(`/api/rooms/${room.code}/discard`, { hostKey: room.hostKey });
  assert.equal(r.status, 200);
  assert.equal(r.data.ranking.length, 0);
  assert.equal(r.data.lastTally, null);
  assert.equal(r.data.count, 0);
  assert.equal(r.data.open, false);

  // Niente da riaprire o togliere: errore chiaro.
  assert.equal((await post(`/api/rooms/${room.code}/reopen`, { hostKey: room.hostKey })).status, 409);
  assert.equal((await post(`/api/rooms/${room.code}/discard`, { hostKey: room.hostKey })).status, 409);
  assert.equal((await post(`/api/rooms/${room.code}/reopen`, { hostKey: 'sbagliata' })).status, 403);
});

test('timer votazioni: conta alla rovescia e chiude da solo', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 8, name: 'Giulia' });

  // Timer con votazioni chiuse: rifiutato.
  const room2 = await newRoom();
  assert.equal((await post(`/api/rooms/${room2.code}/timer`, { hostKey: room2.hostKey, seconds: 60 })).status, 409);

  let r = await post(`/api/rooms/${room.code}/timer`, { hostKey: 'sbagliata', seconds: 60 });
  assert.equal(r.status, 403);

  r = await post(`/api/rooms/${room.code}/timer`, { hostKey: room.hostKey, seconds: 5 });
  assert.equal(r.status, 200);
  assert.equal(r.data.open, true);
  assert.ok(r.data.remainingMs > 0 && r.data.remainingMs <= 5000, 'tempo rimasto valido');

  // Si può togliere il timer.
  r = await post(`/api/rooms/${room.code}/timer`, { hostKey: room.hostKey, seconds: null });
  assert.equal(r.status, 200);
  assert.equal(r.data.remainingMs, null);
  assert.equal(r.data.open, true);

  // Con il timer, dopo la scadenza le votazioni si chiudono da sole.
  r = await post(`/api/rooms/${room.code}/timer`, { hostKey: room.hostKey, seconds: 5 });
  assert.equal(r.status, 200);
  await new Promise((resolve) => setTimeout(resolve, 5400));
  const state = await getRoom(room.code);
  assert.equal(state.data.open, false);
  assert.equal(state.data.lastTally.count, 1);
  assert.equal(state.data.ranking.length, 1);
  assert.equal(state.data.remainingMs, null);
  assert.equal(state.data.ranking[0].name, 'Nonna Rosa');
});

test('sala inesistente e metodi non validi', async () => {
  const res = await fetch(`${base}/api/rooms/ZZZZZ`);
  assert.equal(res.status, 404);
  const r = await post('/api/rooms/ZZZZZ/open', { hostKey: 'x' });
  assert.equal(r.status, 404);
});
