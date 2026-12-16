# Traduzione inglese della pagina piste italiane

- `t1.py`…`t7.py`: dizionario italiano → inglese (pezzi di testo esatti presi dal codice).
- `runtime.js`: il traduttore che gira nella pagina (testi, titoli, avvisi, grafici; numeri e date in formato inglese).
- `build.py`: unisce il dizionario e lo inserisce in `index.html` tra `<!--i18n-->` e `<!--/i18n-->`.
- `extract2.py`: trova i testi nuovi non ancora tradotti (`missing.json`) dopo una modifica al sito.

Dopo aver cambiato testi del sito: `python3 extract2.py`, traduci i nuovi in un `t8.py` (aggiungilo in `build.py`), poi `python3 build.py`.
