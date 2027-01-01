# Festival della Canzone

Il gioco del festival della canzone: scegli un cantante, scegli il palco, porta la tua canzone. La giuria da casa vota con lo smartphone tramite un codice QR. Funziona come sito web (PWA, anche offline), come programma desktop per Windows (`.exe`) e Linux (`.deb`).

> Nota sul nome: "Festival della Canzone" è un nome originale. Il gioco non usa nomi, loghi o marchi di festival o trasmissioni reali.

## Guida completa

- Nel gioco il pulsante **Guida** in alto apre la guida completa a pagina intera (`guida.html`), stampabile.
- La stessa guida in PDF è in `public/guida.pdf` (pulsante **Scarica la guida in PDF** nella guida). La rigenera il workflow `.github/workflows/guida.yml` con lo script `strumenti/guida-pdf.py`.

## Come si gioca (procedura guidata a 5 passi)

1. **Cantante** — otto voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&B / Soul), Nino Riva (Melodia), Sofia Blu (Cantautorato), Diego Sol (Latin Pop), Yuki Hana (Elettronica), Zoe Flash (Rap). Si può scrivere anche il nome del concorrente (facoltativo): se manca, in classifica compare il nome del cantante.
2. **Palco** — quattro scenografie: Arena, Neon Club, Teatro dell'Opera, Festival al Tramonto. Si può cambiare scena anche durante l'esibizione.
3. **Canzone** — carica il tuo MP3 (o WAV, M4A, OGG; il file resta sul tuo dispositivo) oppure usa il brano strumentale di prova «Luci sul palco» (24 secondi, originale).
4. **Esibizione** — il cantante sale sul palco e canta con la voce della canzone: muove il corpo a tempo e apre e chiude la bocca in sincronia con la musica. Luci, fasci, pulviscolo ed equalizzatore seguono il suono. Play, pausa, avanzamento e ripetizione.
5. **Giuria** — il palco mostra un QR e un codice sala. I giurati aprono il telecomando sullo smartphone, scelgono un voto da 1 a 10 e lo inviano. Sul palco arrivano in tempo reale: numero di voti, media, grafico dei voti da 1 a 10, classifica del festival. Se i telefoni non possono votare, si usa **Prova giuria**; il **Timer votazioni** chiude da solo; **Proclama il vincitore** apre il podio.

Con **Nuova esibizione** si torna al passo 1 per un altro cantante: la sala e la classifica restano. **Azzera il festival** cancella classifica, storico, voti singoli e albo, e riporta i voti a nascosti.

## Storico, media olimpica, applausi

- **Storico delle esibizioni**: sotto la classifica c'è l'elenco delle esibizioni concluse con brano, palco, ora, media e numero di voti. Se i voti singoli sono visibili, lo storico mostra anche chi ha dato quale voto. Riapertura, «Togli ultimo risultato» e «Azzera il festival» aggiornano anche lo storico.
- **Media olimpica**: il pulsante **Media olimpica: accesa/spenta** mostra in classifica la media calcolata senza il voto più alto e il più basso (servono almeno 3 voti per esibizione). La scelta resta nel browser.
- **Applausi e tifo**: a fine esibizione si sentono gli applausi; quando la giuria chiude con una media di 8 o più (con almeno 3 voti) arriva il tifo. I suoni sono creati dal browser, senza file audio. Il pulsante **Applausi: sì/no** li spegne. Accanto c'è il cursore **Volume** (da 0 a 100%): regola il volume di applausi e tifo e la scelta resta nel browser.
- **Nuova versione disponibile**: quando esce una versione nuova del gioco compare in basso l'avviso con **Aggiorna ora**.

## Scaletta del festival

