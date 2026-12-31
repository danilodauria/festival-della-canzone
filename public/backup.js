'use strict';

/* ==================================================================
   Festival della Canzone — salva e carica il festival.
   - «Salva il festival»: scarica un file JSON con la classifica
     (albo d'oro) e la scaletta pronta.
   - «Carica il festival»: rimette classifica e scaletta da quel file.
   La musica caricata non entra nel file (resta solo sul dispositivo).
   Si carica dopo storico.js.
   ================================================================== */

(function () {
  const byId = (id) => document.getElementById(id);
  const TIPO = 'backup-festival';
  const VERSIONE = 1;

  let note = null;
  let importInput = null;

  function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name == null ? '' : raw.name).trim().slice(0, 60);
    if (!name) return null;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    const count = Math.max(0, Math.round(num(raw.count) || 0));
    const rawVotes = Array.isArray(raw.votes) ? raw.votes : [];
    return {
      id: num(raw.id) != null ? raw.id : ('imp' + Math.random().toString(36).slice(2, 8)),
      name,
      avatarId: String(raw.avatarId || '').slice(0, 24),
      genre: String(raw.genre || '').slice(0, 40),
      scene: String(raw.scene || '').slice(0, 60),
      song: String(raw.song || '').slice(0, 90),
      avg: num(raw.avg),
      avgOlympic: num(raw.avgOlympic),
      count,
      dist: Array.isArray(raw.dist) && raw.dist.length === 10 ? raw.dist.map((n) => Math.max(0, Math.round(num(n) || 0))) : Array(10).fill(0),
      at: num(raw.at) || num(raw.closedAt) || Date.now(),
      votes: rawVotes.filter((v) => v && num(v.score) != null).map((v) => ({
        name: String(v.name || '').slice(0, 24),
        score: Math.round(num(v.score)) || 0,
        at: num(v.at) || Date.now(),
      })),
    };
  }

  function cleanScalettaItem(raw) {
    const avatars = (typeof AVATARS !== 'undefined') ? AVATARS : [];
    const scenes = (typeof SCENES !== 'undefined') ? SCENES : [];
    if (!raw || typeof raw !== 'object') return null;
    const avatarId = String(raw.avatarId || '');
    if (!avatars.some((a) => a.id === avatarId)) return null;
    const sceneId = String(raw.sceneId || '');
    const trackKey = raw.trackKey === 'demo' ? 'demo' : 'file';
    const trackName = String(raw.trackName || (trackKey === 'demo' ? 'Brano di prova' : 'Brano')).slice(0, 120);
    return {
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      avatarId,
      sceneId: scenes.some((s) => s.id === sceneId) ? sceneId : scenes[0].id,
      contestantName: String(raw.contestantName || '').slice(0, 40),
      trackKey,
      trackName,
      fileId: null, // il file audio resta sul dispositivo, non nel backup
    };
  }

  function setNote(text) {
    if (note) note.textContent = text || '';
  }

  function todayStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function saveFestival() {
    const entries = (Array.isArray(shownRanking) && shownRanking.length)
      ? shownRanking
      : ((typeof savedAlbo !== 'undefined' && savedAlbo && savedAlbo.entries) ? savedAlbo.entries : []);
    const items = (typeof scaletta !== 'undefined' && Array.isArray(scaletta)) ? scaletta : [];
    if (!entries.length && !items.length) {
      setNote('Non c\'è ancora niente da salvare: aggiungi esibizioni in classifica o in scaletta.');
      return;
    }
    const data = {
      app: 'festival-della-canzone',
      tipo: TIPO,
      versione: VERSIONE,
      salvatoIl: new Date().toISOString(),
      classifica: entries,
      scaletta: items.map((it) => ({
        avatarId: it.avatarId,
        sceneId: it.sceneId,
        contestantName: it.contestantName || '',
        trackKey: it.trackKey,
        trackName: it.trackName,
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    downloadBlob(`festival-della-canzone-${todayStamp()}.json`, blob);
    setNote(`File salvato: ${entries.length} esibizioni in classifica, ${items.length} in scaletta.`);
  }

  function loadFestivalFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => setNote('Non riesco a leggere il file. Riprova.');
    reader.onload = () => {
      let data;
      try { data = JSON.parse(String(reader.result)); } catch { data = null; }
      if (!data || data.tipo !== TIPO) {
        setNote('Questo file non è un salvataggio del festival. Scegli un file creato con «Salva il festival».');
        return;
      }
      const entries = (Array.isArray(data.classifica) ? data.classifica : [])
        .map(cleanEntry).filter(Boolean);
      const items = (Array.isArray(data.scaletta) ? data.scaletta : [])
        .map(cleanScalettaItem).filter(Boolean);
      if (!entries.length && !items.length) {
        setNote('Il file è vuoto: nessuna esibizione e nessuna scaletta.');
        return;
      }

      // Classifica: entra nell'albo salvato del browser.
      if (entries.length) {
        entries.sort((a, b) => ((b.avg || 0) - (a.avg || 0)) || (b.count - a.count) || (a.at - b.at));
        savedAlbo = { at: Date.now(), entries };
        saveAlbo(entries);
      }
      // Scaletta: sostituisce quella pronta.
      if (items.length && typeof scaletta !== 'undefined') {
        scaletta = items;
        saveScaletta();
        renderScaletta();
      }
      renderJury();

      const inRoom = Boolean(state.serverState && Array.isArray(state.serverState.ranking) && state.serverState.ranking.length);
      setNote(`File caricato: ${entries.length} esibizioni in classifica, ${items.length} in scaletta.`
        + (inRoom ? ' La sala ha una sua classifica: per vedere quella caricata azzera il festival.' : ''));
    };
    reader.readAsText(file);
  }

  function init() {
    if (byId('backupTools')) return;
    const resetBtn = byId('resetRankBtn');
    const rankCard = resetBtn ? resetBtn.closest('.rank-card') : null;
    if (!rankCard || !resetBtn) return;

    const wrap = document.createElement('div');
    wrap.id = 'backupTools';
    wrap.className = 'backup-tools';
    wrap.innerHTML = `
      <div class="tool-row">
        <button id="saveFestivalBtn" class="mini-btn" type="button">💾 Salva il festival</button>
        <button id="loadFestivalBtn" class="mini-btn" type="button">📂 Carica il festival</button>
      </div>
      <input id="loadFestivalInput" type="file" accept="application/json,.json" hidden>
      <p id="backupNote" class="tool-note" role="status" aria-live="polite"></p>`;
    rankCard.insertBefore(wrap, resetBtn);

    note = byId('backupNote');
    importInput = byId('loadFestivalInput');
    byId('saveFestivalBtn').addEventListener('click', saveFestival);
    byId('loadFestivalBtn').addEventListener('click', () => {
      importInput.value = '';
      importInput.click();
    });
    importInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      loadFestivalFile(file);
    });

    const baseRender = renderJury;
    renderJury = function () {
      baseRender();
    };
  }

  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', init);
  else init();
})();
