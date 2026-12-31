---
name: youtube-miniature
description: Crea 3 miniature YouTube 1280x720 diverse tra loro, partendo da un fotogramma del video o da una foto. Usare quando l'utente chiede miniature, thumbnail o copertine per un video YouTube.
---

# Miniature per YouTube

1. Serve un'immagine dell'utente. Da un video, estrai fotogrammi candidati, guardali e scegli i più nitidi e leggibili:
   `ffmpeg -i video.mp4 -vf "thumbnail=150,scale=1280:-2" -fps_mode vfr -frames:v 12 candidati/%02d.jpg`
   Senza immagini lo sfondo è una tinta unita: avvisa l'utente.
2. Decidi 3 idee davvero diverse (per esempio risultato, problema, confronto), non tre colori della stessa.
3. Scrivi un JSON e genera i PNG. I percorsi delle immagini sono relativi al JSON.

```json
[
  {"nome": "a-risultato", "testo": "MEZZO SECONDO", "immagine": "01.jpg", "stile": "sinistra", "accento": "#e10600"},
  {"nome": "b-problema", "testo": "GOMME FINITE", "immagine": "02.jpg", "stile": "basso"},
  {"nome": "c-confronto", "testo": "QUALE VINCE?", "immagine": "03.jpg", "immagine2": "04.jpg", "stile": "confronto"}
]
```

`node .claude/skills/youtube-miniature/scripts/miniature.js miniature.json uscita/`

Richiede Playwright con Chromium. Crea anche `controllo.png`, con le miniature alla dimensione del telefono.

4. **Guarda** i PNG e `controllo.png`. Correggi se il testo non si legge in piccolo, copre un volto o il soggetto, o finisce in basso a destra dove YouTube mette la durata.
5. Consegna i 3 file con una riga ciascuno su cosa verificano.

Testo massimo 4 parole, un solo soggetto. Non alterare volti o fatti e non mostrare cose assenti dal video. File sotto 2 MB.
