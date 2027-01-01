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
  let installEvent = null;

  /* --- Installa come app: il pulsante compare quando il browser lo permette --- */

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
  }

  function buildInstallButton() {
    if (byId('installBtn') || isStandalone()) return;
    const links = document.querySelector('.topbar-links');
    if (!links) return;
    const btn = document.createElement('button');
    btn.id = 'installBtn';
    btn.type = 'button';
    btn.className = 'topbar-link';
    btn.textContent = 'Installa app';
    btn.title = 'Installa il gioco come app sul dispositivo';
    btn.hidden = !installEvent;
    links.insertBefore(btn, links.firstChild);
    btn.addEventListener('click', async () => {
      if (!installEvent) return;
      const ev = installEvent;
      installEvent = null;
      btn.hidden = true;
      try {
        ev.prompt();
        await ev.userChoice;
      } catch { /* si può installare dal menu del browser */ }
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    const btn = byId('installBtn');
    if (btn) btn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    installEvent = null;
    const btn = byId('installBtn');
    if (btn) btn.hidden = true;
  });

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
    buildInstallButton();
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
