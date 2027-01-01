#!/usr/bin/env python3
"""Genera la guida completa del Festival della Canzone in PDF.

Uso:  python3 strumenti/guida-pdf.py
Esce: public/guida.pdf

Serve la libreria reportlab (in GitHub Actions la installa il workflow
.github/workflows/guida.yml; in locale:  pip install reportlab).
"""
import os
import sys
from xml.sax.saxutils import escape

try:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import cm
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_CENTER
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
        PageBreak, KeepTogether, ListFlowable, ListItem,
    )
except ImportError:
    sys.stderr.write("Manca reportlab. Esegui:  pip install reportlab\n")
    sys.exit(1)

QUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(QUI)
USCITA = os.path.join(REPO, "public", "guida.pdf")

VERSIONE = "1.0.0"
ORO = colors.HexColor("#8a6414")
ORO_CHIARO = colors.HexColor("#e8c37a")
INCHIOSTRO = colors.HexColor("#1b1726")
TESTO = colors.HexColor("#2a2633")
TENUE = colors.HexColor("#5b5566")
SFONDO = colors.HexColor("#f7f2e6")
LINEA = colors.HexColor("#d8cdb6")

st = {
    "titolo": ParagraphStyle("titolo", fontName="Helvetica-Bold", fontSize=28, leading=32, textColor=INCHIOSTRO, alignment=TA_CENTER, spaceAfter=6),
    "sottotitolo": ParagraphStyle("sottotitolo", fontName="Helvetica", fontSize=13, leading=18, textColor=TENUE, alignment=TA_CENTER, spaceAfter=18),
    "occhiello": ParagraphStyle("occhiello", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=ORO, alignment=TA_CENTER, spaceAfter=4),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=15.5, leading=19, textColor=ORO, spaceBefore=14, spaceAfter=6),
    "h3": ParagraphStyle("h3", fontName="Helvetica-Bold", fontSize=11.5, leading=15, textColor=INCHIOSTRO, spaceBefore=8, spaceAfter=3),
    "p": ParagraphStyle("p", fontName="Helvetica", fontSize=10.2, leading=14.4, textColor=TESTO, spaceAfter=6),
    "nota": ParagraphStyle("nota", fontName="Helvetica-Oblique", fontSize=9.2, leading=13, textColor=TENUE, spaceAfter=6),
    "li": ParagraphStyle("li", fontName="Helvetica", fontSize=10.2, leading=14.2, textColor=TESTO, spaceAfter=3),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=9.4, leading=12.6, textColor=TESTO),
    "cellb": ParagraphStyle("cellb", fontName="Helvetica-Bold", fontSize=9.4, leading=12.6, textColor=INCHIOSTRO),
    "indice": ParagraphStyle("indice", fontName="Helvetica", fontSize=10.2, leading=15, textColor=TESTO),
}


def b(t):
    return "<b>%s</b>" % escape(t)


def code(t):
    return '<font face="Courier">%s</font>' % escape(t)


def par(testo, stile="p"):
    return Paragraph(testo, st[stile])


def elenco(voci, numerato=False):
    items = [ListItem(Paragraph(v, st["li"]), leftIndent=14, value=None) for v in voci]
    return ListFlowable(
        items,
        bulletType="1" if numerato else "bullet",
        start="1" if numerato else None,
        bulletFontSize=9,
        bulletColor=ORO,
        leftIndent=16,
        spaceAfter=6,
    )


