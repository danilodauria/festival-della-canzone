'use strict';

/* ==================================================================
   Festival della Canzone — storico e media olimpica.
   - Storico delle esibizioni concluse, con i voti di ciascuna
     (i nomi si vedono quando il palco mostra i voti singoli).
   - Pulsante «Media olimpica»: in classifica mostra la media senza
     il voto più alto e il più basso (servono almeno 3 voti).
   Si carica dopo jury-extras.js e usa le sue funzioni.
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);
  const OLY_KEY = 'fdc_olimpica_v1';

  let olympicOn = false;
  let olympicBtn = null;
  let olympicNote = null;
  let listEl = null;

  try { olympicOn = localStorage.getItem(OLY_KEY) === '1'; } catch { /* ignora */ }

  function fmtTimeAt(ms) {
    if (!ms) return '';
    try {
      return new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function olympicValue(r) {
    return (r && r.count >= 3 && r.avgOlympic != null) ? r.avgOlympic : null;
  }

  /* Aggiorna la classifica mostrata: con la media olimpica attiva
     sostituisce il punteggio dove si può calcolare. */
  function paintRanking() {
    if (!olympicOn || !Array.isArray(shownRanking)) return;
    const items = document.querySelectorAll('#ranking .rank-item');
    items.forEach((li, i) => {
      const r = shownRanking[i];
      if (!r) return;
      const score = li.querySelector('.rank-score');
      if (!score) return;
      const oly = olympicValue(r);
      if (oly != null) {
        score.textContent = fmtAvg(oly);
        score.title = `Media olimpica: scarta il voto più alto e il più basso (media normale ${fmtAvg(r.avg)})`;
      } else {
        score.title = 'Media olimpica non disponibile: servono almeno 3 voti';
      }
    });
  }

  function renderHistory() {
    if (!listEl) return;
    const s = state.serverState;
    const history = (s && Array.isArray(s.history)) ? s.history.slice().reverse() : [];
    if (!history.length) {
      listEl.innerHTML = '<li class="rank-empty">Ancora nessuna esibizione conclusa. Chiudi le votazioni per vederla qui.</li>';
      return;
    }
    listEl.innerHTML = history.map((h) => {
      const votes = Array.isArray(h.votes) ? h.votes : [];
      let votesHtml = '';
      if (votes.length) {
        votesHtml = `<div class="storico-votes">${votes.map((v) => `<span class="pill"><span class="dot" style="background:#e8c37a"></span>${esc(v.name || 'Giurato')} · <b>${Number(v.score)}</b></span>`).join('')}</div>`;
      } else if (h.count > 0) {
        votesHtml = '<p class="tool-note">Voti segreti: premi «Voti singoli: visibili» per vedere i nomi.</p>';
      }
      const oly = olympicValue(h);
      const olyText = oly != null && olympicOn ? ` · olimpica <b>${fmtAvg(oly)}</b>` : '';
      return `
        <li class="storico-item">
          <div class="storico-head">
            <strong>${esc(h.name || 'Cantante')}</strong>
            <span class="storico-score">${fmtAvg(h.avg)}${olyText}</span>
          </div>
          <small>${esc(h.song || 'Esibizione')}${h.scene ? ' · ' + esc(h.scene) : ''} · ${h.count} ${h.count === 1 ? 'voto' : 'voti'}${h.at ? ' · ' + fmtTimeAt(h.at) : ''}</small>
          ${votesHtml}
        </li>`;
    }).join('');
  }

  function renderExtras2() {
    if (olympicBtn) {
      olympicBtn.textContent = olympicOn ? 'Media olimpica: accesa' : 'Media olimpica: spenta';
      olympicBtn.setAttribute('aria-pressed', String(olympicOn));
    }
    if (olympicNote) {
      olympicNote.textContent = olympicOn
        ? 'In classifica si vede la media olimpica: si scartano il voto più alto e il più basso. Servono almeno 3 voti per esibizione.'
        : 'Con la media olimpica accesa, in classifica si scartano il voto più alto e il più basso.';
    }
    paintRanking();
    renderHistory();
  }

  function init() {
    if (byId('storicoBox')) return;
    const resetBtn = byId('resetRankBtn');
    const rankCard = resetBtn ? resetBtn.closest('.rank-card') : null;
    if (!rankCard || !resetBtn) return;

    const box = document.createElement('div');
    box.id = 'storicoBox';
    box.className = 'storico-box';
    box.innerHTML = `
      <h3 class="card-title storico-title">Storico delle esibizioni</h3>
      <div class="tool-row">
        <button id="olympicBtn" class="mini-btn" type="button" aria-pressed="false">Media olimpica: spenta</button>
      </div>
      <p id="olympicNote" class="tool-note"></p>
      <ol id="storicoList" class="storico-list"></ol>`;
    rankCard.insertBefore(box, resetBtn);

    olympicBtn = byId('olympicBtn');
    olympicNote = byId('olympicNote');
    listEl = byId('storicoList');

    olympicBtn.addEventListener('click', () => {
      olympicOn = !olympicOn;
      try { localStorage.setItem(OLY_KEY, olympicOn ? '1' : '0'); } catch { /* ignora */ }
      // Ridisegna la classifica da zero (toglie o rimette i punteggi olimpici).
      renderJury();
    });

    const baseRender = renderJury;
    renderJury = function () {
      baseRender();
      renderExtras2();
    };
    renderExtras2();
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
  else init();
})();
