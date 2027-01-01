import sys, pathlib

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()

def patch(rel, pairs):
    p = ROOT / rel
    text = p.read_text(encoding='utf-8')
    for old, new in pairs:
        if old not in text:
            raise SystemExit('Non trovato in %s: %r' % (rel, old[:60]))
        if text.count(old) != 1:
            raise SystemExit('Trovato %d volte in %s: %r' % (text.count(old), rel, old[:60]))
        text = text.replace(old, new, 1)
    p.write_text(text, encoding='utf-8')
    print('aggiornato', rel)

patch('public/index.html', [(
r'''        <div class="track-box">
          <label class="track-pick" for="songInput">
            <span class="track-icon" aria-hidden="true">♪</span>
            <span>
              <strong>Carica il tuo MP3</strong>
              <small>MP3, WAV, M4A o OGG · nessun caricamento in rete</small>
            </span>
          </label>
          <input id="songInput" type="file" accept="audio/*" hidden>''',
r'''        <div class="track-box" id="trackBox">
          <button class="track-pick" id="pickTrackBtn" type="button">
            <span class="track-icon" aria-hidden="true">♪</span>
            <span>
              <strong>Carica il tuo MP3</strong>
              <small>MP3, WAV, M4A o OGG · nessun caricamento in rete · trascina qui il file</small>
            </span>
          </button>
          <input id="songInput" class="track-file-input" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm" tabindex="-1" aria-hidden="true">''')])

patch('public/app-2.js', [(
r'''$('songInput').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name)) {
    trackStatus.textContent = 'Questo file non sembra audio. Scegli un MP3, WAV, M4A o OGG.';
    trackStatus.classList.add('error');
    return;
  }
  if (state.objectUrl) { try { URL.revokeObjectURL(state.objectUrl); } catch { /* ignora */ } }
  if (state.fileId) dropFile(state.fileId);
  state.objectUrl = URL.createObjectURL(file);
  state.currentFile = file;
  state.pendingScalettaName = '';
  state.fileId = newFileId();
  storeFile(state.fileId, file);
  pickTrack({ name: file.name, src: state.objectUrl, key: 'file' });
});''',
r'''function handleAudioFile(file) {
  if (!file) return;
  const looksAudio = (file.type && file.type.startsWith('audio/'))
    || /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name || '');
  if (!looksAudio) {
    trackStatus.textContent = 'Questo file non sembra audio. Scegli un MP3, WAV, M4A o OGG.';
    trackStatus.classList.add('error');
    return;
  }
  if (state.objectUrl) { try { URL.revokeObjectURL(state.objectUrl); } catch { /* ignora */ } }
  if (state.fileId) dropFile(state.fileId);
  state.objectUrl = URL.createObjectURL(file);
  state.currentFile = file;
  state.pendingScalettaName = '';
  state.fileId = newFileId();
  storeFile(state.fileId, file);
  pickTrack({ name: file.name || 'Brano', src: state.objectUrl, key: 'file' });
  trackStatus.classList.remove('error');
  trackStatus.textContent = `Brano caricato: ${file.name || 'Brano'}. Premi «Avanti: l'esibizione →» per salire sul palco.`;
}

// Il pulsante apre il selettore dei file (funziona anche sui telefoni).
$('pickTrackBtn').addEventListener('click', () => {
  $('songInput').value = '';
  $('songInput').click();
});

// Toccando il campo si riparte da zero: si può riscegliere lo stesso file.
$('songInput').addEventListener('click', (e) => { e.target.value = ''; });

$('songInput').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  handleAudioFile(file);
});

// Trascina e rilascia il brano nella riquadro della canzone.
(function enableTrackDrop() {
  const box = document.getElementById('trackBox');
  if (!box) return;
  ['dragenter', 'dragover'].forEach((type) => {
    box.addEventListener(type, (e) => {
      e.preventDefault();
      box.classList.add('dragover');
    });
  });
  ['dragleave', 'dragend'].forEach((type) => {
    box.addEventListener(type, () => box.classList.remove('dragover'));
  });
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('dragover');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    handleAudioFile(file);
  });
})();

// Se il brano non si riesce a leggere, si dice chiaramente.
audio.addEventListener('error', () => {
  if (!state.track || audio.error == null) return;
  trackStatus.classList.add('error');
  trackStatus.textContent = `Non riesco a leggere il brano «${state.track.name}»: scegli un altro file MP3, WAV o M4A.`;
  $('stageHint').textContent = 'Questo brano non si riesce a leggere';
});'''), (
r'''  const addBtn = $('addScalettaBtn');
  if (addBtn) addBtn.hidden = !(state.step === 4 && state.track && !state.track.pending);''',
r'''  const addBtn = $('addScalettaBtn');
  if (addBtn) {
    addBtn.hidden = !(state.step === 4 && state.track && !state.track.pending);
    if (!addBtn.classList.contains('added')) {
      addBtn.textContent = scaletta.length ? `+ Scaletta (${scaletta.length})` : '+ Scaletta';
    }
  }''')])

