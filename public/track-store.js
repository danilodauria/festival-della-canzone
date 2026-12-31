'use strict';

/* ==================================================================
   Festival della Canzone — brani caricati conservati sul dispositivo.
   Usa IndexedDB (la memoria del browser per i file): il brano scelto
   resta dopo una ricarica della pagina e non viene mai inviato in rete.
   Se IndexedDB non è disponibile, il gioco funziona lo stesso: il file
   resta solo per la sessione.
   ================================================================== */

(function () {
  const DB_NAME = 'fdc_files';
  const STORE = 'files';
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB non disponibile'));
        return;
      }
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB non disponibile'));
    });
    return dbPromise;
  }

  function run(mode, fn) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const req = fn(store);
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error || new Error('Errore IndexedDB'));
      tx.onabort = () => reject(tx.error || new Error('Errore IndexedDB'));
    }));
  }

  window.trackStore = {
    put(id, blob) {
      return run('readwrite', (store) => store.put(blob, id));
    },
    get(id) {
      return run('readonly', (store) => store.get(id));
    },
    del(id) {
      return run('readwrite', (store) => store.delete(id));
    },
  };
})();
