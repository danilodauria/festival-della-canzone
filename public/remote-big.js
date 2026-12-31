'use strict';

/* ==================================================================
   Festival della Canzone — telecomando con testo grande.
   Il pulsante «Testo grande» ingrandisce scritte e pulsanti del
   telecomando e alza il contrasto. La scelta resta sul telefono.
   ================================================================== */

(function () {
  const btn = document.getElementById('rBigBtn');
  if (!btn) return;
  const KEY = 'fdc_testo_grande';

  function paint() {
    const on = document.body.classList.contains('r-big');
    btn.textContent = on ? 'Testo normale' : 'Testo grande';
    btn.setAttribute('aria-pressed', String(on));
  }

  try {
    if (localStorage.getItem(KEY) === '1') document.body.classList.add('r-big');
  } catch { /* ignora */ }
  paint();

  btn.addEventListener('click', () => {
    const on = document.body.classList.toggle('r-big');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* ignora */ }
    paint();
  });
})();
