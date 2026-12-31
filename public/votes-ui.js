'use strict';

/* ==================================================================
   Festival della Canzone — voti singoli con i nomi dei giurati.
   Si carica dopo app.js e aggiunge al passo Giuria:
   - il pulsante «Voti singoli: nascosti/visibili»;
   - la lista dei voti singoli, solo quando il palco li rende visibili.
   Usa le funzioni e lo stato di app.js (state, renderJury, postJson, esc).
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);

  let btn = null;
  let list = null;

  function renderVotesExtra() {
    const s = state.serverState;
    if (btn) {
      const visible = Boolean(s && s.showVotes);
      btn.textContent = visible ? 'Voti singoli: visibili' : 'Voti singoli: nascosti';
      btn.setAttribute('aria-pressed', String(visible));
      btn.disabled = !s;
    }
    if (list) {
      const votes = (s && s.showVotes && Array.isArray(s.votes)) ? s.votes : [];
      if (votes.length) {
        list.hidden = false;
        list.innerHTML = votes.map((v) => `<span class="pill"><span class="dot" style="background:#e8c37a"></span>${esc(v.name || 'Giurato')} · <b>${Number(v.score)}</b></span>`).join('');
      } else {
        list.hidden = true;
        list.innerHTML = '';
      }
    }
  }

  async function toggleShowVotes() {
    if (!btn || !state.room || !state.serverState) return;
    btn.disabled = true;
    try {
      const res = await postJson(`api/rooms/${state.room.code}/show`, {
        hostKey: state.room.hostKey,
        showVotes: !state.serverState.showVotes,
      });
      if (!res.ok) throw new Error('show');
      state.serverState = await res.json();
      renderJury();
    } catch {
      const msg = byId('juryMsg');
      if (msg) msg.textContent = 'Non riesco a cambiare la visibilità dei voti. Controlla la connessione.';
      btn.disabled = false;
    }
  }

  function init() {
    if (byId('showVotesBtn')) return;
    const actions = document.querySelector('.live-actions');
    const closeBtn = byId('closeVoteBtn');
    if (!actions || !closeBtn) return;

    btn = document.createElement('button');
    btn.id = 'showVotesBtn';
    btn.type = 'button';
    btn.className = 'mini-btn';
    btn.textContent = 'Voti singoli: nascosti';
    btn.title = 'Mostra o nascondi i voti singoli con i nomi dei giurati';
    btn.setAttribute('aria-pressed', 'false');
    btn.disabled = true;
    actions.insertBefore(btn, closeBtn);
    btn.addEventListener('click', toggleShowVotes);

    list = document.createElement('div');
    list.id = 'voteList';
    list.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 2px';
    list.hidden = true;
    const resultEl = byId('juryResult');
    if (resultEl && resultEl.parentNode) resultEl.parentNode.insertBefore(list, resultEl);

    // Dopo ogni disegno della giuria si aggiorna anche la lista dei voti.
    const baseRender = renderJury;
    renderJury = function () {
      baseRender();
      renderVotesExtra();
    };
    renderVotesExtra();
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
  else init();
})();
