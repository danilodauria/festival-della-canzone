'use strict';

/* ==================================================================
   Festival della Canzone — nuova versione disponibile.
   Il service worker salva il gioco in cache: quando esce una versione
   nuova, la pagina lo scopre e mostra «Nuova versione disponibile»
   con il pulsante «Aggiorna ora».
   ================================================================== */

(function () {
  if (!('serviceWorker' in navigator)) return;

  const byId = (id) => document.getElementById(id);
  let banner = null;
  let reg = null;
  let hadController = false;

  function showBanner() {
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'updateBanner';
      banner.className = 'update-banner';
      banner.setAttribute('role', 'status');
      banner.innerHTML = `
        <span class="update-text">Nuova versione disponibile: il palco si aggiorna.</span>
        <button id="updateNowBtn" class="mini-btn update-btn" type="button">Aggiorna ora</button>
        <button id="updateLaterBtn" class="mini-btn" type="button" aria-label="Chiudi l'avviso">✕</button>`;
      document.body.appendChild(banner);
      byId('updateNowBtn').addEventListener('click', () => {
        byId('updateNowBtn').disabled = true;
        byId('updateNowBtn').textContent = 'Aggiorno…';
        location.reload();
      });
      byId('updateLaterBtn').addEventListener('click', () => {
        banner.hidden = true;
        if (reg && reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      });
    }
    banner.hidden = false;
  }

  async function check() {
    if (!reg) return;
    try { await reg.update(); } catch { /* offline o server non raggiungibile */ }
  }

  window.addEventListener('load', async () => {
    hadController = Boolean(navigator.serviceWorker.controller);
    try {
      reg = await navigator.serviceWorker.register('./sw.js');
    } catch {
      return;
    }

    // Una versione nuova prende il controllo: si propone l'aggiornamento.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) showBanner();
    });

    if (reg.waiting && hadController) showBanner();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) showBanner();
      });
    });

    // Controllo periodico e quando si torna sulla pagina.
    setInterval(check, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  });
})();
