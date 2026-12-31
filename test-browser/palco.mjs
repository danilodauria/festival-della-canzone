/*
 * Test automatico del palco nel browser (Playwright + Chromium).
 * Controlla il gioco vero: play, bocca e movimento del cantante, prova
 * giuria, classifica, storico, media olimpica, riapertura, salva/carica,
 * applausi, telecomando con testo grande, guida.
 *
 * Si avvia con:  node test-browser/palco.mjs
 * (servono playwright e chromium:  npm i --no-save playwright && npx playwright install chromium)
 */
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.log('Playwright non è installato: test del browser saltato.');
  process.exit(0);
}

const dataDir = await mkdtemp(join(tmpdir(), 'fdc-browser-'));
const srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true, dataDir });
const base = `http://127.0.0.1:${srv.port}`;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];

async function waitFor(page, fn, arg, timeout = 12000) {
  await page.waitForFunction(fn, arg, { timeout });
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  // --- Palco: brano di prova e passo Esibizione ---
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(base + '/?d=4', { waitUntil: 'load' });
  await waitFor(page, () => ['1', '3'].includes(document.querySelector('.panel.active')?.dataset.panel));
  // Arriva al passo Canzone, sceglie il brano di prova e va al palco.
  while (await page.evaluate(() => document.querySelector('.panel.active')?.dataset.panel !== '3')) {
    await page.click('#nextBtn');
    await page.waitForTimeout(300);
  }
  await page.click('#demoBtn');
  await waitFor(page, () => !document.getElementById('nextBtn').disabled);
  while (await page.evaluate(() => document.querySelector('.panel.active')?.dataset.panel !== '4')) {
    await page.click('#nextBtn');
    await page.waitForTimeout(300);
  }

  // --- Play: bocca disegnata, corpo che si muove, dondolo ---
  await page.click('#playBtn');
  await page.waitForTimeout(1400);
  const canto = await page.evaluate(() => {
    const c = document.getElementById('mouthOverlay');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return {
      playing: document.getElementById('stage').classList.contains('playing'),
      mouthPixels: n,
      opacity: Number(getComputedStyle(c).opacity),
      transform: document.getElementById('singer').style.transform,
      groove: getComputedStyle(document.querySelector('.singer-frame')).animationName,
      fxOn: !!document.getElementById('fxBtn'),
    };
  });
  assert.equal(canto.playing, true, 'il palco deve essere in riproduzione');
  assert.ok(canto.mouthPixels > 100, 'la bocca del cantante deve essere disegnata');
  assert.ok(canto.opacity > 0, 'la bocca deve essere visibile');
  assert.match(canto.transform, /translateX\(-50%\)/, 'il corpo del cantante deve muoversi');
  assert.equal(canto.groove, 'groove', 'il riquadro del cantante deve dondolare');
  assert.equal(canto.fxOn, true, 'il pulsante Applausi deve esserci');
  await page.click('#playBtn');
  await page.waitForTimeout(300);

  // --- Giuria: prova giuria, telecomando, classifica, storico, media olimpica ---
  await page.click('#nextBtn');
  await waitFor(page, () => document.querySelector('.panel.active')?.dataset.panel === '5');
  await waitFor(page, () => document.getElementById('roomCode').textContent !== '—');
  const room = await page.evaluate(() => document.getElementById('roomCode').textContent);
  await page.click('#demoJuryBtn');
  await waitFor(page, () => document.getElementById('voteCount').textContent === '5', null, 15000);

  // --- Telecomando (votazioni aperte): testo grande e istruzioni brevi ---
  const remote = await ctx.newPage();
  remote.on('pageerror', (e) => errors.push('remote pageerror: ' + e.message));
  await remote.goto(`${base}/remote.html?room=${room}`, { waitUntil: 'load' });
  await waitFor(remote, () => document.querySelector('.r-score'));
  const piccolo = await remote.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.r-score')).fontSize));
  await remote.click('#rBigBtn');
  const grande = await remote.evaluate(() => ({
    attivo: document.body.classList.contains('r-big'),
    testo: document.getElementById('rBigBtn').textContent,
    font: parseFloat(getComputedStyle(document.querySelector('.r-score')).fontSize),
    passi: document.querySelectorAll('.r-steps li').length,
  }));
  assert.equal(grande.attivo, true);
  assert.match(grande.testo, /Testo normale/);
  assert.ok(grande.font > piccolo, 'con Testo grande i voti devono essere più grandi');
  assert.equal(grande.passi, 2, 'il telecomando deve avere due istruzioni brevi');
  await remote.close();

  await page.click('#closeVoteBtn');
  await waitFor(page, () => document.querySelectorAll('#ranking .rank-item').length === 1);
  await waitFor(page, () => document.querySelectorAll('#storicoList .storico-item').length === 1);

  // Media olimpica: si accende, cambia il punteggio e si rispegne.
  const prima = await page.evaluate(() => document.querySelector('#ranking .rank-item .rank-score').textContent);
  await page.click('#olympicBtn');
  const acceso = await page.evaluate(() => ({
    testo: document.getElementById('olympicBtn').textContent,
    title: document.querySelector('#ranking .rank-item .rank-score').title,
  }));
  assert.match(acceso.testo, /accesa/);
  assert.match(acceso.title, /Media olimpica/);
  await page.click('#olympicBtn');
  const dopo = await page.evaluate(() => document.querySelector('#ranking .rank-item .rank-score').textContent);
  assert.equal(prima, dopo, 'con la media olimpica spenta torna il punteggio normale');

  // Storico: voti segreti finché non si mostrano; poi nomi e voti.
  const segreti = await page.evaluate(() => document.querySelector('#storicoList').textContent);
  assert.match(segreti, /Voti segreti/);
  await page.click('#showVotesBtn');
  await waitFor(page, () => document.querySelectorAll('#storicoList .storico-votes .pill').length === 5);

  // Salva il festival: scarica un file JSON con la classifica.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#saveFestivalBtn'),
  ]);
  assert.match(download.suggestedFilename(), /^festival-della-canzone-\d{4}-\d{2}-\d{2}\.json$/);
  const savePath = join(dataDir, 'backup.json');
  await download.saveAs(savePath);

  // Riapri: la classifica e lo storico si svuotano.
  await page.click('#reopenBtn');
  await waitFor(page, () => document.querySelectorAll('#ranking .rank-item').length === 0);
  await waitFor(page, () => document.querySelectorAll('#storicoList .storico-item').length === 0);
  await page.click('#closeVoteBtn');
  await waitFor(page, () => document.querySelectorAll('#ranking .rank-item').length === 1);

  // Carica il festival: il file salvato rimette la classifica nell'albo.
  await page.evaluate(() => { try { localStorage.removeItem('fdc_albo_v1'); } catch {} });
  await page.evaluate(() => { window.confirm = () => true; });
  // Azzera la sala per vedere l'albo caricato.
  await page.click('#resetRankBtn');
  await waitFor(page, () => document.querySelectorAll('#ranking .rank-item').length === 0);
  await page.setInputFiles('#loadFestivalInput', savePath);
  await waitFor(page, () => document.querySelectorAll('#ranking .rank-item').length === 1);
  assert.match(await page.evaluate(() => document.getElementById('backupNote').textContent), /File caricato/);

  // --- Guida ---
  await page.goto(base + '/guida.html', { waitUntil: 'load' });
  const guida = await page.evaluate(() => ({
    titolo: document.querySelector('h1').textContent,
    pdf: Boolean(document.querySelector('a[href="guida.pdf"]')),
    sezioni: document.querySelectorAll('h2').length,
  }));
  assert.match(guida.titolo, /Festival della Canzone/);
  assert.equal(guida.pdf, true, 'la guida deve linkare il PDF');
  assert.ok(guida.sezioni >= 15, 'la guida deve avere tutte le sezioni');

  assert.deepEqual(errors, [], 'la pagina non deve dare errori');
  console.log('Test del palco nel browser: superato.');
} finally {
  await browser.close();
  await new Promise((resolve) => srv.server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
}
