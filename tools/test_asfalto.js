// Test automatico del modello di temperatura dell'asfalto (node tools/test_asfalto.js).
// Estrae da index.html il blocco fisico (da "function series15(" fino al pulsante Tara) e lo fa girare
// su giornate meteo sintetiche, poi controlla che i numeri siano fisicamente sensati.
// Riferimenti per i controlli:
//  - LTPP high-temperature model (FHWA-RD-97-103, 1998, eq. 8, RMSE 3.0 °C):
//      Tpav = 54.32 + 0.78·Tair − 0.0025·Lat² − 15.14·log10(H+25)   (H = profondità in mm, 0 = superficie)
//    vale per giornate calde e serene (Tair = massima dell'aria).
//  - di notte con cielo sereno la superficie si avvicina all'aria (pochi gradi sopra o sotto).
// Le soglie dei controlli sono larghe di proposito: servono a beccare errori grossolani, non a "tarare" il modello.
const fs=require('fs'),path=require('path');
const file=process.argv.slice(2).find(a=>!a.startsWith('--'))||path.join(__dirname,'..','index.html'); // si può passare un altro index.html per confronto
const src=fs.readFileSync(file,'utf8');
const a=src.indexOf('function series15('),b=src.indexOf("$('calibok').onclick");
if(a<0||b<0)throw new Error('blocco del modello non trovato in index.html');
const code=src.slice(a,b);
const mk=new Function('CUR','STUB',`const applyClouds=()=>{},applyNowcast=()=>{},applyObs=()=>{},applyAsphBias=STUB.bias||(()=>{});
  const store={get:(k,d)=>d,set:()=>{}};const TC_DEC=',';let SIM=null;const asphBias=()=>null;
  ${code}
  return {simulate,series15,fluxes,asphUnc:typeof asphUnc==='function'?asphUnc:null,asphFit:typeof asphFit==='function'?asphFit:null,applyCalib,setSim:x=>{SIM=x;},CONST:{EPS,SIGMA}};`);

// --- giornata sintetica ---
const pad=n=>String(n).padStart(2,'0');
const lbl=ms=>{const d=new Date(ms);return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;};
function solar(ms,lat){ // radiazione globale con cielo sereno, modello di Haurwitz (1945): G = 1098·cosZ·exp(−0.057/cosZ)
  const d=new Date(ms),doy=Math.floor((ms-Date.UTC(d.getUTCFullYear(),0,0))/864e5),h=d.getUTCHours()+d.getUTCMinutes()/60;
  const dec=23.44*Math.sin(2*Math.PI*(284+doy)/365)*Math.PI/180,H=(h-12.5)*15*Math.PI/180,f=lat*Math.PI/180; // 12:30 = mezzogiorno solare circa (ora legale CEST, long. 10°E)
  const cz=Math.sin(f)*Math.sin(dec)+Math.cos(f)*Math.cos(dec)*Math.cos(H);return cz<=0.01?0:1098*cz*Math.exp(-0.057/cz);}
function airT(ms,tmin,tmax){const d=new Date(ms),h=d.getUTCHours()+d.getUTCMinutes()/60; // minimo alle 6, massimo alle 15
  if(h>=6&&h<=15)return tmin+(tmax-tmin)*(1-Math.cos(Math.PI*(h-6)/9))/2;const x=h>15?h-15:h+9;return tmax-(tmax-tmin)*(1-Math.cos(Math.PI*x/15))/2;}
function scenario(o){const now=Date.parse(o.now+':00Z'),H={time:[],temperature_2m:[],relative_humidity_2m:[],precipitation_probability:[],precipitation:[],weather_code:[],cloud_cover:[],surface_pressure:[],wind_speed_10m:[],wind_gusts_10m:[],wind_direction_10m:[],shortwave_radiation:[],is_day:[]};
  for(let k=-10;k<=36;k++){const ts=now+k*36e5,ta=airT(ts,o.tmin,o.tmax),cc=o.cc(ts),rain=o.rain?o.rain(ts):0;
    H.time.push(lbl(ts));H.temperature_2m.push(+ta.toFixed(1));H.relative_humidity_2m.push(Math.round(Math.min(100,rain>0?95:o.rh0-(o.rh0-o.rh1)*(ta-o.tmin)/(o.tmax-o.tmin))));
    H.precipitation_probability.push(rain>0?90:5);H.precipitation.push(rain);H.weather_code.push(rain>0?63:cc>0.7?3:0);H.cloud_cover.push(Math.round(cc*100));H.surface_pressure.push(1005);
    H.wind_speed_10m.push(o.ws);H.wind_gusts_10m.push(o.ws*1.8);H.wind_direction_10m.push(200);H.shortwave_radiation.push(Math.round(solar(ts-18e5,o.lat)*(1-0.75*cc**3.4))); // Kasten & Czeplak (1980): G = Gclear·(1 − 0.75·N^3.4)
    H.is_day.push(solar(ts,o.lat)>0?1:0);}
  return{current:{time:o.now},hourly:H};}