def tabella(righe, larghezze):
    dati = []
    for i, r in enumerate(righe):
        stile = "cellb" if i == 0 else "cell"
        dati.append([Paragraph(c, st[stile]) for c in r])
    t = Table(dati, colWidths=larghezze, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), SFONDO),
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, LINEA),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, LINEA),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def riquadro(flusso):
    t = Table([[flusso]], colWidths=[A4[0] - 4.0 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SFONDO),
        ("BOX", (0, 0), (-1, -1), 0.7, LINEA),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
        ("TOPPADDING", (0, 0), (-1, -1), 9),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def numero_pagina(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(LINEA)
    canvas.setLineWidth(0.5)
    canvas.line(2.0 * cm, 1.45 * cm, A4[0] - 2.0 * cm, 1.45 * cm)
    canvas.setFont("Helvetica", 8.2)
    canvas.setFillColor(TENUE)
    canvas.drawString(2.0 * cm, 1.0 * cm, "Festival della Canzone · Guida completa · versione %s" % VERSIONE)
    canvas.drawRightString(A4[0] - 2.0 * cm, 1.0 * cm, "Pagina %d" % doc.page)
    canvas.restoreState()


def copertina(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#0a0812"))
    canvas.rect(0, A4[1] - 4.6 * cm, A4[0], 4.6 * cm, stroke=0, fill=1)
    canvas.setFillColor(ORO_CHIARO)
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawCentredString(A4[0] / 2, A4[1] - 1.7 * cm, "GUIDA COMPLETA")
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 25)
    canvas.drawCentredString(A4[0] / 2, A4[1] - 2.7 * cm, "Festival della Canzone")
    canvas.setFont("Helvetica", 10.5)
    canvas.setFillColor(colors.HexColor("#e8dfc8"))
    canvas.drawCentredString(A4[0] / 2, A4[1] - 3.5 * cm, "Il gioco del festival: cantanti, palchi, la tua canzone e la giuria da casa")
    canvas.restoreState()
    numero_pagina(canvas, doc)


def costruisci(testo):
    F = []

    # --- Copertina ---
    F.append(Spacer(1, 3.4 * cm))
    F.append(par("Festival della Canzone", "titolo"))
    F.append(par("Guida completa · versione %s" % VERSIONE, "sottotitolo"))
    F.append(riquadro([
        par(b("In breve.") + " Cinque passi: <b>Cantante</b> → <b>Palco</b> → <b>Canzone</b> → <b>Esibizione</b> → <b>Giuria</b>. Alla fine si proclama il vincitore.", "p"),
        par("Funziona come sito web (anche offline), come programma desktop per Windows (" + code(".exe") + ") e Linux (" + code(".deb") + "). Non servono account e la tua canzone non viene mai inviata in rete.", "p"),
    ]))
    F.append(Spacer(1, 0.5 * cm))
    F.append(par("Indice", "h3"))
    indice = [
        "1. Avvio del gioco",
        "2. I cinque passi",
        "3. Il cantante canta e si muove",
        "4. Scaletta del festival",
        "5. Giuria con lo smartphone (codice QR)",
        "6. Il telecomando dei giurati",
        "7. Prova giuria, timer, riapri, togli",
        "8. Classifica, media olimpica, storico",
        "9. Proclamazione del vincitore",
        "10. Albo d'oro, salva/carica il festival, esporta",
        "11. Schermo intero per TV o proiettore",
        "12. Gioco offline e telefoni in Wi-Fi",
        "13. Programma per Windows e Linux",
        "14. Problemi comuni",
        "15. Privacy e diritti",
    ]
    F.append(elenco(indice))
    F.append(PageBreak())

    # --- 1 ---
    F.append(par("1. Avvio del gioco", "h2"))
    F.append(elenco([
        b("Sito web (PWA):") + " apri l'indirizzo del gioco nel browser. Per installarlo come app tocca " + b("Installa app") + " in alto (compare quando il browser lo permette) oppure usa il pulsante di installazione del browser (su smartphone: «Aggiungi a schermata Home»).",
        b("Programma desktop:") + " installa " + code("Festival-della-Canzone-1.0.0-setup-x64.exe") + " su Windows oppure " + code("Festival-della-Canzone-1.0.0-linux-amd64.deb") + " su Linux. I file sono nella pagina Releases di GitHub.",
        b("Dal codice:") + " con Node.js 22 o più recente, apri la cartella del progetto, esegui " + code("npm start") + " e apri " + code("http://localhost:3008") + ".",
        "Il gioco ricorda nel browser cantante, palco, brano, passo e sala: dopo una ricarica torni dove eri. Il file audio caricato resta nella memoria del dispositivo.",
    ]))

    # --- 2 ---
    F.append(par("2. I cinque passi", "h2"))
    F.append(elenco([
        b("Cantante:") + " otto voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&amp;B / Soul), Nino Riva (Melodia), Sofia Blu (Cantautorato), Diego Sol (Latin Pop), Yuki Hana (Elettronica), Zoe Flash (Rap). Puoi scrivere anche il nome del concorrente (facoltativo): se manca, in classifica compare il nome del cantante.",
        b("Palco:") + " quattro scenografie: Arena, Neon Club, Teatro dell'Opera, Festival al Tramonto. Si può cambiare scena anche durante l'esibizione.",
        b("Canzone:") + " carica un tuo file audio (MP3, WAV, M4A, OGG) oppure usa il brano di prova «Luci sul palco» (24 secondi, originale). Il file non viene mai inviato in rete.",
        b("Esibizione:") + " il cantante sale sul palco e canta. Play, pausa, avanzamento, tempo, ripetizione, volume del dispositivo.",
        b("Giuria:") + " il palco mostra il codice QR e il codice sala; i giurati votano da 1 a 10 e i voti arrivano in tempo reale.",
    ]))
    F.append(par(b("Applausi e tifo.") + " A fine esibizione si sentono gli applausi; quando la giuria chiude con una media di 8 o più (con almeno 3 voti) arriva il tifo. I suoni sono creati dal browser, senza file audio. Al passo Esibizione, accanto ai palchi, ci sono il pulsante " + b("Applausi: sì/no") + " e il cursore " + b("Volume") + " (da 0 a 100%): la scelta resta nel browser.", "p"))
    F.append(par("In basso ci sono " + b("← Indietro") + " e " + b("Avanti →") + " (oppure " + b("Nuova esibizione →") + " al passo Giuria). Tutto si salva da solo.", "p"))

    # --- 3 ---
    F.append(par("3. Il cantante canta e si muove", "h2"))
    F.append(elenco([
        "La bocca del cantante si apre e si chiude " + b("in sincronia con la voce della canzone") + ": il gioco legge le frequenze medie del brano (circa 250–3400 Hz).",
        "Il corpo si muove a tempo: rimbalzo sul basso, oscillazione e piccolo dondolo del riquadro. Luci, fasci, pulviscolo ed equalizzatore seguono il suono.",
        "Se il sistema chiede «riduci movimento», il corpo resta fermo e la bocca continua.",
    ]))

    # --- 4 ---
    F.append(par("4. Scaletta del festival", "h2"))
    F.append(elenco([
        "Al passo " + b("Esibizione") + " il pulsante " + b("+ Scaletta") + " aggiunge l'esibizione pronta (cantante, palco, canzone) alla scaletta.",
        "Al passo " + b("Cantante") + " il riquadro " + b("Scaletta del festival") + " mostra la lista: ↑ e ↓ spostano l'esibizione, ▶ la mette in scena subito, ✕ la toglie, «Svuota scaletta» cancella tutto. L'ordine resta salvato nel browser.",
        "Alla fine delle votazioni " + b("Prossima in scaletta →") + " carica la prossima esibizione e apre il palco.",
        "I file audio caricati si salvano sul dispositivo e restano dopo una ricarica. Se il browser non lo permette, la voce mostra «file da ricaricare».",
    ]))

    # --- 5 ---
    F.append(par("5. Giuria con lo smartphone (codice QR)", "h2"))
    F.append(elenco([
        "Al passo Giuria il palco crea una " + b("sala") + " con un codice di 5 caratteri e un QR.",
        "I giurati inquadrano il QR con la fotocamera del telefono: si apre il telecomando " + code("remote.html?room=CODICE") + ". In alternativa scrivono il codice.",
        "Ogni telefono riceve un identificativo anonimo e può votare " + b("una volta per esibizione") + "; può cambiare voto finché le votazioni sono aperte.",
        "I telefoni devono raggiungere il palco: stessa rete Wi-Fi (programma desktop o " + code("npm start") + ": il QR usa l'indirizzo IP locale del computer) oppure lo stesso sito online.",
    ]))
    F.append(par("Voti segreti o visibili", "h3"))
    F.append(elenco([
        "Di norma il voto è " + b("segreto") + ": il palco mostra numero di voti, media e grafico.",
        "Il pulsante " + b("Voti singoli: nascosti/visibili") + " mostra o nasconde i voti singoli con i nomi dei giurati.",
        "Ogni giurato può scrivere il proprio nome nel telecomando (facoltativo). Senza nome compare «Giurato».",
    ]))

    # --- 6 ---
    F.append(par("6. Il telecomando dei giurati", "h2"))
    F.append(elenco([
        "Si sceglie un voto da 1 a 10 e si tocca " + b("Invia voto") + "; poi compare «Voto inviato ✓» e si può cambiare voto finché le votazioni sono aperte.",
        "Se la connessione cade il telecomando avvisa («Connessione instabile» o «Telefono offline»), riprova da solo l'invio e si ricollega quando torna la rete.",
        "Il " + b("timer") + " delle votazioni si vede anche sul telefono.",
        "Il pulsante " + b("Testo grande") + " ingrandisce scritte e pulsanti e alza il contrasto; la scelta resta sul telefono. Le istruzioni sono in due righe: scegli un voto, tocca Invia voto.",
    ]))

    # --- 7 ---
    F.append(par("7. Prova giuria, timer, riapri, togli", "h2"))
    F.append(tabella([
        ["Pulsante", "Cosa fa"],
        ["Prova giuria", "5 giurati di prova votano in pochi secondi. Serve per giocare da soli o se i telefoni non raggiungono il palco. «Ferma la prova» interrompe."],
        ["Timer votazioni", "30 secondi, 1, 2 o 3 minuti (oppure nessun timer). Alla scadenza le votazioni si chiudono da sole e il risultato entra in classifica."],
        ["Riapri ultima votazione", "Riapre l'ultima esibizione chiusa, toglie il suo risultato dalla classifica e permette di cambiare voto. I voti già dati restano."],
        ["Togli ultimo risultato", "Cancella l'ultima esibizione dalla classifica, dallo storico e i suoi voti."],
        ["Chiudi votazioni", "Chiude subito le votazioni e mette il risultato in classifica."],
        ["Azzera il festival", "Cancella classifica, storico, voti singoli e albo salvato; riporta i voti a nascosti."],
    ], [3.6 * cm, 13.4 * cm]))

    # --- 8 ---
    F.append(par("8. Classifica, media olimpica, storico", "h2"))
    F.append(elenco([
        "La " + b("classifica del festival") + " ordina le esibizioni per media (a parità, più voti; poi la prima arrivata).",
        b("Media olimpica:") + " il pulsante «Media olimpica: accesa/spenta» mostra in classifica la media calcolata " + b("senza il voto più alto e il più basso") + ". Servono almeno 3 voti per esibizione; con meno voti resta la media normale. La scelta resta nel browser.",
        b("Storico delle esibizioni:") + " sotto la classifica c'è l'elenco delle esibizioni concluse con brano, palco, ora, media e numero di voti. Se i voti singoli sono visibili, lo storico mostra anche chi ha dato quale voto. Riapertura, «Togli ultimo risultato» e «Azzera il festival» aggiornano anche lo storico.",
        "Il grafico a barre mostra quanti voti ha preso ogni punteggio da 1 a 10.",
    ]))

    # --- 9 ---
    F.append(par("9. Proclamazione del vincitore", "h2"))
    F.append(elenco([
        "Il pulsante " + b("Proclama il vincitore") + " apre la schermata del vincitore: podio, coriandoli, foto, nome, brano e media.",
        b("Salva come immagine") + " crea un PNG da condividere; " + b("Chiudi") + " (o Esc, o un clic fuori) torna alla classifica.",
    ]))

    # --- 10 ---
    F.append(par("10. Albo d'oro, salva/carica il festival, esporta", "h2"))
    F.append(elenco([
        "La classifica si salva anche nel browser (" + b("albo d'oro") + "): se la sala scade o se ne apre una nuova, il palco mostra l'albo salvato con data e ora.",
        b("Copia classifica") + ", " + b("Salva come immagine") + " (PNG 1080 pixel) e " + b("Scarica CSV") + " (per Excel o Fogli Google).",
        b("Salva il festival") + " scarica un file " + code(".json") + " con la classifica e la scaletta pronta. " + b("Carica il festival") + " rimette classifica e scaletta da quel file, anche su un altro computer. La musica caricata non entra nel file: resta sul tuo dispositivo.",
        "Le sale della giuria si salvano su disco (" + code("rooms.json") + "): nella cartella " + code(".data/") + " per il sito web, nella cartella dati del programma desktop. Scadono dopo 12 ore di inattività.",
    ]))

    # --- 11 ---
    F.append(par("11. Schermo intero per TV o proiettore", "h2"))
    F.append(elenco([
        b("Schermo intero") + " in alto a destra (passi Esibizione e Giuria) oppure il tasto " + b("F") + ".",
        "Al passo Esibizione il palco riempie lo schermo; al passo Giuria il QR diventa grande e restano accanto voti, grafico e classifica.",
        b("Esci") + ", " + b("F") + " o " + b("Esc") + " tornano alla vista normale.",
    ]))

    # --- 12 ---
    F.append(par("12. Gioco offline e telefoni in Wi-Fi", "h2"))
    F.append(elenco([
        "Il service worker salva in cache il gioco (cantanti, palchi, brano di prova, telecomando, guida): dopo la prima visita funziona anche senza connessione.",
        "Quando esce una versione nuova compare in basso " + b("«Nuova versione disponibile»") + " con il pulsante " + b("Aggiorna ora") + ": toccalo per passare alla versione nuova.",
        "Il badge " + b("Offline") + " ricorda che il palco resta acceso; le votazioni via telefono richiedono il collegamento al server.",
        "Se il gioco è aperto dal sito online senza server, la sala resta nel browser: la giuria vota con " + b("Prova giuria") + " e classifica, storico, media olimpica e vincitore funzionano lo stesso. Per votare dagli smartphone avvia il gioco sul computer o usa il programma desktop.",
    ]))

    # --- 13 ---
    F.append(par("13. Programma per Windows e Linux", "h2"))
    F.append(elenco([
        b("Windows:") + " " + code("Festival-della-Canzone-1.0.0-setup-x64.exe") + " (installazione) oppure " + code("Festival-della-Canzone-1.0.0-win-x64.exe") + " (portabile).",
        b("Linux Debian/Ubuntu:") + " " + code("sudo dpkg -i Festival-della-Canzone-1.0.0-linux-amd64.deb") + ".",
        "Il programma avvia il server locale (anche per i telefoni in Wi-Fi) e apre la finestra di gioco; usa la porta 3008 o una porta libera.",
    ]))

    # --- 14 ---
    F.append(par("14. Problemi comuni", "h2"))
    F.append(tabella([
        ["Problema", "Soluzione"],
        ["Il telefono apre il QR ma non trova la sala", "Controlla che telefono e palco siano sulla stessa rete Wi-Fi e che il computer non abbia il firewall chiuso sulla porta 3008. In alternativa usa «Prova giuria»."],
        ["L'audio non parte", "Tocca di nuovo Play: il browser vuole un tocco per far partire il suono."],
        ["Il file caricato non si ritrova dopo la ricarica", "Il browser non permette di salvarlo: scegli di nuovo il file audio oppure usa il brano di prova."],
        ["La sala non c'è più", "È scaduta dopo 12 ore: al passo Giuria il gioco ne crea una nuova; la classifica resta nell'albo salvato."],
        ["Vedo ancora la versione vecchia", "Tocca «Aggiorna ora» quando compare l'avviso, oppure ricarica la pagina."],
    ], [5.2 * cm, 11.8 * cm]))

    # --- 15 ---
    F.append(par("15. Privacy e diritti", "h2"))
    F.append(elenco([
        "Nessun account e nessun tracciamento. La canzone caricata non lascia il tuo dispositivo.",
        "Codice con licenza MIT; brano di prova «Luci sul palco» generato dal programma, libero da diritti; immagini dei cantanti e dei palchi create per questo progetto.",
        "«Festival della Canzone» è un nome originale: il gioco non usa nomi, loghi o marchi di festival o trasmissioni reali.",
    ]))

    F.append(Spacer(1, 0.4 * cm))
    F.append(par("Festival della Canzone · guida completa · versione %s · codice MIT" % VERSIONE, "nota"))
    return F


def main():
    os.makedirs(os.path.dirname(USCITA), exist_ok=True)
    doc = SimpleDocTemplate(
        USCITA,
        pagesize=A4,
        leftMargin=2.0 * cm,
        rightMargin=2.0 * cm,
        topMargin=1.9 * cm,
        bottomMargin=2.0 * cm,
        title="Festival della Canzone — Guida completa",
        author="Festival della Canzone",
        subject="Guida completa al gioco Festival della Canzone",
        creator="Festival della Canzone",
    )
    doc.build(costruisci(None), onFirstPage=copertina, onLaterPages=numero_pagina)
    print("Guida PDF pronta: %s (%d byte)" % (os.path.relpath(USCITA, REPO), os.path.getsize(USCITA)))


if __name__ == "__main__":
    main()