patch('public/app.js', [(
r'''function addCurrentToScaletta() {
  if (!state.avatar || !state.scene || !state.track || state.track.pending) return;
  const item = {
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    avatarId: state.avatar.id,
    sceneId: state.scene.id,
    contestantName: state.contestantName || '',
    trackKey: state.track.key,
    trackName: state.track.name,
    fileId: state.track.key === 'file' ? (state.fileId || null) : null,
  };
  if (state.track.key === 'file' && state.currentFile) scalettaFiles.set(item.id, state.currentFile);
  scaletta.push(item);
  saveScaletta();
  $('scalettaMsg').textContent = `Aggiunta alla scaletta: ${scalettaLabel(item)}.`;
  renderScaletta();
}''',
r'''/** Messaggio breve in basso, visibile da qualsiasi passo. */
function showToast(text) {
  let el = document.getElementById('fdcToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fdcToast';
    el.className = 'fdc-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function addCurrentToScaletta() {
  if (!state.avatar || !state.scene || !state.track) {
    showToast('Prima scegli cantante, palco e canzone.');
    return;
  }
  if (state.track.pending) {
    showToast('Carica il file audio di questa esibizione, poi riprova.');
    return;
  }
  const item = {
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    avatarId: state.avatar.id,
    sceneId: state.scene.id,
    contestantName: state.contestantName || '',
    trackKey: state.track.key,
    trackName: state.track.name,
    fileId: state.track.key === 'file' ? (state.fileId || null) : null,
  };
  if (state.track.key === 'file' && state.currentFile) scalettaFiles.set(item.id, state.currentFile);
  scaletta.push(item);
  saveScaletta();
  $('scalettaMsg').textContent = `Aggiunta alla scaletta: ${scalettaLabel(item)}.`;
  renderScaletta();
  const n = scaletta.length;
  showToast(`✓ Aggiunta alla scaletta · ${n} ${n === 1 ? 'esibizione' : 'esibizioni'} in attesa. La trovi al passo Cantante.`);
  const btn = $('addScalettaBtn');
  if (btn) {
    btn.textContent = '✓ Aggiunta';
    btn.classList.add('added');
    clearTimeout(addCurrentToScaletta._t);
    addCurrentToScaletta._t = setTimeout(() => {
      btn.classList.remove('added');
      updateFooter();
    }, 1800);
  }
}'''), (
r'''  btn.style.cssText = 'position:fixed;top:10px;right:12px;z-index:60';''',
r'''  btn.style.cssText = 'position:fixed;top:56px;right:12px;z-index:60';''')])