const LAT=45.5;
const SC=[
 {id:'estate_serena',d:'luglio, sereno, aria 20→32 °C, vento 6 km/h',now:'2026-07-15T06:00',lat:LAT,tmin:20,tmax:32,rh0:80,rh1:35,ws:6,cc:()=>0.03},
 {id:'inverno_nuvoloso',d:'gennaio, coperto, aria 3→8 °C, vento 10 km/h',now:'2026-01-15T06:00',lat:LAT,tmin:3,tmax:8,rh0:95,rh1:80,ws:10,cc:()=>0.95},
 {id:'pioggia_poi_sole',d:'giugno, pioggia 3 mm/h dalle 7 alle 11, poi sereno, aria 17→26 °C',now:'2026-06-10T06:00',lat:LAT,tmin:17,tmax:26,rh0:90,rh1:50,ws:8,
   cc:ts=>{const h=new Date(ts).getUTCHours();return h>=6&&h<11?1:0.05;},rain:ts=>{const h=new Date(ts).getUTCHours();return h>=7&&h<=11&&ts<Date.parse('2026-06-11T00:00:00Z')&&ts>Date.parse('2026-06-10T00:00:00Z')?3:0;}},
 {id:'notte_serena',d:'aprile, sereno e secco, aria 4→18 °C, vento 3 km/h',now:'2026-04-20T06:00',lat:LAT,tmin:4,tmax:18,rh0:70,rh1:30,ws:3,cc:()=>0.0},
];
const M=mk(null,{});
const out={};let fail=0;const check=(ok,msg)=>{console.log((ok?'  ok   ':'  FAIL ')+msg);if(!ok)fail++;};
for(const s of SC){const j=scenario(s),R=M.simulate(j),S=R.S;
  // giorno "oggi" = dalle 0 alle 24 del giorno di now
  const d0=Date.parse(s.now.slice(0,10)+'T00:00:00Z'),day=S.filter(p=>p.ts>=d0&&p.ts<d0+864e5),next=S.filter(p=>p.ts>=d0+864e5&&p.ts<d0+864e5+8*36e5);
  const pk=day.reduce((m,p)=>p.asph>m.asph?p:m,day[0]),airMax=Math.max(...day.map(p=>p.ta));
  const dawn=next.reduce((m,p)=>p.asph-p.ta<m.asph-m.ta?p:m,next[0]);
  const at=h=>S.find(p=>p.ts===d0+h*36e5);
  const r={peak:+pk.asph.toFixed(1),peakAt:pk.label.slice(11),airMax,peakMinusAir:+(pk.asph-pk.ta).toFixed(1),
    night:+dawn.asph.toFixed(1),nightAir:+dawn.ta.toFixed(1),nightMinusAir:+(dawn.asph-dawn.ta).toFixed(1),h12:+at(12).asph.toFixed(1),h16:+at(16).asph.toFixed(1),h22:+at(22).asph.toFixed(1),air22:+at(22).ta.toFixed(1),dawn5:+at(29).asph.toFixed(1),air5:+at(29).ta.toFixed(1)};
  if(s.rain){const w10=at(10);r.rain10=+w10.asph.toFixed(1);r.air10=+w10.ta.toFixed(1);const dr=S.find(p=>p.ts>d0+11*36e5&&p.film<0.02);r.dryAt=dr?dr.label.slice(11):null;}
  out[s.id]=r;console.log(`\n${s.id} — ${s.d}`);console.log('  '+JSON.stringify(r));
  const ltpp=54.32+0.78*airMax-0.0025*s.lat**2-15.14*Math.log10(25);
  if(s.id==='estate_serena'){check(Math.abs(r.peak-ltpp)<=7,`picco ${r.peak} °C vicino al modello LTPP per la superficie (${ltpp.toFixed(1)} °C, ±7)`);
    check(r.peakMinusAir>=13&&r.peakMinusAir<=30,`picco − aria = ${r.peakMinusAir} °C (atteso 13…30)`);
    check(r.nightMinusAir>=-4&&r.nightMinusAir<=6,`all'alba asfalto − aria = ${r.nightMinusAir} °C (atteso −4…+6)`);
    const ph=+r.peakAt.slice(0,2);check(ph>=12&&ph<=15,`picco alle ${r.peakAt} (atteso tra le 12 e le 15)`);}
  if(s.id==='inverno_nuvoloso'){check(r.peakMinusAir>=-1&&r.peakMinusAir<=6,`coperto d'inverno: picco − aria = ${r.peakMinusAir} °C (atteso −1…+6)`);
    check(r.nightMinusAir>=-2&&r.nightMinusAir<=4,`coperto di notte: asfalto − aria = ${r.nightMinusAir} °C (atteso −2…+4)`);}
  if(s.id==='pioggia_poi_sole'){const wet=at(10),dry=at(15);check(wet.asph-wet.ta<=3,`sotto la pioggia (10:00) asfalto − aria = ${(wet.asph-wet.ta).toFixed(1)} °C (atteso ≤ 3)`);
    check(dry.asph-dry.ta>=8,`col sole dopo la pioggia (15:00) asfalto − aria = ${(dry.asph-dry.ta).toFixed(1)} °C (atteso ≥ 8)`);}
  if(s.id==='notte_serena'){check(r.nightMinusAir>=-5&&r.nightMinusAir<=4,`notte serena e secca: asfalto − aria all'alba = ${r.nightMinusAir} °C (atteso −5…+4)`);}
  if(!S.every(p=>isFinite(p.asph)))check(false,'valori non numerici');
}
// taratura con le misure e incertezza (se presenti in questa versione)
if(M.asphUnc&&M.asphFit){const U=M.asphUnc,F=M.asphFit,now=Date.parse('2026-07-15T12:00:00Z'),sun={sw:800};
  console.log('\ntaratura con le misure del termometro (correzione vera simulata: +3 °C, rumore ±1 °C)');
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-0.5;};
  const mk=(n,extra)=>{const L=[];for(let i=0;i<n;i++)L.push({ts:now-i*3*864e5,model:50,measured:53+2*rnd(),sw:800});return extra?L.concat(extra):L;};
  const u0=U(sun,null,0,null),f1=F(mk(1),'sun',now),f10=F(mk(10),'sun',now),fo=F(mk(10,[{ts:now,model:50,measured:70,sw:800}]),'sun',now);
  const u1=U(sun,{sun:f1,shade:f1},0,null),u10=U(sun,{sun:f10,shade:f10},0,null);
  console.log(`  senza misure: ± ${u0.toFixed(1)} · 1 misura: corr ${f1.b.toFixed(1)}, ± ${u1.toFixed(1)} · 10 misure: corr ${f10.b.toFixed(1)}, ± ${u10.toFixed(1)} · 10 + 1 lettura sbagliata (+20): corr ${fo.b.toFixed(1)}`);
  check(u0>u1&&u1>u10,'la banda ± si stringe con più misure');
  check(f1.b>0&&f1.b<3,'con una sola misura la correzione è prudente (tra 0 e il residuo)');
  check(Math.abs(f10.b-3)<0.8,'con 10 misure la correzione si avvicina a quella vera (+3)');
  check(Math.abs(fo.b-f10.b)<1,'una lettura sbagliata sposta poco la correzione (Huber)');
  const c0=U(sun,null,0,0),c180=U(sun,null,0,180),l12=U(sun,null,12,null);
  console.log(`  subito dopo la taratura ± ${c0.toFixed(1)}, dopo 3 h ± ${c180.toFixed(1)}; senza misure tra 12 h ± ${l12.toFixed(1)}`);
  check(c0<c180&&c180<u0,'dopo una taratura la banda è stretta e poi si riallarga');
  check(l12>u0,'più avanti nel tempo la banda è più larga');}
