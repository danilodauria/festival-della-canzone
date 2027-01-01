#!/usr/bin/env python3
"""Applica le modifiche di questo aggiornamento (testi + nuove foto cantanti)."""
import io
import os
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def patch(path, pairs):
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    for old, new in pairs:
        if old not in text:
            raise SystemExit(f"Testo non trovato in {path}: {old[:60]!r}")
        text = text.replace(old, new, 1)
    p.write_text(text, encoding="utf-8")
    print("aggiornato", path)


patch("public/app.js", [(
    """    bio: "Voce d'altri tempi, eleganza e stile.",
    img: 'img/avatar-nino.webp',
  },
];""",
    """    bio: "Voce d'altri tempi, eleganza e stile.",
    img: 'img/avatar-nino.webp',
  },
  {
    id: 'sofia',
    name: 'Sofia Blu',
    genre: 'Cantautorato',
    bio: 'Storie semplici, voce calda.',
    img: 'img/avatar-sofia.webp',
  },
  {
    id: 'diego',
    name: 'Diego Sol',
    genre: 'Latin Pop',
    bio: 'Ritmo latino, sole e allegria.',
    img: 'img/avatar-diego.webp',
  },
  {
    id: 'yuki',
    name: 'Yuki Hana',
    genre: 'Elettronica',
    bio: 'Suoni moderni, stile elettrico.',
    img: 'img/avatar-yuki.webp',
  },
  {
    id: 'zoe',
    name: 'Zoe Flash',
    genre: 'Rap',
    bio: 'Parole veloci, carattere forte.',
    img: 'img/avatar-zoe.webp',
  },
];""")])

patch("public/singer.js", [
    (
        """    nino:  { x: 0.524, y: 0.428, w: 0.200, h: 0.048, lip: '#ad6557', lipDark: '#804035' },
  };""",
        """    nino:  { x: 0.524, y: 0.428, w: 0.200, h: 0.048, lip: '#ad6557', lipDark: '#804035' },
    sofia: { x: 0.498, y: 0.404, w: 0.185, h: 0.060, lip: '#b2564f', lipDark: '#853633' },
    diego: { x: 0.487, y: 0.463, w: 0.200, h: 0.066, lip: '#a05a4a', lipDark: '#7a3c32' },
    yuki:  { x: 0.482, y: 0.435, w: 0.200, h: 0.062, lip: '#b05056', lipDark: '#84363c' },
    zoe:   { x: 0.475, y: 0.477, w: 0.195, h: 0.062, lip: '#8e4a44', lipDark: '#66302c' },
  };"""),
    (
        """    const cx = W / 2;
    const cy = H / 2;
    const rx = W * (0.42 + 0.05 * open);
    const ry = H * (0.10 + 0.34 * open);

    // Labbra (bordo esterno).
    ctx.fillStyle = m.lip;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.07, ry + H * 0.06, 0, 0, Math.PI * 2);""",
        """    const cx = W / 2;
    const cy = H / 2;
    // Bocca proporzionata al viso: un po' più piccola, sembra del personaggio.
    const rx = W * (0.33 + 0.04 * open);
    const ry = H * (0.08 + 0.28 * open);

    // Labbra (bordo esterno).
    ctx.fillStyle = m.lip;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.05, ry + H * 0.05, 0, 0, Math.PI * 2);"""),
])

patch("public/sw.js", [
    ("const CACHE = 'festival-canzone-v20';", "const CACHE = 'festival-canzone-v21';"),
    (
        "  './img/avatar-nino.webp',\n",
        "  './img/avatar-nino.webp',\n  './img/avatar-sofia.webp',\n  './img/avatar-diego.webp',\n  './img/avatar-yuki.webp',\n  './img/avatar-zoe.webp',\n",
    ),
])

