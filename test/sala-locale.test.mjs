import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startServer } from '../server.mjs';

const CODE = readFileSync(new URL('../public/sala-locale.js', import.meta.url), 'utf8');
const nativeFetch = globalThis.fetch.bind(globalThis);

/** Prepara un finto browser (localStorage, document, location) e carica sala-locale.js. */
function browser({ href, fetchImpl, store }) {
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  globalThis.location = { href, origin: new URL(href).origin };
  globalThis.document = { getElementById: () => null, querySelector: () => null };
  globalThis.window = globalThis;
  // Node non risolve gli indirizzi relativi come il browser: si completa l'indirizzo.
  globalThis.fetch = (input, init) => fetchImpl(
    typeof input === 'string' ? new URL(input, href).href : input,
    init,
  );
  window.EventSource = function () {};
  new Function(CODE)();
}

const post = (url, body) => window.fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});
const get = (url) => window.fetch(url);

test('senza server: sala locale, voti, media olimpica, storico, riapertura e reset', async () => {
  const store = new Map();
  browser({
    href: 'https://danilodauria.github.io/festival-della-canzone/',
    store,
    fetchImpl: async () => new Response('Not found', { status: 404 }),
  });

  assert.equal((await window.fetch('api/network')).status, 404, 'api/network resta 404');

  let r = await post('api/rooms');
  assert.equal(r.status, 201);
  const room = await r.json();
  assert.ok(room.code && room.hostKey);

  const events = [];
  const es = new window.EventSource(`api/rooms/${room.code}/events`);
  es.onmessage = (e) => events.push(e.data);

  r = await post(`api/rooms/${room.code}/open`, {
    hostKey: room.hostKey,
    contestant: { name: 'Nonna Rosa', song: 'Luci sul palco', scene: 'Arena' },
  });
  let s = await r.json();
  assert.equal(s.open, true);
  assert.equal(s.sessionId, 1);

  for (const [i, score] of [4, 10, 8, 7, 9].entries()) {
    r = await post(`api/rooms/${room.code}/vote`, { voterId: `g${i}`, score, name: `G${i}` });
    assert.equal(r.status, 200);
  }
  r = await post(`api/rooms/${room.code}/vote`, { voterId: 'x', score: 11 });
  assert.equal(r.status, 400);

  s = await (await get(`api/rooms/${room.code}`)).json();
  assert.equal(s.count, 5);
  assert.equal(s.avg, 7.6);
  assert.ok(events.length > 0, 'gli eventi in tempo reale arrivano');

  r = await post(`api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  s = await r.json();
  assert.equal(s.open, false);
  assert.equal(s.ranking.length, 1);
  assert.equal(s.ranking[0].avgOlympic, 8);
  assert.equal(s.history.length, 1);
  assert.equal(s.history[0].votes.length, 0, 'voti nascosti nello storico');

  r = await post(`api/rooms/${room.code}/show`, { hostKey: room.hostKey, showVotes: true });
  s = await r.json();
  assert.equal(s.showVotes, true);
  assert.equal(s.votes.length, 5);
  assert.equal(s.history[0].votes.length, 5, 'voti visibili nello storico');

  r = await post(`api/rooms/${room.code}/reopen`, { hostKey: room.hostKey });
  s = await r.json();
  assert.equal(s.open, true);
  assert.equal(s.ranking.length, 0);
  assert.equal(s.history.length, 0);

  await post(`api/rooms/${room.code}/close`, { hostKey: room.hostKey });
  r = await post(`api/rooms/${room.code}/discard`, { hostKey: room.hostKey });
  s = await r.json();
  assert.equal(s.ranking.length, 0);

  r = await post(`api/rooms/${room.code}/reset`, { hostKey: 'errata' });
  assert.equal(r.status, 403);

  await post(`api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: { name: 'Timer' } });
  r = await post(`api/rooms/${room.code}/timer`, { hostKey: room.hostKey, seconds: 5 });
  s = await r.json();
  assert.ok(s.remainingMs > 0 && s.remainingMs <= 5000);
  r = await post(`api/rooms/${room.code}/timer`, { hostKey: room.hostKey, seconds: null });
  assert.equal((await r.json()).remainingMs, null);

  r = await post(`api/rooms/${room.code}/reset`, { hostKey: room.hostKey });
  s = await r.json();
  assert.equal(s.ranking.length, 0);
  assert.equal(s.showVotes, false);

  r = await get('api/rooms/ZZZZZ');
  assert.equal(r.status, 404);

  // Dopo una ricarica la sala locale si ritrova.
  r = await post('api/rooms');
  const code2 = (await r.json()).code;
  new Function(CODE)();
  r = await get(`api/rooms/${code2}`);
  assert.equal(r.status, 200);
});

test('con il server: sala locale spenta, tutto passa dal server', async () => {
  const { server, port } = await startServer({ port: 0, host: '127.0.0.1', quiet: true, dataDir: null });
  try {
    const store = new Map();
    browser({
      href: `http://127.0.0.1:${port}/`,
      store,
      fetchImpl: nativeFetch,
    });

    let r = await window.fetch('api/network');
    assert.equal(r.ok, true);

    r = await post('api/rooms');
    assert.equal(r.status, 201);
    const room = await r.json();

    r = await post(`api/rooms/${room.code}/open`, { hostKey: room.hostKey, contestant: { name: 'Server' } });
    const s = await r.json();
    assert.equal(s.open, true);
    assert.equal(s.code, room.code);

    r = await post(`api/rooms/${room.code}/vote`, { voterId: 'g1', score: 8 });
    assert.equal(r.status, 200);
    const state = await (await get(`api/rooms/${room.code}`)).json();
    assert.equal(state.count, 1);
    assert.equal(state.avg, 8);
    assert.equal(store.has('fdc_sala_locale_v1'), false, 'nessuna sala locale con il server');
  } finally {
    server.close();
  }
});