// taratura fatta 2 ore fa: la differenza va calcolata sul modello di 2 ore fa, non su quello di adesso
{const s0=SC[0],j=scenario({...s0,now:'2026-07-15T12:00'}),R=M.simulate(j);M.setSim(R);const S=R.S,k2=S.findIndex(p=>p.ts===R.nowTs-2*36e5);
  const realNow=Date.now,fake=Date.parse('2026-07-15T10:00:00Z');Date.now=()=>fake+2*36e5; // orologio: le 12 (ora "UTC-like" coerente con la serie)
  M.applyCalib({measured:S[k2].ts_asph+3,ts:fake});const off=R.calib.off,nowV=S[R.ni].asph-S[R.ni].ts_asph;Date.now=realNow;
  if(src.includes('SIM.calib={off,ts:c.ts,tm}')){console.log(`\nmisura di 2 ore fa (+3 °C sul modello di allora): correzione ${off.toFixed(1)} °C, adesso ancora +${nowV.toFixed(1)} °C`);
    check(Math.abs(off-3)<0.05&&Math.abs(nowV-3*Math.exp(-120/180))<0.05,'la taratura si riferisce all\'ora della misura e si spegne in ~3 ore');}}
if(process.argv.includes('--json'))console.log(JSON.stringify(out));
console.log(fail?`\n${fail} controlli falliti`:'\ntutti i controlli superati');process.exit(fail?1:0);