patch("README.md", [(
    "1. **Cantante** — quattro voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&B / Soul), Nino Riva (Melodia).",
    "1. **Cantante** — otto voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&B / Soul), Nino Riva (Melodia), Sofia Blu (Cantautorato), Diego Sol (Latin Pop), Yuki Hana (Elettronica), Zoe Flash (Rap).",
)])

patch("public/guida.html", [(
    "scegli una delle quattro voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&amp;B / Soul), Nino Riva (Melodia).",
    "scegli una delle otto voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&amp;B / Soul), Nino Riva (Melodia), Sofia Blu (Cantautorato), Diego Sol (Latin Pop), Yuki Hana (Elettronica), Zoe Flash (Rap).",
)])

patch("strumenti/guida-pdf.py", [(
    'b("Cantante:") + " quattro voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&amp;B / Soul), Nino Riva (Melodia).',
    'b("Cantante:") + " otto voci: Luna Vale (Pop), Marco Ferro (Rock), Aisha Moon (R&amp;B / Soul), Nino Riva (Melodia), Sofia Blu (Cantautorato), Diego Sol (Latin Pop), Yuki Hana (Elettronica), Zoe Flash (Rap).',
)])

(ROOT / "PROMEMORIA.md").write_text("""# Promemoria — prossimi passi per Festival della Canzone

Lista dei follow-up proposti, in ordine di valore. Nessuno è ancora iniziato.

1. **Modalità microfono: barra di intonazione e punteggio dal vivo**
   - Manca a un gioco di canto: il pubblico vede subito se il cantante è intonato.
   - Spenta all'inizio, avviso di usare cuffie o volume basso (eco e ritardi).
   - Il microfono è locale: nessun audio esce dal dispositivo.

2. **Effetti voce (eco, sala, robot, coro)**
   - Il motore audio è già nel browser; pochi effetti rendono l'esibizione più divertente senza file nuovi.
   - Stesso avviso del punto 1, più un pulsante per spegnere tutto.

3. **Rifinitura d'uso sul telefono**
   - Trascinare le voci della scaletta (le frecce ↑↓ sono piccole).
   - Controllare le zone del notch e la barra di navigazione del telefono.

4. **Accessibilità: tastiera, etichette e contrasto**
   - Ordine dei tasti Tab, testi alternativi delle immagini, contrasto dei colori.
   - Allarga il pubblico (anche anziani e bambini) con modifiche piccole.

5. **Archivio di più festival**
   - Oggi nel browser resta un solo palco. Un elenco di serate con nome e data evita di perdere la classifica precedente.

6. **Più controlli automatici prima di pubblicare**
   - Controllo automatico: niente scorrimento orizzontale a 320, 360 e 390 pixel.
   - Controllo che il sito online serva la versione giusta della cache.

7. **Pacchetti desktop più affidabili**
   - Icona e nome corretti e prova di avvio nel processo automatico.
   - La firma del programma costa denaro e va decisa a parte.
""", encoding="utf-8")
print("creato PROMEMORIA.md")

FOTO = {
    "sofia": "https://www.codebuff.com/api/v1/generate-image/5eed3b3f-7551-483c-8aab-fc8a267c2684.jpg",
    "diego": "https://www.codebuff.com/api/v1/generate-image/1e786d8c-b93e-40fc-9120-22a95345e318.jpg",
    "yuki": "https://www.codebuff.com/api/v1/generate-image/1e7c65ab-1358-4ad4-acde-3ea8a84b4110.jpg",
    "zoe": "https://www.codebuff.com/api/v1/generate-image/96993fa0-7158-4fd5-ba2a-2c2442c1534e.jpg",
}

from PIL import Image

for name, url in FOTO.items():
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as res:
        data = res.read()
    im = Image.open(io.BytesIO(data)).convert("RGB").resize((440, 592), Image.LANCZOS)
    out = ROOT / "public" / "img" / f"avatar-{name}.webp"
    im.save(out, "WEBP", quality=80, method=6)
    print("foto", out.name, os.path.getsize(out))
