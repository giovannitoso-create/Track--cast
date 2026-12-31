---
name: youtube-shorts
description: Ricava 5 Shorts verticali da un video lungo, scegliendo i momenti dalla trascrizione e tagliandoli in 1080x1920 con ffmpeg. Usare quando l'utente vuole Shorts, clip o versioni verticali di un video.
---

# Da video lungo a 5 Shorts

1. Servono il file video e una trascrizione con i tempi (SRT/VTT; da YouTube Studio: Sottotitoli). Senza trascrizione chiedila: non indovinare i momenti.
2. Scegli 5 momenti che si capiscono da soli: un'idea, un inizio forte nei primi 2 secondi, una conclusione. Durata 20-60 s, mai oltre 180. Inizia e finisci su frasi complete, senza sovrapposizioni.
3. Mostra la tabella `# | Inizio-Fine | Aggancio | Perché funziona | Titolo` e procedi al taglio.
4. Scrivi il JSON e taglia:

```json
[{"nome": "1-pressioni", "inizio": "00:01:12.5", "fine": "00:01:48", "modo": "ritaglio", "centro": 0.5}]
```

`python3 .claude/skills/youtube-shorts/scripts/taglia.py video.mp4 clip.json uscita/`

- `ritaglio`: riempie lo schermo; `centro` da 0 (sinistra) a 1 (destra) segue il soggetto.
- `sfondo`: video intero su fondo sfocato; usalo per grafici, schermate o due persone.

5. Estrai un fotogramma da ogni clip e **guardalo**: se il soggetto è tagliato cambia `centro` o `modo`.
6. Consegna i file con titolo e una riga di descrizione. Se i momenti buoni sono meno di 5, dillo invece di riempire. Non pubblicare.
