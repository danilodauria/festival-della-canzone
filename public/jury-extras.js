'use strict';

/* ==================================================================
   Festival della Canzone — strumenti del passo Giuria:
   - Prova giuria: 5 giurati di prova votano in pochi secondi, per
     giocare anche senza telefoni o con un Wi-Fi che blocca i telefoni.
   - Timer delle votazioni: chiude da solo quando scade il tempo.
   - Riapri l'ultima votazione / Togli l'ultimo risultato.
   - Proclamazione del vincitore: podio, coriandoli e immagine.
   Si carica dopo app.js e votes-ui.js e usa le loro funzioni.
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);

  let timerSelect = null;
  let timerLeft = null;
  let demoBtn = null;
  let demoNote = null;
  let reopenBtn = null;
  let discardBtn = null;
  let winnerBtn = null;
  let overlay = null;

  let timerDeadline = 0;
  let demoRun = null;

  function fmtLeft(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    return `${m}:${String(total % 60).padStart(2, '0')}`;
  }

  function paintTimer() {
    if (!timerLeft) return;
    const s = state.serverState;
    if (!timerDeadline || !s || !s.open) {
      timerLeft.hidden = true;
      timerLeft.textContent = '';
      return;
    }
    const left = timerDeadline - Date.now();
    timerLeft.hidden = false;
    timerLeft.textContent = left > 0
      ? `Tempo rimasto: ${fmtLeft(left)}`
      : 'Tempo scaduto: chiudo le votazioni…';
  }

  function setDemoNote(text) {
    if (demoNote) demoNote.textContent = text || '';
  }

  function stopDemo(text) {
    if (demoRun) {
      demoRun.timers.forEach((t) => clearTimeout(t));
      demoRun = null;
    }
    if (text != null) setDemoNote(text);
  }

  function startDemo() {
    const s = state.serverState;
    if (!s || !s.open || !state.room) return;
    stopDemo('');
    const roomCode = state.room.code;
    const sessionId = s.sessionId;
    const names = ['Prova 1', 'Prova 2', 'Prova 3', 'Prova 4', 'Prova 5'];
    const base = Date.now().toString(36);
    const timers = [];
    names.forEach((name, i) => {
      const score = 5 + Math.floor(Math.random() * 6);
      timers.push(setTimeout(async () => {
        if (!state.room || state.room.code !== roomCode) return;
        const cur = state.serverState;
        if (!cur || !cur.open || cur.sessionId !== sessionId) {
          stopDemo('');
          renderExtras();
          return;
        }
        try {
          await postJson(`api/rooms/${roomCode}/vote`, { voterId: `prova-${base}-${i}`, score, name });
        } catch { /* voto di prova non arrivato: si continua */ }
        if (demoRun && demoRun.timers === timers && i === names.length - 1) {
          demoRun = null;
          setDemoNote('Prova finita: 5 giurati di prova hanno votato. I loro voti restano nella sala finché non li azzeri.');
          renderExtras();
        }
      }, 350 + i * 900));
    });
    demoRun = { timers, sessionId };
    setDemoNote('Prova giuria: 5 giurati di prova votano in pochi secondi. I loro voti restano nella sala.');
    renderExtras();
  }

  async function hostPost(action, body) {
    const res = await postJson(`api/rooms/${state.room.code}/${action}`, {
      hostKey: state.room.hostKey,
      ...(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore');
    state.serverState = data;
    // Riapri, togli o azzera: anche l'albo salvato nel browser segue la sala.
    if (action === 'reopen' || action === 'discard' || action === 'reset') {
      if (Array.isArray(data.ranking) && data.ranking.length) {
        saveAlbo(data.ranking);
        savedAlbo = { at: Date.now(), entries: data.ranking };
      } else {
        clearAlbo();
      }
    }
    renderJury();
  }

  function showMsg(text) {
    const msg = byId('juryMsg');
    if (msg) msg.textContent = text;
  }

  /* --- vincitore --- */

  function avatarForEntry(entry) {
    const list = (typeof AVATARS !== 'undefined') ? AVATARS : [];
    return list.find((a) => a.id === entry.avatarId)
      || list.find((a) => a.name === entry.name)
      || null;
  }

  function openWinner() {
    if (!overlay) return;
    const entries = shownRanking.slice();
    if (!entries.length) return;
    const first = entries[0];
    const av = avatarForEntry(first);

    const hero = byId('winnerHero');
    if (hero) {
      hero.innerHTML = `
        ${av
          ? `<img class="winner-photo" src="${esc(av.img)}" alt="${esc(first.name)}">`
          : '<div class="winner-photo winner-photo-empty" aria-hidden="true">★</div>'}
        <p class="winner-name">${esc(first.name)}</p>
        <p class="winner-song">${esc(first.song || 'Esibizione')}${first.genre ? ' · ' + esc(first.genre) : ''}</p>
        <p class="winner-score"><b>${fmtAvg(first.avg)}</b><span>media · ${first.count} ${first.count === 1 ? 'voto' : 'voti'}</span></p>`;
    }

    const podium = byId('winnerPodium');
    if (podium) {
      podium.innerHTML = entries.slice(0, 3).map((r, i) => `
        <li>
          <span class="wp-pos">${i + 1}°</span>
          <span class="wp-name">${esc(r.name)}${r.song ? ' — ' + esc(r.song) : ''}</span>
          <span class="wp-score">${fmtAvg(r.avg)}</span>
        </li>`).join('');
    }

    const conf = byId('winnerConfetti');
    if (conf) {
      const colors = ['#e8c37a', '#ff7a3c', '#ff4fd8', '#3ee6ff', '#7fe0a8', '#fff3d6'];
      let html = '';
      for (let i = 0; i < 36; i++) {
        const left = Math.round(Math.random() * 100);
        const delay = (Math.random() * 3).toFixed(2);
        const dur = (2.6 + Math.random() * 2.4).toFixed(2);
        const col = colors[i % colors.length];
        const size = 6 + Math.round(Math.random() * 7);
        html += `<i style="left:${left}%;width:${size}px;height:${size + 4}px;background:${col};animation-delay:${delay}s;animation-duration:${dur}s"></i>`;
      }
      conf.innerHTML = html;
    }

    const saveBtn = byId('winnerSaveBtn');
    if (saveBtn) saveBtn.textContent = 'Salva come immagine';

    overlay.hidden = false;
    document.body.classList.add('winner-open');
    const closeBtn = byId('winnerCloseBtn');
    if (closeBtn) closeBtn.focus();
  }

  function closeWinner() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove('winner-open');
    const conf = byId('winnerConfetti');
    if (conf) conf.innerHTML = '';
    if (winnerBtn) winnerBtn.focus();
  }

  /* --- disegna i pulsanti in base allo stato della sala --- */

  function renderExtras() {
    const s = state.serverState;
    const open = Boolean(s && s.open);
    const closed = Boolean(s && !s.open && s.lastTally);

    if (timerLeft) {
      if (open && s.remainingMs != null) {
        timerDeadline = Date.now() + s.remainingMs;
      } else {
        timerDeadline = 0;
      }
      paintTimer();
    }
    if (timerSelect) {
      timerSelect.disabled = !(open && state.room);
      if (s && open && s.remainingMs == null) timerSelect.value = '0';
    }

    if (demoBtn) {
      if (!open && demoRun) stopDemo('');
      const running = Boolean(demoRun);
      demoBtn.disabled = !(open && state.room);
      demoBtn.textContent = running ? '■ Ferma la prova' : '▶ Prova giuria';
      demoBtn.setAttribute('aria-pressed', String(running));
    }

    if (reopenBtn) {
      reopenBtn.disabled = !closed;
      reopenBtn.title = closed
        ? "Riapri le votazioni dell'ultima esibizione chiusa e toglila dalla classifica"
        : 'Disponibile dopo la chiusura delle votazioni';
    }
    if (discardBtn) {
      discardBtn.disabled = !closed;
      discardBtn.title = closed
        ? "Togli l'ultimo risultato dalla classifica"
        : 'Disponibile dopo la chiusura delle votazioni';
    }
    if (winnerBtn) {
      winnerBtn.disabled = !(shownRanking.length > 0 && !open);
    }
  }

  /* --- costruzione dell'interfaccia --- */

  function init() {
    if (byId('juryExtrasTools')) return;
    const actions = document.querySelector('.live-actions');
    const resetBtn = byId('resetRankBtn');
    if (!actions || !resetBtn) return;

    const tools = document.createElement('div');
    tools.id = 'juryExtrasTools';
    tools.className = 'live-tools';
    tools.innerHTML = `
      <div class="timer-row">
        <label for="voteTimerSelect">Timer votazioni</label>
        <select id="voteTimerSelect" class="mini-select" disabled>
          <option value="0">Nessun timer</option>
          <option value="30">30 secondi</option>
          <option value="60">1 minuto</option>
          <option value="120">2 minuti</option>
          <option value="180">3 minuti</option>
        </select>
        <span id="voteTimerLeft" class="timer-left" role="timer" hidden></span>
      </div>
      <div class="tool-row">
        <button id="demoJuryBtn" class="mini-btn" type="button" disabled>▶ Prova giuria</button>
        <button id="reopenBtn" class="mini-btn" type="button" disabled>↺ Riapri ultima votazione</button>
        <button id="discardBtn" class="mini-btn" type="button" disabled>Togli ultimo risultato</button>
      </div>
      <p id="demoNote" class="tool-note" role="status" aria-live="polite"></p>`;
    actions.after(tools);

    timerSelect = byId('voteTimerSelect');
    timerLeft = byId('voteTimerLeft');
    demoBtn = byId('demoJuryBtn');
    demoNote = byId('demoNote');
    reopenBtn = byId('reopenBtn');
    discardBtn = byId('discardBtn');

    winnerBtn = document.createElement('button');
    winnerBtn.id = 'winnerBtn';
    winnerBtn.type = 'button';
    winnerBtn.className = 'cta winner-cta';
    winnerBtn.textContent = '👑 Proclama il vincitore';
    winnerBtn.disabled = true;
    resetBtn.parentNode.insertBefore(winnerBtn, resetBtn);

    overlay = document.createElement('div');
    overlay.id = 'winnerOverlay';
    overlay.className = 'winner-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'winnerTitle');
    overlay.innerHTML = `
      <div class="winner-stage">
        <div id="winnerConfetti" class="winner-confetti" aria-hidden="true"></div>
        <p class="winner-eyebrow">Festival della Canzone</p>
        <h2 id="winnerTitle" class="winner-title">Vincitore del festival</h2>
        <div id="winnerHero" class="winner-hero"></div>
        <ol id="winnerPodium" class="winner-podium"></ol>
        <div class="winner-actions">
          <button id="winnerSaveBtn" class="cta" type="button">Salva come immagine</button>
          <button id="winnerCloseBtn" class="ghost-btn" type="button">Chiudi</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    demoBtn.addEventListener('click', () => {
      if (demoRun) stopDemo('Prova fermata: i voti di prova già arrivati restano nella sala.');
      else startDemo();
      renderExtras();
    });

    reopenBtn.addEventListener('click', async () => {
      if (!state.room) return;
      try {
        await hostPost('reopen');
        showMsg('');
      } catch (err) {
        showMsg(err.message === 'Nessuna votazione da riaprire'
          ? 'Non c\'è una votazione da riaprire.'
          : 'Non riesco a riaprire la votazione. Controlla la connessione.');
      }
    });

    discardBtn.addEventListener('click', async () => {
      if (!state.room) return;
      if (!window.confirm("Togliere l'ultimo risultato dalla classifica? I voti di quell'esibizione si perdono.")) return;
      try {
        await hostPost('discard');
        showMsg('');
      } catch {
        showMsg("Non riesco a togliere l'ultimo risultato. Controlla la connessione.");
      }
    });

    timerSelect.addEventListener('change', async () => {
      if (!state.room) return;
      const val = Number(timerSelect.value);
      try {
        await hostPost('timer', { seconds: val > 0 ? val : null });
      } catch {
        showMsg('Non riesco a impostare il timer. Controlla la connessione.');
        renderExtras();
      }
    });

    winnerBtn.addEventListener('click', openWinner);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeWinner();
    });
    const closeBtn = byId('winnerCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeWinner);
    const saveBtn = byId('winnerSaveBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const entries = shownRanking.slice();
        if (!entries.length) return;
        const canvas = drawRankingImage(entries);
        if (!canvas) {
          saveBtn.textContent = 'Immagine non disponibile';
          return;
        }
        canvas.toBlob((blob) => {
          if (blob) downloadBlob('albo-doro-festival.png', blob);
        }, 'image/png');
        saveBtn.textContent = 'Immagine pronta ✓';
        setTimeout(() => { saveBtn.textContent = 'Salva come immagine'; }, 1800);
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay && !overlay.hidden) closeWinner();
    });

    setInterval(paintTimer, 250);

    const baseRender = renderJury;
    renderJury = function () {
      baseRender();
      renderExtras();
    };
    renderExtras();
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
  else init();
})();
