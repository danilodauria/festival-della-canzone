/*
 * Test automatici delle funzioni in più della sala:
 * storico delle esibizioni, media olimpica, riapertura e azzeramento.
 * Si avviano con `node --test` (nessuna dipendenza esterna).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.mjs';

let srv;
let base;
let dataDir;

test.before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'fdc-extra-'));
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

test('media olimpica: scarta il voto più alto e il più basso', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  // Con due voti la media olimpica non si calcola.
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 4 });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g2', score: 10 });
  let r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  assert.equal(r.data.lastTally.avg, 7);
  assert.equal(r.data.lastTally.avgOlympic, null);

  // Con cinque voti: 2, 8, 8, 9, 10 → si tolgono 2 e 10 → media 8,33.
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: { ...CONTESTANT, name: 'Zio Pino' } });
  for (const [i, score] of [2, 8, 8, 9, 10].entries()) {
    await post(`/api/rooms/${room.code}/vote`, { voterId: `p${i}`, score });
  }
  r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  const zio = r.data.ranking.find((x) => x.name === 'Zio Pino');
  assert.equal(zio.count, 5);
  assert.equal(zio.avg, 7.4);
  assert.equal(zio.avgOlympic, 8.33);
  assert.equal(r.data.history.length, 2);
  assert.equal(r.data.history[1].name, 'Zio Pino');
  assert.equal(r.data.history[1].avgOlympic, 8.33);
});

test('storico: voti singoli solo se il palco li mostra, poi riapertura, scarto e azzeramento', async () => {
  const room = await newRoom();
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 8, name: 'Giulia' });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g2', score: 6, name: 'Luca' });
  let r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });

  // Voti segreti: lo storico c'è, ma senza nomi.
  assert.equal(r.data.history.length, 1);
  assert.deepEqual(r.data.history[0].votes, []);
  assert.equal(r.data.history[0].count, 2);

  // Voti visibili: lo storico mostra i nomi in ordine di arrivo.
  r = await post(`/api/rooms/${room.code}/show`, { hostKey: room.hostKey, showVotes: true });
  assert.equal(r.data.history[0].votes.length, 2);
  assert.equal(r.data.history[0].votes[0].name, 'Giulia');
  assert.equal(r.data.history[0].votes[0].score, 8);
  assert.equal(r.data.history[0].votes[1].name, 'Luca');

  // Riapri: l'esibizione esce anche dallo storico e poi rientra con il nuovo voto.
  r = await post(`/api/rooms/${room.code}/reopen`, { hostKey: room.hostKey });
  assert.equal(r.data.history.length, 0);
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 10, name: 'Giulia' });
  r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  assert.equal(r.data.history.length, 1);
  assert.equal(r.data.history[0].avg, 8);
  // Con due voti la media olimpica non si calcola.
  assert.equal(r.data.history[0].avgOlympic, null);

  // Togli ultimo risultato: esce da classifica e storico.
  r = await post(`/api/rooms/${room.code}/discard`, { hostKey: room.hostKey });
  assert.equal(r.data.history.length, 0);
  assert.equal(r.data.ranking.length, 0);

  // Un'altra esibizione, poi azzera il festival: sparisce tutto.
  await post(`/api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: CONTESTANT });
  await post(`/api/rooms/${room.code}/vote`, { voterId: 'g1', score: 7 });
  r = await post(`/api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  assert.equal(r.data.history.length, 1);
  r = await post(`/api/rooms/${room.code}/reset`, { hostKey: room.hostKey });
  assert.equal(r.data.history.length, 0);
});
