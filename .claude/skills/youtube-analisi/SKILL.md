---
name: youtube-analisi
description: Analizza un canale o un video YouTube con i dati di YouTube Studio, trova dove gli spettatori smettono di guardare e propone cosa cambiare nel prossimo video. Usare per fidelizzazione, retention, CTR, statistiche o video andati male.
---

# Analisi del canale

## Dati

- **Con Claude in Chrome**: apri YouTube Studio già collegato dall'utente > Contenuti > video > Analytics > Coinvolgimento e leggi la curva di fidelizzazione. Solo lettura: non cambiare impostazioni e non inserire password.
- **Senza**: chiedi schermate o l'esportazione CSV (Analytics > Modalità avanzata > Esporta), più la trascrizione con i tempi.

Se mancano i dati, fermati e di' quali servono. Non stimarli.

## Lettura

1. **Impressioni e CTR**: CTR basso rispetto agli altri video del canale indica titolo o miniatura.
2. **Primi 30 secondi**: un calo forte indica un inizio lento o diverso dalla promessa.
3. **Cali netti**: annota il secondo, leggi la trascrizione 10 s prima e dopo, descrivi cosa succede.
4. **Picchi**: parti riviste, buone candidate per Shorts o nuovi video.
5. **Sorgenti di traffico**: ricerca, consigliati e Shorts si comportano diversamente; non mescolarli.

Confronta con la mediana del canale su video di durata simile, non con medie trovate online. Con poche visualizzazioni dichiara che il campione è debole.

## Uscita

- Il problema principale in una frase.
- Tabella `Tempo | Cosa mostra la curva | Cosa succede nel video | Ipotesi | Correzione`.
- 3 azioni per il prossimo video, in ordine di effetto atteso, e la metrica con cui verificarle.

Tieni distinto ciò che i dati mostrano da ciò che ipotizzi: la curva dice quando se ne vanno, non perché.