- Al passo **Esibizione** il pulsante **+ Scaletta** aggiunge l'esibizione pronta (cantante, palco, canzone) alla scaletta.
- Al passo **Cantante** il riquadro **Scaletta del festival** mostra la lista in ordine:
  - **↑** e **↓** spostano l'esibizione su o giù nell'ordine della scaletta (l'ordine resta salvato nel browser).
  - **▶** mette in scena subito quella esibizione (la toglie dalla lista).
  - **✕** la toglie dalla lista. **Svuota scaletta** cancella tutto.
- Alla fine delle votazioni il pulsante **Nuova esibizione** diventa **Prossima in scaletta →**: carica la prossima esibizione e apre subito il palco.
- La scaletta si salva nel browser. I file MP3 caricati si salvano nella memoria del dispositivo (IndexedDB): dopo una ricarica restano e ripartono da soli. Se il browser non permette di salvarli, la voce compare con la nota «file da ricaricare» e il palco chiede di scegliere di nuovo il file. Il brano di prova riparte da solo.

## Schermo intero (TV o proiettore)

- Il pulsante **⛶ Schermo intero** in alto a destra (visibile ai passi Esibizione e Giuria) o il tasto **F** attiva lo schermo intero.
- Al passo **Esibizione** il palco riempie lo schermo: barra in alto, passi, barra finale e pulsanti delle scene spariscono.
- Al passo **Giuria** il QR diventa grande e restano accanto i voti in tempo reale, il grafico e la classifica.
- **✕ Esci**, il tasto **F** o **Esc** tornano alla vista normale. Se il browser non permette lo schermo intero, il gioco usa lo stesso la vista grande nella pagina.

## Ripresa della partita

- Il palco ricorda nel browser cantante, scenografia, brano di prova, passo della procedura e sala della giuria. Dopo una ricarica della pagina torni dove eri, con il QR e i voti in tempo reale.
- Il file MP3 caricato si conserva nella memoria del dispositivo (IndexedDB) e resta dopo una ricarica; non viene mai inviato in rete. Se il browser non permette di salvare il file, il palco torna al passo Canzone e chiede di sceglierlo di nuovo.
- Le sale della giuria si salvano su disco (`rooms.json`): nella cartella `.data/` del progetto per il sito web, nella cartella dati del programma per la versione desktop. Dopo un riavvio del server o del programma la sala, i voti e la classifica restano.
- Per cambiare cartella dei dati: variabile d'ambiente `FESTIVAL_DATA_DIR`.

## Albo d'oro ed esportazione

- La classifica del festival si salva anche nel browser (memoria locale). Se la sala scade o si apre una sala nuova, il palco mostra l'**Albo d'oro** salvato, con data e ora.
- Pulsanti nella scheda «Classifica del festival»:
  - **Copia classifica** — testo semplice da incollare in una chat o in un messaggio.
  - **Salva come immagine** — immagine PNG 1080 pixel con il podio e i voti, da condividere.
  - **Scarica CSV** — tabella per Excel o Fogli Google.
- **Proclama il vincitore** apre la schermata del vincitore: podio, coriandoli, nome, brano e media, con immagine da salvare.
- **💾 Salva il festival** scarica un file `.json` con la classifica (albo d'oro) e la scaletta pronta. **📂 Carica il festival** rimette classifica e scaletta da quel file, anche su un altro computer. La musica caricata non entra nel file: resta sul tuo dispositivo.
- I pulsanti si attivano solo quando c'è una classifica. **Azzera il festival** cancella anche l'albo salvato, i voti singoli e riporta i voti a nascosti.

## Giuria da casa con lo smartphone

- Il QR apre `remote.html?room=CODICE`. Ogni telefono riceve un identificativo anonimo e può votare una volta per esibizione (può cambiare voto finché le votazioni sono aperte).
- I telefoni devono poter raggiungere il palco:
  - **Stessa rete Wi-Fi** (programma desktop o `npm start` sul tuo computer): il QR usa in automatico l'indirizzo IP locale del computer.
  - **Sito online** (es. pubblicato su un server): il QR usa l'indirizzo pubblico del sito.
- Senza connessione il palco funziona lo stesso (PWA in cache). Le votazioni via telefono richiedono il collegamento al server.
- **Sito online senza server** (GitHub Pages): il palco usa una sala locale nel browser. **Prova giuria**, timer, classifica, storico, media olimpica, riapertura e vincitore funzionano; il riquadro della giuria lo spiega e nasconde il QR. Per far votare gli smartphone serve il server locale (`npm start` o programma desktop).
- Il brano di prova «Luci sul palco» è anche un file (`public/audio/demo-palco.wav`), quindi funziona anche dal sito statico e offline.

### Nomi dei giurati e voti visibili o segreti

- Ogni giurato può scrivere il proprio nome nel telecomando (facoltativo). Il nome resta salvato sul telefono.
- Di norma il voto è segreto: il palco mostra solo numero di voti, media e grafico. Il telecomando lo ricorda: «Voto segreto: sul palco si vede solo la media.».
- Al passo Giuria il pulsante **Voti singoli: nascosti** mostra o nasconde i voti singoli con i nomi dei giurati (es. «Giulia Rossi · 9»). Quando sono visibili, anche il telecomando avvisa: «Sul palco i voti singoli si vedono con il tuo nome.».
- La scelta vale per la sala, si salva su disco e resta dopo un riavvio. Senza nome il voto compare come «Giurato».
- **Azzera il festival** cancella la lista dei voti singoli e riporta la scelta a **Voti singoli: nascosti**.

### Prova giuria, timer, riapri e vincitore

- **▶ Prova giuria** (al passo Giuria, con votazioni aperte): 5 giurati di prova votano in pochi secondi. Serve per giocare da soli o quando i telefoni non raggiungono il palco. I voti di prova restano nella sala finché non li azzeri; **■ Ferma la prova** interrompe.
- **Timer votazioni**: scegli 30 secondi, 1, 2 o 3 minuti. Il palco e il telecomando mostrano il tempo rimasto e alla fine le votazioni si chiudono da sole e il risultato entra in classifica. «Nessun timer» toglie il limite.
- **↺ Riapri ultima votazione**: dopo la chiusura rimette le votazioni aperte per l'ultima esibizione, toglie il suo risultato dalla classifica e permette di cambiare voto.
- **Togli ultimo risultato**: cancella l'ultima esibizione dalla classifica e i voti di quell'esibizione.
- **👑 Proclama il vincitore**: apre la schermata del vincitore con podio, coriandoli e immagine da salvare.

### Telecomando con Wi-Fi instabile

- Il telecomando mostra un avviso quando la connessione cade («Connessione instabile: riprovo…» o «Telefono offline…») e lo toglie quando torna.
- Se l'invio del voto non riesce, il telefono riprova da solo (fino a 3 tentativi). Se ancora non basta, il voto resta in attesa con il pulsante **Riprova invio** e parte da solo appena torna la rete o si riapre il collegamento.
- Dopo l'invio compare **Voto inviato ✓** e «Voto registrato: N. Puoi cambiarlo finché le votazioni sono aperte.».
- Se le votazioni si chiudono mentre un voto è in attesa, il telecomando avvisa e mostra il risultato.
- Il pulsante **Testo grande** ingrandisce scritte e pulsanti del telecomando e alza il contrasto; la scelta resta sul telefono. Le istruzioni sono in due righe: scegli un voto, tocca Invia voto.
- Il collegamento si riapre da solo: quando si riaccende lo schermo del telefono, quando torna la rete e con un controllo periodico.

## Avvio rapido (PWA / web)

Requisiti: Node.js 22 o più recente.

```bash
npm install        # solo per gli strumenti desktop; il gioco web non ha dipendenze
npm start          # apre il server su http://localhost:3008
```

Nel browser: `http://localhost:3008`. Per installare la PWA come app usa il pulsante **Installa app** in alto (compare quando il browser lo permette), il pulsante di installazione del browser o "Aggiungi a schermata Home" sullo smartphone. Il service worker (`public/sw.js`) salva in cache cantanti, palchi, brano di prova e telecomando: dopo la prima visita il gioco funziona anche offline.

## Test automatici

```bash
node --test        # oppure: npm test
```

I test coprono le API del server: sale, voti, voti singoli, azzeramento, riapertura, ultimo risultato, timer, classifica, storico e media olimpica. Il workflow `.github/workflows/test.yml` li esegue a ogni modifica su `main` e nelle richieste di modifica.

Test del palco nel browser (Playwright + Chromium): `node test-browser/palco.mjs`. Controlla il gioco vero: play, bocca e movimento del cantante, prova giuria, classifica, storico, media olimpica, riapertura, salva/carica il festival, telecomando con testo grande e guida. In locale servono `npm install --no-save playwright` e `npx playwright install chromium`; il workflow dei test lo esegue su ogni modifica. Il workflow `.github/workflows/pages.yml` pubblica la PWA su GitHub Pages a ogni push su `main` e, dopo la pubblicazione, controlla che il sito risponda.

## Programma desktop (`.exe` e `.deb`)

Il guscio Electron (`desktop/main.cjs`) avvia il server locale (anche per i telefoni in Wi-Fi) e apre la finestra di gioco. Usa la porta 3008 (se occupata, una porta libera) e salva i dati della giuria nella sua cartella dati.

```bash
npm install
npm run desktop          # esegue il programma senza creare il pacchetto
npm run dist:linux       # crea dist/Festival-della-Canzone-1.0.0-linux-amd64.deb
npm run dist:win         # crea l'eseguibile Windows (portable + installer NSIS)
```

I programmi pronti si scaricano dalla pagina [Releases](https://github.com/danilodauria/festival-della-canzone/releases):

- `Festival-della-Canzone-1.0.0-setup-x64.exe` — Windows, installazione.
- `Festival-della-Canzone-1.0.0-win-x64.exe` — Windows, versione portabile.
- `Festival-della-Canzone-1.0.0-linux-amd64.deb` — Linux Debian/Ubuntu (`sudo dpkg -i Festival-della-Canzone-1.0.0-linux-amd64.deb`).

La build Windows va fatta su Windows (o con il workflow GitHub). Il workflow `.github/workflows/desktop.yml` crea automaticamente `.deb` (Ubuntu) e `.exe` (Windows) a ogni tag `v*` o avviandolo a mano da **Actions → Desktop → Run workflow**, e li pubblica nella pagina Releases.

## API del server (giuria)

| Metodo | Percorso | Uso |
| --- | --- | --- |
| `POST` | `/api/rooms` | crea una sala, restituisce `code` e `hostKey` |
| `GET` | `/api/rooms/:code` | stato della sala (voti, media, distribuzione, classifica) |
| `GET` | `/api/rooms/:code/events` | flusso in tempo reale (Server-Sent Events) |
| `POST` | `/api/rooms/:code/open` | apre le votazioni per un'esibizione (`hostKey`, `contestant`) |
| `POST` | `/api/rooms/:code/vote` | invia il voto (`voterId`, `score` da 1 a 10, `name` facoltativo) |
| `POST` | `/api/rooms/:code/show` | mostra o nasconde i voti singoli con i nomi (`hostKey`, `showVotes`) |
| `POST` | `/api/rooms/:code/close` | chiude le votazioni e aggiunge il risultato in classifica (`hostKey`) |
| `POST` | `/api/rooms/:code/reset` | azzera la classifica e i voti singoli e nasconde i voti (`hostKey`) |
| `POST` | `/api/rooms/:code/reopen` | riapre l'ultima votazione chiusa e toglie il suo risultato dalla classifica (`hostKey`) |
| `POST` | `/api/rooms/:code/discard` | toglie l'ultimo risultato dalla classifica (`hostKey`) |
| `POST` | `/api/rooms/:code/timer` | imposta il timer in secondi, `null` lo toglie; alla scadenza chiude le votazioni (`hostKey`) |
| `GET` | `/api/network` | indirizzi IP locali (per il QR in Wi-Fi) |

Le stanze vivono in memoria e si salvano su disco; scadono dopo 12 ore di inattività. Il server non usa dipendenze esterne.

## Struttura

```
public/
  index.html, styles*.css, app*.js    procedura guidata, scaletta, palco, giuria (QR, classifica, albo d'oro, schermo intero)
  guida.html, guida.pdf              guida completa del gioco (pagina web stampabile e PDF)
  singer.js                          cantante che canta: bocca in sincronia con la voce e movimento
  track-store.js                     brani caricati conservati sul dispositivo (IndexedDB)
  votes-ui.js                        voti singoli con i nomi: pulsante «Voti singoli» e lista dei voti
  jury-extras.js                     prova giuria, timer, riapri/togli ultimo risultato, proclamazione del vincitore
  storico.js                         storico delle esibizioni e media olimpica
  backup.js                          salva e carica il festival (file JSON)
  update-check.js                    avviso «Nuova versione disponibile», Aggiorna ora e pulsante Installa app
  applause.js                        applausi e tifo creati dal browser
  remote.html, remote.js             telecomando della giuria per smartphone (riprova da solo, nome facoltativo)
  remote-big.js                      telecomando con testo grande
  sw.js, manifest.json               PWA offline
  vendor/qrcode.js                   generatore QR (qrcode-generator, licenza MIT)
  img/                               cantanti, scenografie, icone (icon.svg + PNG)
lib/demo-audio.mjs                   genera in memoria il brano di prova «Luci sul palco»
server.mjs                           server HTTP + API giuria + salvataggio stanze
test/server.test.mjs                 test automatici delle API (node --test)
test/extras.test.mjs                 test di storico, media olimpica, riapertura e azzeramento
test-browser/palco.mjs               test automatico del palco nel browser (Playwright)
strumenti/guida-pdf.py               genera la guida completa in PDF (public/guida.pdf)
.data/rooms.json                     stanze salvate (creata dal server, non nel repository)
desktop/main.cjs                     guscio Electron
electron-builder.yml                 configurazione pacchetti .deb / .exe
.github/workflows/desktop.yml        build automatica .exe e .deb + release
.github/workflows/test.yml           test automatici (server e palco nel browser) a ogni modifica
.github/workflows/guida.yml          rigenera public/guida.pdf quando cambia lo script della guida
.github/workflows/assets.yml         rigenera immagini, icone e libreria QR nel repository
```

## Crediti e licenze

- Codice: licenza MIT (vedi `LICENSE`).
- `public/vendor/qrcode.js`: QR Code Generator per JavaScript di Kazuhiko Arase, licenza MIT.
- Immagini dei cantanti e delle scenografie: generate con intelligenza artificiale per questo progetto.
- Brano «Luci sul palco»: strumentale originale generato da `lib/demo-audio.mjs`, libero da diritti.
- La tua canzone resta tua: il file caricato non viene mai inviato in rete.