patch('public/singer.js', [(
r'''  /* Riquadro della bocca in ogni ritratto (frazioni di larghezza e altezza). */
  const MOUTHS = {
    luna:  { x: 0.495, y: 0.392, w: 0.200, h: 0.092, lip: '#b8504c', lipDark: '#8c3634' },
    marco: { x: 0.455, y: 0.372, w: 0.220, h: 0.094, lip: '#a2584a', lipDark: '#7a3a31' },
    aisha: { x: 0.445, y: 0.364, w: 0.205, h: 0.090, lip: '#9c4843', lipDark: '#722e2b' },
    nino:  { x: 0.480, y: 0.414, w: 0.185, h: 0.088, lip: '#ad6557', lipDark: '#804035' },
  };

  let mouthBox = MOUTHS.luna;

  function placeMouth() {
    const id = (typeof state !== 'undefined' && state.avatar) ? state.avatar.id : '';
    const m = MOUTHS[id] || MOUTHS.luna;
    mouthBox = m;
    canvas.style.left = ((m.x - m.w / 2) * 100).toFixed(2) + '%';
    canvas.style.top = ((m.y - m.h / 2) * 100).toFixed(2) + '%';
    canvas.style.width = (m.w * 100).toFixed(2) + '%';
    canvas.style.height = (m.h * 100).toFixed(2) + '%';
  }''',
r'''  /* Riquadro della bocca in ogni ritratto (frazioni dell'immagine 440x592):
     centro x/y e larghezza/altezza a bocca aperta, misurate sulle foto. */
  const MOUTHS = {
    luna:  { x: 0.510, y: 0.416, w: 0.215, h: 0.062, lip: '#b8504c', lipDark: '#8c3634' },
    marco: { x: 0.516, y: 0.381, w: 0.150, h: 0.062, lip: '#a2584a', lipDark: '#7a3a31' },
    aisha: { x: 0.523, y: 0.356, w: 0.188, h: 0.062, lip: '#9c4843', lipDark: '#722e2b' },
    nino:  { x: 0.524, y: 0.428, w: 0.200, h: 0.048, lip: '#ad6557', lipDark: '#804035' },
  };

  let mouthBox = MOUTHS.luna;

  /* La foto è ritagliata con object-fit: cover e object-position: 50% 22%:
     la bocca si posiziona con la stessa proporzione, così resta sul viso. */
  function placeMouth() {
    const id = (typeof state !== 'undefined' && state.avatar) ? state.avatar.id : '';
    const m = MOUTHS[id] || MOUTHS.luna;
    mouthBox = m;
    const img = document.getElementById('avatarImg');
    const frame = canvas.parentElement;
    if (!img || !frame) return;
    const fw = frame.clientWidth;
    const fh = frame.clientHeight;
    if (!fw || !fh) return;
    const nw = img.naturalWidth || 440;
    const nh = img.naturalHeight || 592;
    const scale = Math.max(fw / nw, fh / nh);
    const dispW = nw * scale;
    const dispH = nh * scale;
    const offX = (fw - dispW) * 0.5;
    const offY = (fh - dispH) * 0.22;
    const left = offX + (m.x - m.w / 2) * dispW;
    const top = offY + (m.y - m.h / 2) * dispH;
    canvas.style.left = ((left / fw) * 100).toFixed(2) + '%';
    canvas.style.top = ((top / fh) * 100).toFixed(2) + '%';
    canvas.style.width = ((m.w * dispW / fw) * 100).toFixed(2) + '%';
    canvas.style.height = ((m.h * dispH / fh) * 100).toFixed(2) + '%';
  }'''), (
r'''  singer.classList.add('live-move');
  placeMouth();

  audio.addEventListener('play', start);''',
r'''  singer.classList.add('live-move');
  placeMouth();
  window.addEventListener('resize', placeMouth);
  window.addEventListener('orientationchange', () => setTimeout(placeMouth, 150));
  const avatarImg = document.getElementById('avatarImg');
  if (avatarImg) avatarImg.addEventListener('load', placeMouth);

  audio.addEventListener('play', start);''')])

patch('public/styles-4.css', [(
r'''/* ============================================================
   TELECOMANDO: TESTO GRANDE E ISTRUZIONI BREVI
   ============================================================ */''',
r'''/* ============================================================
   CARICA IL BRANO: PULSANTE, TRASCINA E RILASCIA, MESSAGGIO
   ============================================================ */

button.track-pick {
  font: inherit;
  color: inherit;
  margin: 0;
  -webkit-appearance: none;
  appearance: none;
}

.track-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  overflow: hidden;
  pointer-events: none;
}

.track-box.dragover {
  outline: 2px dashed var(--gold);
  outline-offset: 6px;
  border-radius: var(--radius);
}

/* Messaggio breve in basso (per esempio «Aggiunta alla scaletta») */
.fdc-toast {
  position: fixed;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%) translateY(10px);
  z-index: 96;
  max-width: calc(100% - 28px);
  padding: 10px 16px;
  border-radius: 14px;
  border: 1px solid rgba(232, 195, 122, 0.55);
  background: rgba(18, 14, 30, 0.96);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.4;
  text-align: center;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.fdc-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

#addScalettaBtn.added {
  border-color: var(--gold);
  color: var(--gold);
}

/* ============================================================
   TELECOMANDO: TESTO GRANDE E ISTRUZIONI BREVI
   ============================================================ */''')])

patch('public/sw.js', [(
r'''const CACHE = 'festival-canzone-v16';''',
r'''const CACHE = 'festival-canzone-v17';''')])
