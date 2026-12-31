// Prova della lettura dei programmi incollati (wkParse in index.html). Uso: node tools/gare/test_wkparse.js
const fs=require('fs'),path=require('path');const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../../index.html'),'utf8');const a=src.indexOf('// @wkparse-begin'),b=src.indexOf('// @wkparse-end');
const wkParse=new Function(src.slice(a,b)+';return wkParse;')();let fail=0;
const show=r=>r.map(x=>`${x.day} ${x.time} ${x.type} (${x.dur}')`).join('\n');
function T(name,txt,day,exp){const r=wkParse(txt,day);const got=show(r);const ok=got===exp.trim();if(!ok){fail++;console.log('FAIL',name,'\n--got--\n'+got+'\n--exp--\n'+exp.trim());}else console.log('ok',name,r.length);}
// 1) formato semplice del vecchio placeholder (compatibilità)
T('semplice',`09:00 Prove libere OK 10'\n09:40 Qualifica KZ2 8'\n14:10 Prefinale KZ2\n16:30 Finale KZ2`,'2026-06-13',`
2026-06-13 09:00 Prove libere · OK (10')
2026-06-13 09:40 Qualifica · KZ2 (8')
2026-06-13 14:10 Prefinale · KZ2 (15')
2026-06-13 16:30 Finale · KZ2 (20')`);
// 2) programma multi-giorno con intestazioni, intervalli e righe da saltare
T('multigiorno',`PROGRAMMA ORARIO (esempio)
SABATO 13 GIUGNO 2026
08:00 - 08:45 Verifiche tecniche
09:00 - 09:10 Prove libere 1 OK-N Junior
09:15 - 09:25 Prove Libere 1 KZ2
12:30 Pausa pranzo
14:00 - 14:08 Qualifiche cronometrate Mini U10
DOMENICA 14 GIUGNO 2026
08:30 Briefing piloti
09:00 – 09:10 Warm up KZ2
11:20 Prefinale KZ2 18 giri
15:30 Finale OK-N Junior 20'
17:30 Premiazione`,'2026-06-13',`
2026-06-13 09:00 Prove libere 1 · OK-N Junior (10')
2026-06-13 09:15 Prove libere 1 · KZ2 (10')
2026-06-13 14:00 Qualifica · Mini U10 (8')
2026-06-14 09:00 Warm up · KZ2 (10')
2026-06-14 11:20 Prefinale · KZ2 (15')
2026-06-14 15:30 Finale · OK-N Junior (20')`);
// 3) giorni abbreviati con data dd/mm, orari col punto, categorie multiple
T('abbreviati',`Ven 12/06\n9.00 PL1 OKN / OKJ 12 min\n10.30 PL2 KZ2 Master\nSab 13/06\n9.30 Crono KZ 2 Under\n15.00 Manche 1 Mini Gr.3\n16.10 Manche 2 Mini Gr.3`,'2026-06-12',`
2026-06-12 09:00 Prove libere 1 · OK-N / OK-Junior (12')
2026-06-12 10:30 Prove libere 2 · KZ2 Master (10')
2026-06-13 09:30 Qualifica · KZ2 Under (8')
2026-06-13 15:00 Manche 1 · Mini Gr.3 (12')
2026-06-13 16:10 Manche 2 · Mini Gr.3 (12')`);
// 4) solo nome del giorno (senza data): vicino al giorno scelto, anche prima
T('solo giorno',`Venerdì\n14:00 Prove libere X30 Senior\nSabato\n10:00 Qualifiche Rotax Max DD2\nDomenica\n9h30 Gara 1 Rotax Max DD2\n14h00 Gara 2 Rotax Max DD2`,'2026-06-13',`
2026-06-12 14:00 Prove libere · X30 Senior (10')
2026-06-13 10:00 Qualifica · Rotax Max DD2 (8')
2026-06-14 09:30 Gara 1 · Rotax Max DD2 (20')
2026-06-14 14:00 Gara 2 · Rotax Max DD2 (20')`);
// 5) tabella copiata da foglio/PDF: giorno e orari nella stessa riga, separatori tab/;
T('tabella',`Giorno\tInizio\tFine\tTurno\tCategoria\nSab 13.06\t09:00\t09:12\tProve libere\tOK\nSab 13.06\t09:15\t09:27\tProve libere\tMini\nDom 14.06\t13:05\t13:25\tFinale\tOK\nDom 14.06;13:35;13:55;Finale;Mini`,'2026-06-13',`
2026-06-13 09:00 Prove libere · OK (12')
2026-06-13 09:15 Prove libere · Mini (12')
2026-06-14 13:05 Finale · OK (20')
2026-06-14 13:35 Finale · Mini (20')`);
// 6) inglese e formato «dalle … alle …», ISO, dicembre→gennaio
T('inglese/iso',`Saturday 2027-01-02\nFree practice KZ2 from 09:00 to 09:15\nQualifying OK 10:00\nDomenica 3 gen\ndalle 11.00 alle 11.25 Finale A KZ2`,'2026-12-31',`
2027-01-02 09:00 Prove libere · KZ2 (15')
2027-01-02 10:00 Qualifica · OK (8')
2027-01-03 11:00 Finale A · KZ2 (25')`);
// 7) niente orari / duplicati
T('vuoto','Programma da definire\nSabato 13 giugno','2026-06-13','');
T('duplicati','09:00 PL KZ2\n09:00 PL KZ2','2026-06-13',`2026-06-13 09:00 Prove libere · KZ2 (10')`);
console.log('fail',fail);process.exit(fail?1:0);
