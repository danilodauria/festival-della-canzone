/* Service worker del Festival della Canzone: gioco disponibile anche offline. */
const CACHE = 'festival-canzone-v21';

const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './styles-2.css',
  './styles-3.css',
  './styles-4.css',
  './app.js',
  './app-2.js',
  './app-3.js',
  './track-store.js',
  './votes-ui.js',
  './jury-extras.js',
  './storico.js',
  './backup.js',
  './sala-locale.js',
  './update-check.js',
  './applause.js',
  './singer.js',
  './guida.html',
  './remote.html',
  './remote.js',
  './remote-big.js',
  './manifest.json',
  './vendor/qrcode.js',
  './img/avatar-luna.webp',
  './img/avatar-aisha.webp',
  './img/avatar-marco.webp',
  './img/avatar-nino.webp',
  './img/avatar-sofia.webp',
  './img/avatar-diego.webp',
  './img/avatar-yuki.webp',
  './img/avatar-zoe.webp',
  './img/scene-arena.webp',
  './img/scene-neon.webp',
  './img/scene-opera.webp',
  './img/scene-tramonto.webp',
  './img/icon-192.png',
  './img/icon-512.png',
  './audio/demo-palco.wav',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Risposte parziali (206) per l'audio salvato in cache: servono per durata e avanzamento. */
async function serveRangeFromCache(req) {
  const range = req.headers.get('range') || '';
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!m || (m[1] === '' && m[2] === '')) return null;

  const hit = await caches.match(req.url, { ignoreSearch: true });
  if (!hit) return null;
  const buf = await hit.arrayBuffer();
  const size = buf.byteLength;

  let start;
  let end;
  if (m[1] === '') {
    start = Math.max(0, size - parseInt(m[2], 10));
    end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
  }

  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }

  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': hit.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // API e POST vanno sempre in rete

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Le API non si salvano mai in cache
  if (url.pathname.includes('/api/')) return;

  // Audio e video con richiesta parziale (Range): si risponde dalla cache con 206
  if (req.headers.has('range')) {
    event.respondWith((async () => {
      const partial = await serveRangeFromCache(req);
      if (partial) return partial;
      return fetch(req);
    })());
    return;
  }

  // Pagine: prima la cache, poi la rete; offline si apre la pagina salvata
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || fetch(req))
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // File del gioco: cache prima, rete dopo
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
