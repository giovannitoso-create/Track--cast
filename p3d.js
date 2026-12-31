// TrackCast · Pista 3D (si scarica solo quando apri la Pista 3D).
// Viene eseguito dentro lo script principale (eval in p3Need): usa le sue variabili (CUR, SIM, store, $, fmt…).

const p3Key=t=>'tc_p3_'+t.id;

async function p3Elev(pts){ // quote in metri per una lista di [lat,lon] (max 100 per richiesta)
  const out=[];for(let i=0;i<pts.length;i+=100){const c=pts.slice(i,i+100);
    const j=await fetchJSON(`https://api.open-meteo.com/v1/elevation?latitude=${c.map(p=>p[0].toFixed(5)).join(',')}&longitude=${c.map(p=>p[1].toFixed(5)).join(',')}`,{},15000);
    if(!j||!j.elevation)throw new Error('quote non disponibili');out.push(...j.elevation);}
  return out;}

// allinea il tracciato alla foto satellitare: per ogni punto guarda la foto di traverso alla pista, trova l'asfalto vero,
// sposta la linea al centro della carreggiata, misura la larghezza e cerca i cordoli rossi veri. Risultato salvato per ogni pista.
async function p3Align(t,P,closed,lat0,lon0,kx,ky){const ck=store.get('tc_p3al_'+t.id,null);const n=P.length;
  const apply=a=>{if(!a||!a.off||a.off.length!==n)return null;const NN=P.map((_,i)=>nrmAt(i));for(let i=0;i<n;i++){const q=NN[i];P[i].x+=q[0]*a.off[i];P[i].y+=q[1]*a.off[i];P[i].w=a.w[i];}
    return{kL:a.kL,kR:a.kR,cov:a.cov};};
  const nrmAt=i=>{const a=P[closed?(i-1+n)%n:Math.max(0,i-1)],b=P[closed?(i+1)%n:Math.min(n-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;return[-dy/d,dx/d];};
  if(ck&&ck.v===3&&ck.off&&ck.off.length===n)return apply(ck);
  // foto: tessere Esri a zoom 19 (circa 0,2 m per pixel), 18 se la pista è grande
  let mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9;P.forEach(p=>{mnx=Math.min(mnx,p.x);mxx=Math.max(mxx,p.x);mny=Math.min(mny,p.y);mxy=Math.max(mxy,p.y);});
  const rad=Math.PI/180,TS=256,gxy=(lat,lon,z)=>{const N=(1<<z)*TS;return[(lon+180)/360*N,(1-Math.log(Math.tan(lat*rad)+1/Math.cos(lat*rad))/Math.PI)/2*N];};
  const ll=(x,y)=>[lat0+y/ky,lon0+x/kx];let z=19,X0,Y0,X1,Y1;
  for(;z>=17;z--){const a=gxy(...ll(mnx-25,mxy+25),z),b=gxy(...ll(mxx+25,mny-25),z);X0=Math.floor(a[0]/TS);Y0=Math.floor(a[1]/TS);X1=Math.floor(b[0]/TS);Y1=Math.floor(b[1]/TS);if((X1-X0+1)*(Y1-Y0+1)<=120)break;}
  const W=(X1-X0+1)*TS,H=(Y1-Y0+1)*TS,cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d',{willReadFrequently:true});
  const jobs=[];for(let ty=Y0;ty<=Y1;ty++)for(let tx=X0;tx<=X1;tx++)jobs.push(new Promise(res=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>{g.drawImage(im,(tx-X0)*TS,(ty-Y0)*TS);res(1);};im.onerror=()=>res(0);
    im.src=`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;setTimeout(()=>res(0),15000);}));
  const okT=(await Promise.all(jobs)).filter(Boolean).length;if(okT<jobs.length*0.7)return null;
  let D;try{D=g.getImageData(0,0,W,H).data;}catch(e){return null;}
  const pix=(x,y)=>{const q=gxy(...ll(x,y),z),px=Math.round(q[0]-X0*TS),py=Math.round(q[1]-Y0*TS);if(px<0||py<0||px>=W||py>=H)return null;const o=(py*W+px)*4;return[D[o],D[o+1],D[o+2]];};
  const cls=c=>{if(!c)return 0;const[r,gg,b]=c,mx=Math.max(r,gg,b),mn=Math.min(r,gg,b),sat=mx-mn,lum=(r+gg+b)/3;
    if(r>125&&r-gg>45&&r-b>35)return 3;        // cordolo rosso
    if(lum>185&&sat<40)return 2;               // bianco (linee, cordolo bianco)
    if(sat<32&&lum>30&&lum<170&&!(gg>r+8&&gg>b+5))return 1; // asfalto
    return 0;};
  const off=new Array(n).fill(null),wid=new Array(n).fill(null),kL=new Array(n).fill(0),kR=new Array(n).fill(0),ST=0.25,MAXT=15;
  for(let i=0;i<n;i++){const[nx,ny]=nrmAt(i),c=[];for(let k=-MAXT/ST;k<=MAXT/ST;k++){const tt=k*ST;c.push(cls(pix(P[i].x+nx*tt,P[i].y+ny*tt)));}
    const mid=MAXT/ST;let s0=-1;for(let d=0;d<=4/ST;d++){if(c[mid+d]){s0=mid+d;break;}if(c[mid-d]){s0=mid-d;break;}}if(s0<0)continue;
    let a=s0,b=s0,gap=0;for(let k=s0+1;k<c.length;k++){if(c[k]){b=k;gap=0;}else if(++gap>3)break;}gap=0;for(let k=s0-1;k>=0;k--){if(c[k]){a=k;gap=0;}else if(++gap>3)break;}
    const tR=(a-mid)*ST,tL=(b-mid)*ST,w=tL-tR;if(w<5||w>12.5||Math.abs((tL+tR)/2)>4.5)continue;off[i]=(tL+tR)/2;wid[i]=w; // più largo = paddock o parcheggio attaccati: non si usa
    let rl=0,rr=0;for(let k=b-Math.round(1.8/ST);k<=b;k++)if(c[k]===3)rl++;for(let k=a;k<=a+Math.round(1.8/ST);k++)if(c[k]===3)rr++;kL[i]=rl>=2?1:0;kR[i]=rr>=2?1:0;}
  const cov=off.filter(v=>v!=null).length/n;if(cov<0.5){store.set('tc_p3al_'+t.id,{v:3,off:new Array(n).fill(0),w:new Array(n).fill(9),kL:'',kR:'',cov,n});return{cov,kL:'',kR:''};}
  // riempi i buchi, togli i salti (mediana) e ammorbidisci
  const fill=arr=>{const o=arr.slice();for(let i=0;i<n;i++)if(o[i]==null){let a=i,b=i;while(a>=0&&arr[a]==null)a--;while(b<n&&arr[b]==null)b++;const va=a>=0?arr[a]:arr[b],vb=b<n?arr[b]:arr[a];o[i]=a>=0&&b<n?va+(vb-va)*(i-a)/(b-a):(va??vb);}return o;};
  const idx=k=>closed?(k+n)%n:Math.max(0,Math.min(n-1,k));
  const med=(arr,r)=>arr.map((_,i)=>{const w=[];for(let k=-r;k<=r;k++)w.push(arr[idx(i+k)]);w.sort((x,y)=>x-y);return w[r];});
  const avg=(arr,r)=>arr.map((_,i)=>{let s2=0;for(let k=-r;k<=r;k++)s2+=arr[idx(i+k)];return s2/(2*r+1);});
  let O=avg(med(fill(off),7),4).map(v=>Math.max(-4,Math.min(4,v))),Wd=avg(med(fill(wid),7),5).map(v=>Math.max(6,Math.min(11,v)));
  const clean=k=>{const o=k.slice();for(let i=0;i<n;i++)if(!k[i]&&k[idx(i-1)]&&(k[idx(i+1)]||k[idx(i+2)]))o[i]=1;const r2=o.slice();for(let i=0;i<n;i++)if(o[i]){let a=i,b=i;while(o[idx(a-1)]&&i-a<6)a--;while(o[idx(b+1)]&&b-i<6)b++;if(b-a<2)r2[i]=0;}return r2.join('');};
  const res={v:3,n,cov:+cov.toFixed(2),off:O.map(v=>+v.toFixed(2)),w:Wd.map(v=>+v.toFixed(2)),kL:clean(kL),kR:clean(kR)};store.set('tc_p3al_'+t.id,res);return apply(res);}

async function p3Build(t){
  const raw=p3Chain(t.mainLine?[t.mainLine].concat((t.shape||[]).filter(l=>l!==t.mainLine)):(t.shape||[]),!!t.mainLine);if(raw.length<3)return null;
  const lat0=raw.reduce((a,p)=>a+p[0],0)/raw.length,lon0=raw.reduce((a,p)=>a+p[1],0)/raw.length,kx=111320*Math.cos(lat0*Math.PI/180),ky=110540;
  const XY=raw.map(p=>[(p[1]-lon0)*kx,(p[0]-lat0)*ky]);
  const closed=Math.hypot(XY[0][0]-XY[XY.length-1][0],XY[0][1]-XY[XY.length-1][1])<45;if(closed)XY.push(XY[0].slice());
  // ricampiona ogni 3 m
  const P=[];let acc=0;P.push({x:XY[0][0],y:XY[0][1],s:0});
  for(let i=1;i<XY.length;i++){const a=XY[i-1],b=XY[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!d)continue;let u=(3-acc)/d;
    while(u<=1){P.push({x:a[0]+(b[0]-a[0])*u,y:a[1]+(b[1]-a[1])*u,s:P[P.length-1].s+3});u+=3/d;}acc=(acc+d)%3;}
  if(P.length<6)return null;
  if(closed&&Math.hypot(P[0].x-P[P.length-1].x,P[0].y-P[P.length-1].y)<1.5)P.pop();
  // corsie box (cercate sul disegno OpenStreetMap, prima di allineare il giro alla foto): pezzi che si staccano dal giro e ci rientrano (o almeno uno dei due capi lo tocca)
  const pits=[];try{const near=(x,y)=>{let b=1e9,bi=0;for(let i=0;i<P.length;i++){const d=(P[i].x-x)**2+(P[i].y-y)**2;if(d<b){b=d;bi=i;}}return{d:Math.sqrt(b),i:bi};};
    (t.pitCand||[]).forEach(c=>{const xy=c.ll.map(p=>({x:(p[1]-lon0)*kx,y:(p[0]-lat0)*ky}));if(xy.length<2)return;
      let on=0;xy.forEach(p=>{if(near(p.x,p.y).d<4)on++;});if(on/xy.length>0.6)return; // è un pezzo del giro, non una corsia box
      const a=near(xy[0].x,xy[0].y),b=near(xy[xy.length-1].x,xy[xy.length-1].y),lim=c.tag?60:20;if(Math.min(a.d,b.d)>lim)return;
      // niente "pista doppia": un tratto non segnato come box deve toccare il giro ai due capi, essere corto e quasi dritto
      // (i bordi della pista o un'altra configurazione disegnati accanto al giro seguono le curve e vengono scartati)
      let L=0,turn=0;for(let i=1;i<xy.length;i++)L+=Math.hypot(xy[i].x-xy[i-1].x,xy[i].y-xy[i-1].y);
      for(let i=2;i<xy.length;i++){const h1=Math.atan2(xy[i-1].y-xy[i-2].y,xy[i-1].x-xy[i-2].x),h2=Math.atan2(xy[i].y-xy[i-1].y,xy[i].x-xy[i-1].x);let d=Math.abs(h2-h1)*180/Math.PI;if(d>180)d=360-d;turn+=d;}
      let par=0;xy.forEach(p=>{const q=near(p.x,p.y).d;if(q>=4&&q<14)par++;});
      if(!c.tag&&(a.d>20||b.d>20||L>350||turn>150||par/xy.length>0.85&&turn>60))return;
      if(pits.some(o=>o.pts.some(q=>Math.hypot(q.x-xy[Math.floor(xy.length/2)].x,q.y-xy[Math.floor(xy.length/2)].y)<6)))return; // stessa corsia già presa
      const R=[];if(a.d<25)R.push({x:P[a.i].x,y:P[a.i].y});xy.forEach(p=>R.push(p));if(b.d<25)R.push({x:P[b.i].x,y:P[b.i].y});
      const S=[R[0]];for(let i=1;i<R.length;i++){const u=R[i-1],v=R[i],d=Math.hypot(v.x-u.x,v.y-u.y);for(let q=3;q<d;q+=3)S.push({x:u.x+(v.x-u.x)*q/d,y:u.y+(v.y-u.y)*q/d});S.push(v);}
      pits.push({pts:S,a:a.d<25?a.i:-1,b:b.d<25?b.i:-1,tag:c.tag});});}catch(e){}
  let AL=null;try{AL=await p3Align(t,P,closed,lat0,lon0,kx,ky);}catch(e){AL=null;}
  // dopo l'allineamento i capi della corsia box si riattaccano al giro spostato
  pits.forEach(pt=>{if(pt.a>=0){pt.pts[0]={x:P[pt.a].x,y:P[pt.a].y};}if(pt.b>=0){pt.pts[pt.pts.length-1]={x:P[pt.b].x,y:P[pt.b].y};}});
  for(let i=1;i<P.length;i++)P[i].s=P[i-1].s+Math.hypot(P[i].x-P[i-1].x,P[i].y-P[i-1].y);
  let mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9;P.forEach(p=>{mnx=Math.min(mnx,p.x);mxx=Math.max(mxx,p.x);mny=Math.min(mny,p.y);mxy=Math.max(mxy,p.y);});
  const pad=Math.max(60,0.22*Math.max(mxx-mnx,mxy-mny)),B={x0:mnx-pad,x1:mxx+pad,y0:mny-pad,y1:mxy+pad};
  const G=9,grid=[];for(let j=0;j<G;j++)for(let i=0;i<G;i++)grid.push({x:B.x0+(B.x1-B.x0)*i/(G-1),y:B.y0+(B.y1-B.y0)*j/(G-1)});
  const step=Math.max(1,Math.ceil(P.length/90)),samp=P.filter((_,i)=>i%step===0);
  const toLL=p=>[lat0+p.y/ky,lon0+p.x/kx];
  let flat=false,el;const ck=store.get(p3Key(t),null);
  if(ck&&ck.n===samp.length&&ck.g&&ck.g.length===G*G)el={s:ck.s,g:ck.g};
  else{try{const all=await p3Elev(samp.map(toLL).concat(grid.map(toLL)));el={s:all.slice(0,samp.length),g:all.slice(samp.length)};store.set(p3Key(t),{n:samp.length,s:el.s,g:el.g,at:Date.now()});}
    catch(e){flat=true;el={s:samp.map(()=>0),g:grid.map(()=>0)};}}
  // quota lungo la pista: interpolata tra i campioni e smussata (il modello del terreno ha celle di 90 m)
  P.forEach((p,i)=>{const k=i/step,a=Math.floor(k),b=Math.min(el.s.length-1,a+1),u=k-a;p.zr=(el.s[Math.min(a,el.s.length-1)]*(1-u)+el.s[b]*u);});
  for(let it=0;it<3;it++){const z=P.map(p=>p.zr);P.forEach((p,i)=>{let s=0,c=0;for(let k=-6;k<=6;k++){const q=z[closed?(i+k+P.length)%P.length:Math.max(0,Math.min(P.length-1,i+k))];s+=q;c++;}p.zr=s/c;});}
  grid.forEach((g,i)=>g.zr=el.g[i]);
  const zmin=Math.min(...P.map(p=>p.zr),...grid.map(g=>g.zr));P.forEach(p=>p.zr-=zmin);grid.forEach(g=>g.zr-=zmin);
  // direzione di ogni tratto (gradi da nord, verso di percorrenza del disegno) e pendenza
  for(let i=0;i<P.length;i++){const a=P[Math.max(0,i-2)],b=P[Math.min(P.length-1,i+2)];P[i].hd=(Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI+360)%360;
    const d=Math.hypot(b.x-a.x,b.y-a.y)||1;P[i].gr=(b.zr-a.zr)/d*100;}
  let area=0;for(let i=1;i<P.length;i++)area+=P[i-1].x*P[i].y-P[i].x*P[i-1].y; // >0 = antiorario
  const lenM=P[P.length-1].s,zs=P.map(p=>p.zr);
  return{id:t.id,al:AL,pits,P,grid,G,B,closed,flat,ccw:area>0,lenM,drop:Math.max(...zs)-Math.min(...zs),cx:(mnx+mxx)/2,cy:(mny+mxy)/2,size:Math.max(mxx-mnx,mxy-mny)+2*pad,lat0,lon0};}

// stato meteo all'ora scelta. Durante il timelapse P3.tf è un indice con la virgola (es. 7,35 = 7 passi da 15 min e un terzo):
// i valori si interpolano tra i due passi vicini e il sole si calcola al minuto esatto, così luce, sole e pista bagnata cambiano piano, senza salti
function p3State(){const S=SIM&&SIM.S;if(!S)return null;const tf=P3.tf!=null?P3.tf:P3.ti,a=Math.max(0,Math.min(S.length-1,SIM.ni+Math.floor(tf))),b=Math.min(S.length-1,a+1),u=b>a?Math.max(0,Math.min(1,tf-Math.floor(tf))):0;
  let p=S[a];if(u>0.001){const q=S[b],o=Object.assign({},u<0.5?p:q);for(const k of['ts','ta','asph','film','pr','ws','wg','sw','cc','rh'])if(typeof p[k]==='number'&&typeof q[k]==='number')o[k]=p[k]+(q[k]-p[k])*u;p=o;}
  const real=Date.now()+(p.ts-SIM.nowTs);const sun=sunAzEl(P3.M.lat0,P3.M.lon0,real);const wd=p3Wind(p.ts);
  return{p,sun,wd,ws:p.ws,label:p.label};}

function p3Seg(i,st,rev){const P=P3.M.P,p=P[i],hd=rev?(p.hd+180)%360:p.hd,gr=rev?-p.gr:p.gr,r=Math.PI/180;
  const o={hd,gr};
  if(st.wd!=null){const to=(st.wd+180)%360;o.along=st.ws*Math.cos((to-hd)*r);o.cross=st.ws*Math.sin((to-hd)*r);}
  const sun=st.sun;o.glare=sun.el>0&&sun.el<25&&Math.abs(((sun.az-hd+540)%360)-180)<30;
  // asfalto: il modello dà la temperatura del piano; le rampe esposte al sole si scaldano un po' di più
  const sl=Math.atan(gr/100),inc=sun.el>0?Math.sin(sun.el*r)*Math.cos(sl)+Math.cos(sun.el*r)*Math.sin(sl)*Math.cos((sun.az-hd)*r):0;
  const flatInc=sun.el>0?Math.sin(sun.el*r):0;o.asph=st.p.asph+(st.p.sw>50&&sun.el>0?(inc-flatInc)*(st.p.sw/800)*9:0);
  if(P3.mode==='wet'){const W=p3WetArr(st);if(W)o.wetF=W.film[i];}
  return o;}

function p3Col(o){const m=P3.mode,mix=(a,b,u)=>a.map((v,i)=>Math.round(v+(b[i]-v)*Math.max(0,Math.min(1,u))));
  if(m==='asph'){const v=o.asph,st=[[0,[70,110,255]],[15,[60,200,230]],[28,[80,210,120]],[40,[255,210,60]],[52,[255,120,40]],[62,[220,40,40]]];
    for(let i=1;i<st.length;i++)if(v<=st[i][0]||i===st.length-1){const a=st[i-1],b=st[i];return mix(a[1],b[1],(v-a[0])/(b[0]-a[0]));}}
  if(m==='wind'){if(o.along==null)return[150,160,175];const u=o.along/12;return u<0?mix([200,205,215],[255,70,60],-u):mix([200,205,215],[60,220,120],u);}
  if(m==='glare')return o.glare?[255,214,10]:[90,100,118];
  if(m==='wet')return p3WetCol(o.wetF??0);
  if(m==='slope'){const u=o.gr/5;return u<0?mix([200,205,215],[70,140,255],-u):mix([200,205,215],[255,90,60],u);}
  return[200,200,200];}

// ---- Pista bagnata punto per punto (Pista 3D, colorazione "💧 Bagnato") ----
// Per ogni punto del tracciato stima quanta acqua resta sull'asfalto rispetto alla media della pista (il velo medio è quello del modello meteo):
//  · avvallamenti e tratti in piano raccolgono l'acqua; dossi e tratti in pendenza la fanno scorrere via;
//  · sotto le chiome degli alberi arriva meno pioggia (soprattutto se è leggera), ma lì e nell'ombra la pista asciuga più piano;
//  · dopo la pioggia asciugano prima i tratti al sole e al vento.
// Le quote vengono dal modello del terreno (circa 90 m): si vedono gli avvallamenti grandi, non le piccole pozze.
const WETSC=[['now',"All'ora scelta"],['light','Pioggia leggera'],['heavy','Pioggia forte']];

function p3WetStatic(M){if(M.wetS)return M.wetS;const P=M.P,n=P.length,dip=new Float32Array(n),fl=new Float32Array(n),W=12;
  for(let i=0;i<n;i++){let s=0,c=0;for(let k=-8;k<=8;k++){let j=i+k;if(M.closed)j=(j+n)%n;else if(j<0||j>=n)continue;if(Math.abs(P[j].s-P[i].s)>W&&!(M.closed&&Math.abs(Math.abs(P[j].s-P[i].s)-M.lenM)<=W))continue;s+=P[j].zr;c++;}
    dip[i]=M.flat?0:Math.max(0,(c?s/c:P[i].zr)-P[i].zr);fl[i]=1-Math.min(1,Math.abs(P[i].gr||0)/2.5);}
  return(M.wetS={dip,fl});}

function p3WetArr(st){const M=P3.M;if(!M)return null;const sc=P3.wetSc||'now',T=M.trees||[],sun=st.sun,p=st.p;
  const key=[M.id,sc,st.label,Math.round(sun.az/5),Math.round(sun.el),Math.round(st.wd??-1),T.length].join('|');if(P3.wetK===key)return P3.wet;
  const S=p3WetStatic(M),P=M.P,n=P.length,r=Math.PI/180;
  let F=p.film||0,rain=(p.pr||0)>0.05;if(sc==='light'){F=0.08;rain=true;}else if(sc==='heavy'){F=1.2;rain=true;}const heavy=rain&&F>0.4;
  const sunOn=sun.el>3&&(p.sw||0)>80,L=sunOn?Math.min(40,1/Math.tan(sun.el*r)):0,ax=Math.sin(sun.az*r),ay=Math.cos(sun.az*r);
  const wd=st.wd,ux=wd!=null?Math.sin(wd*r):0,uy=wd!=null?Math.cos(wd*r):0;
  const raw=new Float32Array(n),info=[];
  for(let i=0;i<n;i++){const q=P[i];let can=0,shade=false,shel=false;
    for(const t of T){const dx=t.x-q.x,dy=t.y-q.y,d=Math.hypot(dx,dy);if(d>48)continue;
      if(d<t.r+1.5)can=Math.max(can,1-Math.max(0,d-t.r*0.6)/(t.r*0.4+1.5));
      if(sunOn){const al=dx*ax+dy*ay,pe=Math.abs(dx*ay-dy*ax);if(al>0&&al<t.h*L&&pe<t.r)shade=true;}
      if(wd!=null){const al=dx*ux+dy*uy,pe=Math.abs(dx*uy-dy*ux);if(al>2&&al<25&&pe<t.r+3)shel=true;}}
    const acc=1+2.5*Math.min(1.5,S.dip[i]/0.3)+0.4*S.fl[i],drain=1/(1+Math.abs(q.gr||0)/1.5);let v;
    if(rain)v=Math.pow(acc,heavy?1.3:0.8)*Math.pow(drain,heavy?0.6:0.4)*(1-can*(heavy?0.15:0.4));
    else v=acc*drain*(shade||can>0.3?1.6:sunOn?0.75:1)*(shel?1.25:0.9)*(1+can*0.4);
    raw[i]=v;info.push({dip:S.dip[i],can,shade,shel});}
  let m=0;for(let i=0;i<n;i++)m+=raw[i];m=m/n||1;
  const film=Array.from(raw,v=>F*v/m);
  P3.wetK=key;P3.wet={film,info,F,rain,heavy,sc};return P3.wet;}

function p3WetCol(f){const st=[[0,[200,205,215]],[0.01,[170,200,235]],[0.05,[90,160,255]],[0.2,[40,90,230]],[0.6,[30,40,170]],[1.4,[120,40,200]]];
  if(f<=0.003)return st[0][1];for(let i=1;i<st.length;i++)if(f<=st[i][0]||i===st.length-1){const a=st[i-1],b=st[i],u=Math.max(0,Math.min(1,(f-a[0])/(b[0]-a[0])));return a[1].map((v,k)=>Math.round(v+(b[1][k]-v)*u));}}

const wetWord=f=>f<0.01?'asciutta':f<0.05?'umida':f<0.2?'bagnata':f<0.6?'molto bagnata':'acqua ferma';

// legenda con la scelta dello scenario e i punti più e meno bagnati
function p3WetLegend(rev){const W=P3.wet,M=P3.M;if(!W||!M)return'';const n=W.film.length,S0=g3Start?g3Start(M):{i:0},P=M.P,d0=rev?M.lenM-P[S0.i].s:P[S0.i].s;
  const dist=i=>{const dr=rev?M.lenM-P[i].s:P[i].s;return M.closed?((dr-d0)%M.lenM+M.lenM)%M.lenM:dr;};
  const name=i=>{let c=null;try{c=typeof g3CurveAt==='function'&&G3&&G3.curves?g3CurveAt(i):null;}catch(e){}return c?`curva ${c.n}`:`${fmt(dist(i),0)} m`;};
  const why=(i,wet)=>{const o=W.info[i];if(wet)return o.dip>0.08?'avvallamento':o.can>0.3||o.shade?'ombra':Math.abs(P[i].gr||0)<0.6?'in piano':'';
    return Math.abs(P[i].gr||0)>1.5?'pendenza':o.can>0.3&&W.rain?'sotto gli alberi':o.dip<0.01&&Math.abs(P[i].gr||0)<0.6?'dosso':'sole e vento';};
  const pick=desc=>{const idx=[...Array(n).keys()].sort((a,b)=>desc?W.film[b]-W.film[a]:W.film[a]-W.film[b]),out=[];for(const i of idx){if(out.every(j=>Math.abs(P[i].s-P[j].s)>60&&(!M.closed||M.lenM-Math.abs(P[i].s-P[j].s)>60)))out.push(i);if(out.length>=3)break;}return out;};
  const list=(ids,wet)=>{const r=ids.map(i=>why(i,wet)),same=r.every(x=>x===r[0]);return ids.map((i,k)=>name(i)+(same?'':r[k]?` (${r[k]})`:'')).join(', ')+(same&&r[0]?` · ${r[0]}`:'');};
  const chips=WETSC.map(([k,t])=>`<button type="button" data-wsc="${k}" class="${(P3.wetSc||'now')===k?'on':''}">${t}</button>`).join('');
  const dry=!W.rain&&W.F<0.005,mx=Math.max(...W.film),mn=Math.min(...W.film),flat=mx-mn<Math.max(0.004,W.F*0.15);
  const tip=(W.heavy?"Con pioggia forte l'acqua si ferma negli avvallamenti e nei tratti in piano.":W.rain?"Con pioggia leggera la pista si bagna quasi tutta; sotto gli alberi arriva meno acqua.":"Mentre asciuga, i tratti al sole e al vento si asciugano prima; ombra e avvallamenti restano bagnati più a lungo.")+" Quote del terreno a circa 90 m: piccole pozze e pendenza trasversale non si vedono.";
  return `<div class="wetsc">${chips}<span class="wetinfo" title="${tip}">ⓘ</span></div><span style="background:linear-gradient(90deg,#c8cdd7,#aac8eb,#5aa0ff,#285ae6,#1e28aa,#7828c8)"></span><i>asciutta</i><i>acqua ferma</i>`+
    (dry?`<div class="wetnote">Ora la pista è asciutta: scegli Pioggia leggera o Pioggia forte.</div>`:flat?`<div class="wetnote">Acqua quasi uniforme su tutta la pista.</div>`:
    `<div class="wetnote">💧 <b>Più bagnato:</b> ${list(pick(true),true)}<br>🟢 <b>Meno:</b> ${list(pick(false),false)}</div>`);}

function p3Proj(W,H){const M=P3.M,cy=Math.cos(P3.yaw),sy=Math.sin(P3.yaw),cp=Math.cos(P3.pitch),sp=Math.sin(P3.pitch);
  const dist=M.size*1.25/P3.zoom,f=0.95*Math.min(W,H)*dist/M.size,ex=M.flat?0:P3.ex;
  return(x,y,z)=>{x-=M.cx;y-=M.cy;z*=ex;const x1=x*cy-y*sy,y1=x*sy+y*cy;const Y=z*cp+y1*sp,D=y1*cp-z*sp;const s=f/(D+dist);return[W/2+x1*s,H*0.56-Y*s,D];};}

// foto aerea vera (Esri World Imagery, come la mappa satellite) incollata sul rilievo del terreno
function p3Photo(M){if(M.tex||M.texBusy)return;M.texBusy=1;
  const span=Math.max(M.B.x1-M.B.x0,M.B.y1-M.B.y0),z=span<450?18:span<1100?17:16,n=1<<z,TS=256,rad=Math.PI/180;
  const kx=111320*Math.cos(M.lat0*rad),ky=110540,ll=(x,y)=>[M.lat0+y/ky,M.lon0+x/kx];
  const gx=lon=>(lon+180)/360*n*TS,gy=lat=>(1-Math.log(Math.tan(lat*rad)+1/Math.cos(lat*rad))/Math.PI)/2*n*TS;
  const nw=ll(M.B.x0,M.B.y1),se=ll(M.B.x1,M.B.y0),X0=Math.floor(gx(nw[1])/TS),Y0=Math.floor(gy(nw[0])/TS),X1=Math.floor(gx(se[1])/TS),Y1=Math.floor(gy(se[0])/TS);
  if((X1-X0+1)*(Y1-Y0+1)>64){M.texBusy=0;return;}
  const cv=document.createElement('canvas');cv.width=(X1-X0+1)*TS;cv.height=(Y1-Y0+1)*TS;const g=cv.getContext('2d');g.fillStyle='#2f3a2a';g.fillRect(0,0,cv.width,cv.height);
  let left=(X1-X0+1)*(Y1-Y0+1),ok=0;const done=()=>{if(--left>0)return;M.texBusy=0;if(ok){M.tex={cv,uv:(x,y)=>{const q=ll(x,y);return[gx(q[1])-X0*TS,gy(q[0])-Y0*TS];}};P3.dirty=1;}};
  for(let ty=Y0;ty<=Y1;ty++)for(let tx=X0;tx<=X1;tx++){const im=new Image();im.crossOrigin='anonymous';
    im.onload=()=>{g.drawImage(im,(tx-X0)*TS,(ty-Y0)*TS);ok++;done();};im.onerror=()=>{const i2=new Image();i2.onload=()=>{g.drawImage(i2,(tx-X0)*TS,(ty-Y0)*TS);ok++;done();};i2.onerror=done;i2.src=im.src.replace('server.','services.');};
    im.src=`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;}}

function p3Mesh(M,N){ // griglia fine del terreno interpolata dalla griglia delle quote
  const G=M.G,zq=(x,y)=>{const fx=(x-M.B.x0)/(M.B.x1-M.B.x0)*(G-1),fy=(y-M.B.y0)/(M.B.y1-M.B.y0)*(G-1),i=Math.max(0,Math.min(G-2,Math.floor(fx))),j=Math.max(0,Math.min(G-2,Math.floor(fy))),u=fx-i,v=fy-j,Z=(a,b)=>M.grid[b*G+a].zr;
    return Z(i,j)*(1-u)*(1-v)+Z(i+1,j)*u*(1-v)+Z(i,j+1)*(1-u)*v+Z(i+1,j+1)*u*v;};
  const pts=[];for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){const x=M.B.x0+(M.B.x1-M.B.x0)*i/N,y=M.B.y0+(M.B.y1-M.B.y0)*j/N;pts.push({x,y,zr:zq(x,y)});}
  // la pista appoggiata sul terreno: il nastro prende la quota del terreno sotto di lui
  M.P.forEach(p=>p.zt=zq(p.x,p.y));return{N,pts};}

function p3Tri(g,img,s0,s1,s2,t0,t1,t2){ // triangolo di foto: trasformazione affine dalla foto allo schermo
  const[x0,y0]=s0,[x1,y1]=s1,[x2,y2]=s2,[u0,v0]=t0,[u1,v1]=t1,[u2,v2]=t2;const d=(u1-u0)*(v2-v0)-(u2-u0)*(v1-v0);if(!d)return;
  const a=((x1-x0)*(v2-v0)-(x2-x0)*(v1-v0))/d,b=((y1-y0)*(v2-v0)-(y2-y0)*(v1-v0))/d,c=((x2-x0)*(u1-u0)-(x1-x0)*(u2-u0))/d,e=((y2-y0)*(u1-u0)-(y1-y0)*(u2-u0))/d;
  const cx=(x0+x1+x2)/3,cy=(y0+y1+y2)/3,gr=p=>{const dx=p[0]-cx,dy=p[1]-cy,l=Math.hypot(dx,dy)||1;return[p[0]+dx/l*1.1,p[1]+dy/l*1.1];};
  const A=gr(s0),B=gr(s1),C=gr(s2);g.save();g.beginPath();g.moveTo(A[0],A[1]);g.lineTo(B[0],B[1]);g.lineTo(C[0],C[1]);g.closePath();g.clip();
  g.transform(a,b,c,e,x0-a*u0-c*v0,y0-b*u0-e*v0);g.drawImage(img,0,0);g.restore();}

function p3Draw(){const cv=$('p3c');if(!cv||!P3.M)return;const dpr=Math.min(2,window.devicePixelRatio||1),W=cv.clientWidth,H=cv.clientHeight;
  if(cv.width!==Math.round(W*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);P3.dirty=1;}const g=cv.getContext('2d');
  const M=P3.M,st=p3State();if(!st)return;const pr=p3Proj(W,H),r=Math.PI/180,sun=st.sun,day=sun.el>0;p3Photo(M);
  const rev=(p3Dir(CUR)==='cw')===M.ccw,P=M.P;
  const key=[W,H,P3.yaw.toFixed(4),P3.pitch.toFixed(4),P3.zoom.toFixed(3),P3.ex,P3.mode,P3.wetSc,P3.ti,rev,!!M.tex,SIM&&SIM.nowTs].join('|');
  if(!P3.base||P3.base.width!==cv.width||P3.base.height!==cv.height){P3.base=document.createElement('canvas');P3.base.width=cv.width;P3.base.height=cv.height;P3.key='';}
  if(P3.key!==key||P3.dirty){P3.key=key;P3.dirty=0;const b=P3.base.getContext('2d');b.setTransform(dpr,0,0,dpr,0,0);p3Scene(b,W,H,pr,st,rev,P3.drag||P3.auto);}
  g.setTransform(1,0,0,1,0,0);g.drawImage(P3.base,0,0);g.setTransform(dpr,0,0,dpr,0,0);
  // vento: particelle che attraversano la scena
  if(st.wd!=null&&st.ws>0.5){const to=(st.wd+180)*r,vx=Math.sin(to),vy=Math.cos(to),now=performance.now(),dt=Math.min(0.1,(now-(P3.lastT||now))/1000);P3.lastT=now;
    if(P3.parts.length!==120)P3.parts=[...Array(120)].map(()=>({x:M.B.x0+Math.random()*(M.B.x1-M.B.x0),y:M.B.y0+Math.random()*(M.B.y1-M.B.y0),h:8+Math.random()*30,a:Math.random()}));
    const sp=st.ws/3.6*18;g.lineCap='round';
    P3.parts.forEach(q=>{q.x+=vx*sp*dt;q.y+=vy*sp*dt;q.a+=dt*0.5;if(q.x<M.B.x0||q.x>M.B.x1||q.y<M.B.y0||q.y>M.B.y1){q.x=M.B.x0+Math.random()*(M.B.x1-M.B.x0);q.y=M.B.y0+Math.random()*(M.B.y1-M.B.y0);if(Math.random()<0.5){q.x=vx>0?M.B.x0:M.B.x1;}else{q.y=vy>0?M.B.y0:M.B.y1;}q.a=0;}
      const z=q.h/(M.flat?1:P3.ex)+20,a=pr(q.x,q.y,z),b2=pr(q.x-vx*sp*0.35,q.y-vy*sp*0.35,z);const al=Math.min(1,q.a*2)*0.45;g.strokeStyle=`rgba(235,245,255,${al})`;g.lineWidth=1.2;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b2[0],b2[1]);g.stroke();});}
  if(P3.hover!=null&&P3.segInfo&&P3.segInfo[P3.hover]){const p=P[P3.hover],q=pr(p.x,p.y,(p.zt??p.zr)+1);g.fillStyle='#fff';g.strokeStyle='#000';g.lineWidth=2;g.beginPath();g.arc(q[0],q[1],6,0,7);g.fill();g.stroke();}
  p3Info(st,rev);}

function p3Scene(g,W,H,pr,st,rev,fast){const M=P3.M,P=M.P,sun=st.sun,r=Math.PI/180,day=sun.el>0;
  // cielo realistico: azzurro di giorno, arancio al tramonto, notte scura
  const t=Math.max(-1,Math.min(1,sun.el/20)),sky=g.createLinearGradient(0,0,0,H*0.75);
  if(sun.el>8){sky.addColorStop(0,'#2d6fb8');sky.addColorStop(1,'#a9cbe6');}else if(sun.el>-4){sky.addColorStop(0,'#24365e');sky.addColorStop(0.6,'#c76b4a');sky.addColorStop(1,'#f0b27a');}else{sky.addColorStop(0,'#03050b');sky.addColorStop(1,'#101a2e');}
  g.fillStyle=sky;g.fillRect(0,0,W,H);
  const Lv=[Math.sin(sun.az*r)*Math.cos(sun.el*r),Math.cos(sun.az*r)*Math.cos(sun.el*r),Math.sin(sun.el*r)];
  if(sun.el>-5){const sp=pr(M.cx+Lv[0]*M.size*0.9,M.cy+Lv[1]*M.size*0.9,Math.max(0,Lv[2])*M.size*0.9/(M.flat?1:P3.ex));const R=sun.el>8?46:60;const rg=g.createRadialGradient(sp[0],sp[1],2,sp[0],sp[1],R);
    rg.addColorStop(0,sun.el>8?'rgba(255,252,235,1)':'rgba(255,190,110,.95)');rg.addColorStop(1,'rgba(255,220,150,0)');g.fillStyle=rg;g.beginPath();g.arc(sp[0],sp[1],R,0,7);g.fill();}
  // terreno: foto aerea sul rilievo + luce del sole
  const N=fast?14:26;if(!M.mesh||M.mesh.N!==N)M.mesh=p3Mesh(M,N);const ms=M.mesh,sp=ms.pts.map(p=>pr(p.x,p.y,p.zr)),ex=M.flat?0:P3.ex,tris=[];
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,b=a+1,c=a+N+2,d=a+N+1;[[a,b,c],[a,c,d]].forEach(T=>{const A=ms.pts[T[0]],B=ms.pts[T[1]],C=ms.pts[T[2]];
    const u=[B.x-A.x,B.y-A.y,(B.zr-A.zr)*ex],v=[C.x-A.x,C.y-A.y,(C.zr-A.zr)*ex];let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];if(n[2]<0)n=n.map(q=>-q);const nl=Math.hypot(...n)||1;
    const lam=Math.max(0,(n[0]*Lv[0]+n[1]*Lv[1]+n[2]*Lv[2])/nl),flatL=Math.max(0,Lv[2]);tris.push({T,z:(sp[T[0]][2]+sp[T[1]][2]+sp[T[2]][2])/3,sh:lam-flatL});});}
  tris.sort((p,q)=>q.z-p.z);
  tris.forEach(o=>{const[a,b,c]=o.T;if(M.tex){p3Tri(g,M.tex.cv,sp[a],sp[b],sp[c],M.tex.uv(ms.pts[a].x,ms.pts[a].y),M.tex.uv(ms.pts[b].x,ms.pts[b].y),M.tex.uv(ms.pts[c].x,ms.pts[c].y));}
    else{g.fillStyle='#34452c';g.beginPath();g.moveTo(sp[a][0],sp[a][1]);g.lineTo(sp[b][0],sp[b][1]);g.lineTo(sp[c][0],sp[c][1]);g.closePath();g.fill();g.strokeStyle='#34452c';g.stroke();}
    // rilievo: versanti verso il sole più chiari, opposti più scuri
    if(!M.flat&&Math.abs(o.sh)>0.04){g.fillStyle=o.sh>0?`rgba(255,240,200,${Math.min(0.35,o.sh*1.2)})`:`rgba(0,0,0,${Math.min(0.45,-o.sh*1.6)})`;g.beginPath();g.moveTo(sp[a][0],sp[a][1]);g.lineTo(sp[b][0],sp[b][1]);g.lineTo(sp[c][0],sp[c][1]);g.closePath();g.fill();}});
  // luce dell'ora: notte blu scura, tramonto arancio, nuvole grigie
  {const cc=st.p.cc||0;let ov=null;if(sun.el<=-4)ov='rgba(5,12,35,.62)';else if(sun.el<8)ov=`rgba(255,120,40,${0.18*(1-Math.max(0,sun.el)/8)})`;
   if(ov){g.fillStyle=ov;const e=[0,N,(N+1)*(N+1)-1,(N+1)*N].map(k=>sp[k]);g.beginPath();e.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();g.fill();}
   if(day&&cc>0.5){g.fillStyle=`rgba(40,45,55,${(cc-0.5)*0.5})`;const e=[0,N,(N+1)*(N+1)-1,(N+1)*N].map(k=>sp[k]);g.beginPath();e.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();g.fill();}
   if((st.p.pr||0)>0.05){g.fillStyle='rgba(20,30,45,.25)';g.fillRect(0,0,W,H);}}
  // fianchi del plastico
  const base=-M.size*0.05/(M.flat?1:P3.ex)-2,idx=k=>ms.pts[k],edges=[[...Array(N+1).keys()],[...Array(N+1).keys()].map(i=>i*(N+1)+N),[...Array(N+1).keys()].map(i=>N*(N+1)+N-i),[...Array(N+1).keys()].map(i=>(N-i)*(N+1))];
  const midD=sp[(N>>1)*(N+1)+(N>>1)][2];
  edges.forEach(e=>{const top=e.map(k=>sp[k]);if((top[0][2]+top[top.length-1][2])/2>midD)return;const bot=e.map(k=>pr(idx(k).x,idx(k).y,base));
    const gr2=g.createLinearGradient(0,Math.min(...top.map(p=>p[1])),0,Math.max(...bot.map(p=>p[1])));gr2.addColorStop(0,'#5a4330');gr2.addColorStop(0.15,'#3d2c1f');gr2.addColorStop(1,'#17100a');g.fillStyle=gr2;
    g.beginPath();top.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));bot.slice().reverse().forEach(p=>g.lineTo(p[0],p[1]));g.closePath();g.fill();});
  // dati sulla pista (non in modalità "Reale")
  P3.segInfo=[];for(let i=0;i<P.length-1;i++)P3.segInfo[i]=p3Seg(i,st,rev);
  if(P3.mode!=='real'){const hw=Math.max(3.5,M.size/220),segs=[];
    for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,nx=-dy/d*hw,ny=dx/d*hw,z0=(a.zt??a.zr)+0.5,z1=(b.zt??b.zr)+0.5;
      const q=[pr(a.x+nx,a.y+ny,z0),pr(b.x+nx,b.y+ny,z1),pr(b.x-nx,b.y-ny,z1),pr(a.x-nx,a.y-ny,z0)];segs.push({q,z:(q[0][2]+q[2][2])/2,c:p3Col(P3.segInfo[i])});}
    g.globalAlpha=0.78;segs.sort((p,q)=>q.z-p.z).forEach(s=>{const[R,Gc,Bc]=s.c;g.fillStyle=g.strokeStyle=`rgb(${R},${Gc},${Bc})`;g.lineWidth=0.8;g.beginPath();s.q.forEach((p,m)=>m?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.fill();g.stroke();});g.globalAlpha=1;
    g.strokeStyle='rgba(10,15,25,.8)';g.lineWidth=2;const every=24;
    for(let i=every;i<P.length-2;i+=every){const a=P[i],hd=(rev?(a.hd+180):a.hd)*r,ux=Math.sin(hd),uy=Math.cos(hd),L2=hw*1.2,z=(a.zt??a.zr)+0.7;
      const tip=pr(a.x+ux*L2,a.y+uy*L2,z),l=pr(a.x-ux*L2*0.4-uy*L2*0.8,a.y-uy*L2*0.4+ux*L2*0.8,z),rr=pr(a.x-ux*L2*0.4+uy*L2*0.8,a.y-uy*L2*0.4-ux*L2*0.8,z);
      g.beginPath();g.moveTo(l[0],l[1]);g.lineTo(tip[0],tip[1]);g.lineTo(rr[0],rr[1]);g.stroke();}}
  // nord
  {const c=pr(M.B.x0+M.size*0.06,M.B.y1-M.size*0.06,0),n=pr(M.B.x0+M.size*0.06,M.B.y1-M.size*0.06+M.size*0.08,0);g.fillStyle='#fff';g.font='700 12px Inter,system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
    g.strokeStyle='#ff5a4f';g.lineWidth=2.5;g.beginPath();g.moveTo(c[0],c[1]);g.lineTo(n[0],n[1]);g.stroke();g.fillText('N',n[0]+(n[0]-c[0])*0.35,n[1]+(n[1]-c[1])*0.35);}
  if(M.tex){g.font='10px Inter,system-ui,sans-serif';g.textAlign='right';g.fillStyle='rgba(255,255,255,.7)';g.fillText('Foto © Esri, Maxar, Earthstar Geographics',W-8,H-8);}}

function p3Info(st,rev){const el=$('p3info');if(!el)return;const now=performance.now();if(now-(P3.infoAt||0)<250)return;P3.infoAt=now;const M=P3.M,S=P3.segInfo||[],n=S.length||1,r=Math.PI/180;
  let head=0,tail=0,gl=0;S.forEach(o=>{if(o.along!=null){if(o.along<-3)head++;else if(o.along>3)tail++;}if(o.glare)gl++;});
  const mx=Math.max(...M.P.map(p=>Math.abs(p.gr)));
  const hv=P3.hover!=null&&S[P3.hover]?S[P3.hover]:null,pm=hv?M.P[P3.hover].s:0;
  el.innerHTML=`<div class="p3k"><b>${lblTime(st.label)}</b> · ${lblDay(st.label)}</div>
   <div class="p3k">🌡️ Asfalto <b>${fmt(st.p.asph,1)}°C</b> · aria ${fmt(st.p.ta,1)}°C</div>
   <div class="p3k">💨 Vento <b>${fmt(st.ws,0)} km/h</b>${st.wd!=null?' da '+dirTxt(st.wd):''} · contro sul <b>${Math.round(head/n*100)}%</b> del giro, a favore sul ${Math.round(tail/n*100)}%</div>
   <div class="p3k">☀️ Sole ${st.sun.el>0?`alto ${fmt(st.sun.el,0)}° da ${dirTxt(st.sun.az)}`:'sotto l\'orizzonte'}${gl?` · <b style="color:#ffd60a">sole negli occhi per ${Math.round(gl*3)} m</b>`:''}</div>
   ${M.al&&M.al.cov!=null?`<div class="p3k">🛰️ ${M.al.cov>=0.4?`Pista allineata alla foto satellitare sul <b>${Math.round(M.al.cov*100)}%</b> del giro${M.P.some(p=>p.w)?` · larghezza ${fmt(M.P.reduce((a,p)=>a+(p.w||9),0)/M.P.length,1)} m`:''}${(M.al.kL||'').includes('1')||(M.al.kR||'').includes('1')?' · cordoli presi dalla foto':''}`:'Foto satellitare poco chiara qui: tracciato da OpenStreetMap'}</div>`:''}
   ${(()=>{try{const c=g3LL(M,{x:M.cx,y:M.cy}),h=Math.round(M.P[g3Start(M).i].hd||0);return `<div class="p3k">🧪 <a href="google3d.html?lat=${c[1].toFixed(6)}&lon=${c[0].toFixed(6)}&n=${encodeURIComponent(CUR&&CUR.name||'Pista')}&hd=${h}&s=${Math.round(M.size||600)}" target="_blank" rel="noopener" style="color:inherit;font-weight:700">Prova il 3D fotorealistico di Google</a> (pagina di prova, serve una chiave Google)</div>`;}catch(e){return '';}})()}
   ${M.pits&&M.pits.length?`<div class="p3k">🔧 Corsia box tracciata da OpenStreetMap (${M.pits.length===1?'1 tratto':M.pits.length+' tratti'}): scritte PIT IN e PIT OUT nel 3D</div>`:''}
   <div class="p3k">⛰️ ${M.flat?'Quote non disponibili ora (pista disegnata in piano)':`Dislivello <b>${fmt(M.drop,1)} m</b> · pendenza max ${fmt(mx,1)}%`} · ${M.closed?"giro":"tracciato aperto"} ${fmt(M.lenM,0)} m</div>
   ${hv?`<div class="p3k p3hv">📍 a ${fmt(pm,0)} m dal via: asfalto ${fmt(hv.asph,1)}°C${hv.along!=null?` · vento ${hv.along<-1?'contro':hv.along>1?'a favore':'laterale'} ${fmt(Math.abs(hv.along),0)} km/h (laterale ${fmt(Math.abs(hv.cross),0)})`:''} · pendenza ${fmt(hv.gr,1)}%${hv.glare?' · ☀️ sole negli occhi':''}</div>`:''}`;
  const lg=$('p3leg');if(lg){lg.style.display=P3.mode==='real'?'none':'';}if(lg&&P3.mode!=='real')lg.innerHTML={asph:'<span style="background:linear-gradient(90deg,#4664ff,#3cc8e6,#50d278,#ffd23c,#ff7828,#dc2828)"></span><i>freddo</i><i>caldo</i>',
    wind:'<span style="background:linear-gradient(90deg,#ff463c,#c8cdd7,#3cdc78)"></span><i>contro</i><i>a favore</i>',glare:'<span style="background:linear-gradient(90deg,#5a6476 50%,#ffd60a 50%)"></span><i>ok</i><i>sole negli occhi</i>',
    slope:'<span style="background:linear-gradient(90deg,#468cff,#c8cdd7,#ff5a3c)"></span><i>discesa</i><i>salita</i>',wet:p3WetLegend(rev)}[P3.mode];
  if(lg){lg.classList.toggle('wetleg',P3.mode==='wet');if(!lg.dataset.w){lg.dataset.w=1;lg.addEventListener('click',e=>{const b=e.target.closest('[data-wsc]');if(!b)return;P3.wetSc=b.dataset.wsc;P3.key='';try{p3Draw();}catch(x){}});}}}

function p3Loop(){cancelAnimationFrame(P3.raf);const pane=$('pt-p3d');if(P3.gl||!pane||pane.hidden||!P3.M||document.hidden){P3.raf=0;return;}
  if(P3.auto)P3.yaw+=0.0012;if(P3.play){P3.pt=(P3.pt||0)+1;if(P3.pt%40===0){const mxI=Math.min(48,SIM.S.length-1-SIM.ni);P3.ti=P3.ti>=mxI?0:P3.ti+1;const s=$('p3t');if(s)s.value=P3.ti;}}
  try{p3Draw();}catch(e){console.warn(e);}P3.raf=requestAnimationFrame(p3Loop);}

// ================= Pista 3D moderna (MapLibre GL): terreno vero + foto satellite, curve numerate, volo nella curva, giro virtuale =================
const G3={map:null,ok:null,curves:[],sel:null,tour:null,markers:[],wind:{parts:[]},raf:0};

function g3Load(){if(window.maplibregl)return Promise.resolve(true);if(G3.ok===false)return Promise.resolve(false);if(G3.loading)return G3.loading;
  // versione 5: globo terrestre come Google Earth (se non si carica, la 4.7 senza globo)
  const J=['https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js','https://cdn.jsdelivr.net/npm/maplibre-gl@5/dist/maplibre-gl.js','https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.js'],
    C=['https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css','https://cdn.jsdelivr.net/npm/maplibre-gl@5/dist/maplibre-gl.css'];
  const l=document.createElement('link');l.rel='stylesheet';l.href=C[0];l.onerror=()=>{l.href=C[1];};document.head.appendChild(l);
  G3.loading=new Promise(res=>{const go=i=>{if(i>=J.length){G3.ok=false;return res(false);}const s=document.createElement('script');s.src=J[i];const tm=setTimeout(()=>{s.onload=s.onerror=null;go(i+1);},12000);
    s.onload=()=>{clearTimeout(tm);if(window.maplibregl){G3.ok=true;res(true);}else go(i+1);};s.onerror=()=>{clearTimeout(tm);go(i+1);};document.head.appendChild(s);};go(0);});
  return G3.loading;}

function g3WebGL(){try{const c=document.createElement('canvas');return!!(c.getContext('webgl2')||c.getContext('webgl'));}catch(e){return false;}}

const g3LL=(M,p)=>{const kx=111320*Math.cos(M.lat0*Math.PI/180);return[M.lon0+p.x/kx,M.lat0+p.y/110540];};

const g3Hex=c=>'#'+c.map(v=>Math.max(0,Math.min(255,v|0)).toString(16).padStart(2,'0')).join('');

// curve: dove la direzione cambia di più di ~22° in 30 m; numerate nel senso di marcia
// linea di partenza: quella scelta dall'utente, altrimenti a metà del rettilineo più lungo (indice nel disegno originale)
function g3Start(M){const sv=store.get('tc_p3start_'+M.id,null),si=sv&&typeof sv==='object'?(sv.n===M.P.length?sv.i:null):sv;if(si!=null&&si>=0&&si<M.P.length)return{i:si,user:true};
  const P=M.P,n=P.length,id=k=>M.closed?((k%n)+n)%n:Math.max(0,Math.min(n-1,k)),c=P.map((_,k)=>Math.abs(angD(P[id(k-3)].hd,P[id(k+3)].hd))/18);
  let best=[0,0],run=0,st=0;for(let k=0;k<(M.closed?2*n:n);k++){if(c[k%n]<0.35){if(!run)st=k;run++;if(run>best[1])best=[st,run];}else run=0;if(run>=n)break;}
  return{i:id(best[0]+Math.floor(best[1]/2)),user:false};}

function g3Curves(M,rev){const P=M.P,n=P.length,ord=[...Array(n).keys()];if(rev)ord.reverse();const hd=i=>rev?(P[i].hd+180)%360:P[i].hd;
  const id=k=>M.closed?((k%n)+n)%n:Math.max(0,Math.min(n-1,k));
  // curvatura (gradi al metro) misurata su 18 m e ammorbidita: i piccoli zig-zag del disegno non contano
  let c=ord.map((_,k)=>angD(hd(ord[id(k-3)]),hd(ord[id(k+3)]))/18);for(let it=0;it<2;it++)c=c.map((_,k)=>(c[id(k-2)]+c[id(k-1)]+c[k]+c[id(k+1)]+c[id(k+2)])/5);
  const TH=0.55,raw=[];let k=0;
  while(k<n){if(Math.abs(c[k])>TH){const sg=Math.sign(c[k]);let e=k;while(e+1<n&&Math.sign(c[e+1])===sg&&Math.abs(c[e+1])>TH*0.6)e++;raw.push({k0:k,k1:e,sg});k=e+1;}else k++;}
  const g=[];raw.forEach(r=>{const p=g[g.length-1];if(p&&p.sg===r.sg&&r.k0-p.k1<=5)p.k1=r.k1;else g.push(Object.assign({},r));}); // stessa curva spezzata in due
  if(M.closed&&g.length>1){const a=g[0],z=g[g.length-1];if(a.sg===z.sg&&a.k0+(n-1-z.k1)<=5){z.k1=a.k1+n;g.shift();}} // curva a cavallo dell'inizio del disegno
  const out=[];g.forEach(r=>{let tot=0,ap=r.k0;for(let q=r.k0;q<=r.k1;q++){const qq=q%n;tot+=c[qq]*3;if(Math.abs(c[qq])>Math.abs(c[ap%n]))ap=qq;}if(Math.abs(tot)<28)return;
    out.push({i0:ord[r.k0],i1:ord[r.k1%n],apex:ord[ap%n],k0:r.k0,k1:r.k1%n,right:tot>0,ang:Math.abs(tot)});});
  const ks=rev?n-1-g3Start(M).i:g3Start(M).i;out.sort((a,b)=>M.closed?((a.k0-ks+n)%n)-((b.k0-ks+n)%n):a.k0-b.k0);out.forEach((o,j)=>{o.n=j+1;o.tipo=o.ang>130?'tornante':o.ang>65?'curva':'piega';});return out;}

function g3Feat(M,st,rev){const P=M.P,F=[];P3.segInfo=[];
  for(let i=0;i<P.length-1;i++){const o=p3Seg(i,st,rev);P3.segInfo[i]=o;F.push({type:'Feature',properties:{c:g3Hex(p3Col(o)),i},geometry:{type:'LineString',coordinates:[g3LL(M,P[i]),g3LL(M,P[i+1])]}});}
  return{type:'FeatureCollection',features:F};}

// ---- luce continua: valori a "fotogrammi chiave" sull'altezza del sole, interpolati (niente salti tra giorno, tramonto e notte) ----
const g3Key=(K,x)=>{if(x<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(x<=K[i][0]){const a=K[i-1],b=K[i],u=(x-a[0])/(b[0]-a[0]);
    return typeof a[1]==='number'?a[1]+(b[1]-a[1])*u:g3Mix(a[1],b[1],u);}return K[K.length-1][1];};
const g3Mix=(a,b,u)=>{const A=parseInt(a.slice(1),16),B=parseInt(b.slice(1),16),c=s=>{const x=(A>>s)&255,y=(B>>s)&255;return Math.round(x+(y-x)*u);};return g3Hex([c(16),c(8),c(0)]);};
// quanto è coperto il cielo (0 sereno … 1 grigio) e quanto è bagnata la pista (0 asciutta … 1 velo d'acqua), dai dati del modello
const g3Ov=p=>Math.max(Math.max(0,Math.min(1,((p.cc||0)-0.55)/0.3)),Math.min(1,(p.pr||0)/0.1));
const p3WetF=p=>{const f=p.film||0,r=p.pr||0;let w=f<=0.004?0:Math.pow(Math.min(1,(f-0.004)/0.25),0.6);if(r>0.02)w=Math.max(w,Math.min(1,0.3+r*2.5));return w;};
// colori del cielo [cielo, orizzonte, nebbia] per altezza del sole, sereno e coperto
const G3SKY={clear:[[-10,['#03060f','#16213a','#0c1426']],[-4,['#1d2550','#d9786a','#7a5a78']],[3.5,['#3f5f9e','#ffb36b','#f6b98a']],[16,['#3a7ccc','#f4d7ad','#f2e2cc']],[30,['#2f78d6','#bfdcf7','#e4eef8']]],
  ov:[[-10,['#03060f','#16213a','#0c1426']],[-4,['#1d2550','#d9786a','#7a5a78']],[3.5,['#5a6278','#c49a80','#cfa38a']],[16,['#76839a','#c9c3bd','#d8d2cc']],[30,['#7d8a9c','#c2c9d2','#d9dee5']]]};
function g3SkyPal(el,ov){return[0,1,2].map(j=>g3Mix(g3Key(G3SKY.clear.map(([e,c])=>[e,c[j]]),el),g3Key(G3SKY.ov.map(([e,c])=>[e,c[j]]),el),ov));}

function g3Sky(st){const m=G3.map;if(!m)return;const el=st.sun.el,ov=g3Ov(st.p),wet=Math.min(1,(st.p.pr||0)/0.1);
  // cielo come in una foto vera: azzurro intenso di giorno, arancio-rosa al tramonto, blu notte con un filo di luce all'orizzonte (sfumato col sole che scende)
  const T=el>25?'day':el>8?'low':el>-1?'gold':el>-7?'dusk':'night',S=g3SkyPal(el,ov),night=1-Math.max(0,Math.min(1,(el+10)/6));
  const K=k=>g3Key(k,el),bmax=K([[-10,0.5],[-4,0.62],[3.5,0.85],[16,0.95],[30,1]])-(el>16?Math.min(1,(el-16)/14)*(0.1*ov+0.08*wet):0);
  const sat=K([[-10,-0.5],[-4,-0.2],[3.5,0.05],[16,0.08],[30,0.12]])-(el>16?Math.min(1,(el-16)/14)*0.42*ov:0),con=K([[-10,0],[-4,0],[3.5,0.08],[16,0.1],[30,0.1]])-(el>16?0.08*ov:0),hue=K([[-10,8],[-7,8],[-4,-10],[3.5,-6],[10,0]]);
  const key=[S.join(),bmax.toFixed(2),sat.toFixed(2),con.toFixed(2),Math.round(hue),T,Math.round(st.sun.az/2)].join('|');if(G3.skyK===key)return;G3.skyK=key; // durante il timelapse si chiama a ogni fotogramma: solo se cambia qualcosa
  try{m.setSky({'sky-color':S[0],'horizon-color':S[1],'fog-color':S[2],'sky-horizon-blend':K([[3.5,0.8],[25,0.5]]),'horizon-fog-blend':0.6,'fog-ground-blend':0.15+0.25*night,'atmosphere-blend':['interpolate',['linear'],['zoom'],2,1,12,0.7-0.5*night,16,0.35-0.25*night]});}catch(e){}
  try{m.setPaintProperty('sat','raster-brightness-max',bmax);m.setPaintProperty('sat','raster-brightness-min',night>0.5?0.02:0);
    m.setPaintProperty('sat','raster-saturation',sat);m.setPaintProperty('sat','raster-contrast',con);m.setPaintProperty('sat','raster-hue-rotate',hue);}catch(e){}
  try{m.setPaintProperty('bld','fill-extrusion-color',T==='night'?'#2a3142':T==='gold'||T==='dusk'?'#d9b79a':['interpolate',['linear'],['coalesce',['get','render_height'],6],3,'#d9cfbf',8,'#e6dfd3',20,'#cfd4da']);}catch(e){}
  try{m.setPaintProperty('hill','hillshade-illumination-direction',(st.sun.az+360)%360);m.setPaintProperty('hill','hillshade-exaggeration',el>0?0.35:0.1);}catch(e){}
  const v=document.getElementById('g3vig');if(v)v.dataset.t=T;}

// modello 3D della pista costruito da noi: asfalto con la larghezza vera, linee bianche ai bordi, cordoli bianchi/rossi
// nelle curve (corda e uscita), barriere di gomme all'esterno delle curve. Tutto appoggiato sul rilievo vero.
function g3Model(M,rev,curves){const P=M.P,n=P.length,Q=rev?P.slice().reverse():P,ll=p=>g3LL(M,p),F=(c,props)=>({type:'Feature',properties:props||{},geometry:{type:'Polygon',coordinates:[c.concat([c[0]])]}});
  const hwA=k=>((Q[Math.max(0,Math.min(n-1,k))].w||9)/2),toK=i=>rev?n-1-i:i;
  const nrm=k=>{const a=Q[M.closed?(k-1+n)%n:Math.max(0,k-1)],b=Q[M.closed?(k+1)%n:Math.min(n-1,k+1)],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;return[-dy/d,dx/d];}; // sinistra della direzione di marcia
  const off=(k,o)=>{const[nx,ny]=nrm(k);return{x:Q[k].x+nx*o,y:Q[k].y+ny*o};};
  // o0/o1 in "mezze larghezze": il valore h fa riferimento al bordo pista di quel punto
  const band=(k0,k1,f0,f1,props)=>F([ll(off(k0,f0(k0))),ll(off(k1,f0(k1))),ll(off(k1,f1(k1))),ll(off(k0,f1(k0)))],props);
  const E=d=>k=>hwA(k)+d,N=d=>k=>-hwA(k)-d;
  const asph=[],edge=[],kerb=[],tyre=[],grass=[],sand=[],start=[],arrow=[],tyreXY=[],rub=[],kerbL=[];const photo=g3Photo(M);
  const last=M.closed?n:n-1;
  for(let k=0;k<last;k++){const k1=(k+1)%n;if(!photo){grass.push(band(k,k1,E(0),E(3.2)),band(k,k1,N(3.2),N(0)));edge.push(band(k,k1,E(-0.45),E(-0.2)),band(k,k1,N(-0.2),N(-0.45)));}asph.push(band(k,k1,N(0),E(0)));}
  // corsie box: asfalto largo 6 m, righe bianche ai bordi, scritte PIT IN / PIT OUT dove si staccano e rientrano nel giro
  const pitF=[],pitE=[],pitL=[],pitR=[];(M.pits||[]).forEach(pt=>{const S=pt.pts;if(!S||S.length<2)return;const nn=(i)=>{const a=S[Math.max(0,i-1)],b=S[Math.min(S.length-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;return[-dy/d,dx/d];};
    const o=(i,d)=>{const[nx,ny]=nn(i);return{x:S[i].x+nx*d,y:S[i].y+ny*d};};
    for(let i=0;i<S.length-1;i++){pitF.push(F([ll(o(i,-3)),ll(o(i+1,-3)),ll(o(i+1,3)),ll(o(i,3))]));pitE.push(F([ll(o(i,2.6)),ll(o(i+1,2.6)),ll(o(i+1,2.8)),ll(o(i,2.8))]),F([ll(o(i,-2.8)),ll(o(i+1,-2.8)),ll(o(i+1,-2.6)),ll(o(i,-2.6))]));}
    let inAtStart=null;if(pt.a>=0&&pt.b>=0){const ka=toK(pt.a),kb=toK(pt.b),f=M.closed?(kb-ka+n)%n:kb-ka;inAtStart=M.closed?f<=n/2:f>0;}
    const lab=(i,t)=>pitL.push({type:'Feature',properties:{t},geometry:{type:'Point',coordinates:ll(S[i])}});
    const i1=Math.min(S.length-1,3),i2=Math.max(0,S.length-4);
    if(inAtStart===null){lab(Math.floor(S.length/2),'BOX');}else{lab(inAtStart?i1:i2,'PIT IN');lab(inAtStart?i2:i1,'PIT OUT');}
    pitR.push({pts:(inAtStart===false?S.slice().reverse():S).map((p,i,A)=>{const a=A[Math.max(0,i-1)],b=A[Math.min(A.length-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;return{x:p.x,y:p.y,nx:-dy/d,ny:dx/d,hw:3,ro:0};})});});
  // gommatura: la traiettoria scurita dalle gomme, al centro sui rettilinei e verso l'interno all'apice
  {const ro=new Float32Array(n);curves.forEach(c=>{const ap=toK(c.apex),sd=c.right?-1:1;for(let d=-14;d<=14;d++){const k=M.closed?(ap+d+n)%n:ap+d;if(k<0||k>=n)continue;const w=Math.cos(Math.PI/2*Math.abs(d)/14)**2,o=sd*(hwA(k)-1.7)*w;if(Math.abs(o)>Math.abs(ro[k]))ro[k]=o;}});
    G3.ro=ro;const RB=k=>ro[k]-1.1,RE=k=>ro[k]+1.1;for(let k=0;k<last;k++){const k1=(k+1)%n;rub.push(F([ll(off(k,RB(k))),ll(off(k1,RB(k1))),ll(off(k1,RE(k1))),ll(off(k,RE(k)))]));}}
  // traguardo a scacchi: 2 file di quadretti da ~1 m, di traverso sulla pista
  {const ks=toK(g3Start(M).i),k1=Math.min(n-1,ks+1),w=hwA(ks)*2,cols=Math.max(6,Math.round(w/1.1));
    for(let r=0;r<2;r++)for(let q=0;q<cols;q++){const o0=-hwA(ks)+w*q/cols,o1=-hwA(ks)+w*(q+1)/cols,u0=r*0.36,u1=(r+1)*0.36,pt=(u,o)=>{const a=off(ks,o),b=off(k1,o);return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};};
      start.push(F([ll(pt(u0,o0)),ll(pt(u1,o0)),ll(pt(u1,o1)),ll(pt(u0,o1))],{c:(q+r)%2?'#1b1b1c':'#e6e3dc'}));}}
  // frecce del senso di marcia, ogni ~45 m sui rettilinei
  {const ks=toK(g3Start(M).i);for(let j=8;j<last-2;j+=15){const k=(ks+j)%n;if(!M.closed&&k+2>=n)continue;const a=Q[k],b=Q[(k+2)%n];if(!a||!b)continue;const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d,vx=-uy,vy=ux,L=2.6,Wd=1.4,T=0.55;
    if(curves.some(c=>{const ap=toK(c.apex);return Math.min(Math.abs(ap-k),n-Math.abs(ap-k))<7;}))continue;
    const P2=(f,s2)=>ll({x:a.x+ux*f+vx*s2,y:a.y+uy*f+vy*s2});arrow.push(F([P2(L,0),P2(0,Wd),P2(T,Wd),P2(L-T*1.2,0),P2(T,-Wd),P2(0,-Wd)]));}}
  const at=(k,u,f)=>{const a=off(k,f(k)),b=off(Math.min(n-1,k+1),f(Math.min(n-1,k+1)));return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};};
  // cordoli: "alto" = bombato all'interno della curva (sale in due gradini fino a 13 cm), "basso" = piatto e largo all'esterno (3 cm)
  const stripe=(k,side,z,kind)=>{kerbL.push({k,side,kind});const S=d=>side>0?E(d):N(d),parts=kind==='alto'?[[-0.05,0.45,0.06],[0.45,1.0,0.13]]:[[-0.05,1.5,0.03]];
    for(let u=0;u<3;u++)parts.forEach(([a,b,h])=>kerb.push(F([ll(at(k,u/3,S(a))),ll(at(k,(u+1)/3,S(a))),ll(at(k,(u+1)/3,S(b))),ll(at(k,u/3,S(b)))],{c:(z+u)%2?'#d9d5cc':'#a8352f',h})));};
  // niente barriere o sabbia sopra un altro pezzo di pista (curve vicine, tornanti uno accanto all'altro)
  const freeAt=(pt,k,r0)=>{for(let j=0;j<n;j++){const dk=M.closed?Math.min(Math.abs(j-k),n-Math.abs(j-k)):Math.abs(j-k);if(dk<14)continue;const q=Q[j];if((q.x-pt.x)**2+(q.y-pt.y)**2<(hwA(j)+r0)**2)return false;}return true;};
  const bandFree=(k,f0,f1,r0)=>freeAt(off(k,f0(k)),k,r0)&&freeAt(off(k,f1(k)),k,r0)&&freeAt(off(k,(f0(k)+f1(k))/2),k,r0);
  const inCurve=k=>curves.find(c=>{const a=toK(c.i0),b=toK(c.i1),lo=Math.min(a,b)-6,hi=Math.max(a,b)+6;return Math.abs(a-b)<n/2?k>=lo&&k<=hi:(k<=Math.min(a,b)+6||k>=Math.max(a,b)-6);});
  const al=M.al,photoK=al&&((al.kL||'').includes('1')||(al.kR||'').includes('1'))&&(al.cov||0)>=0.4;
  if(photoK){ // cordoli veri, visti nella foto satellitare
    const kindAt=(k,side)=>{const c=inCurve(k);return c&&side===(c.right?-1:1)?'alto':'basso';};
    for(let i=0;i<n-1;i++){const k=toK(i);if(k>=n-1)continue;if(al.kL[i]==='1'){const sd=rev?-1:1;stripe(k,sd,k*3,kindAt(k,sd));}if(al.kR[i]==='1'){const sd=rev?1:-1;stripe(k,sd,k*3,kindAt(k,sd));}}}
  curves.forEach(c=>{const ap=toK(c.apex),side=c.right?-1:1;
    if(photo)return;
    if(!photoK){for(let k=Math.max(0,ap-9);k<Math.min(n-1,ap+7);k++)stripe(k,side,k*3,'alto');for(let k=Math.max(0,ap+3);k<Math.min(n-1,ap+20);k++)if(bandFree(k,side>0?N(0):E(0),side>0?N(1.5):E(1.5),0.3))stripe(k,-side,k*3,'basso');}
    for(let k=ap-12;k<ap+16;k++){if(k<0||k>=n-1)continue;const f0=side>0?N(1.5):E(1.5),f1=side>0?N(6.9):E(6.9);if(bandFree(k,f0,f1,0.8))sand.push(band(k,k+1,f0,f1));}
    for(let k=ap-12;k<ap+16;k++){if(k<0||k>=n-1)continue;const f0=side>0?N(7):E(7),f1=side>0?N(8.1):E(8.1);if(bandFree(k,f0,f1,2.5)&&bandFree(k+1,f0,f1,2.5)){tyre.push(band(k,k+1,f0,f1,{c:'#232326'}));const a=off(k,(f0(k)+f1(k))/2),b=off(k+1,(f0(k+1)+f1(k+1))/2),d=Math.hypot(b.x-a.x,b.y-a.y);for(let u=0;u<d;u+=0.62)tyreXY.push({x:a.x+(b.x-a.x)*u/d,y:a.y+(b.y-a.y)*u/d});}}});
  const FC=f=>({type:'FeatureCollection',features:f});return{asph:FC(asph),edge:FC(edge),kerb:FC(kerb),tyre:FC(tyre),grass:FC(grass),sand:FC(sand),start:FC(start),arrow:FC(arrow),rub:FC(photo?[]:rub),pit:FC(pitF),pitedge:FC(photo?[]:pitE),pitlbl:FC(pitL),tyreXY,
    rib:{closed:M.closed,photo,pits:pitR,pts:Q.map((q,k)=>{const[nx,ny]=nrm(k);return{x:q.x,y:q.y,nx,ny,hw:hwA(k),ro:G3.ro?G3.ro[k]:0};}),kerbs:kerbL}};}

// vista "foto vera": se la pista è allineata alla foto satellitare si vede la foto, senza prato, sabbia e gomme disegnati da noi
function g3Photo(M){return store.get('tc_p3view','modello')==='foto'&&!!(M&&M.al&&(M.al.cov||0)>=0.4);}

// trame sobrie: 256 px, macchie grandi e sfumate + grana fine a basso contrasto, così non si vede la ripetizione "a piastrelle"
function g3Tex(base,spots,n){const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,S,S);
  const blob=(x,y,r,col,a)=>{for(const ox of[-S,0,S])for(const oy of[-S,0,S]){const gr=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,r);gr.addColorStop(0,col);gr.addColorStop(1,'rgba(0,0,0,0)');g.globalAlpha=a;g.fillStyle=gr;g.fillRect(x+ox-r,y+oy-r,2*r,2*r);}};
  for(let i=0;i<26;i++)blob(Math.random()*S,Math.random()*S,20+Math.random()*50,spots[i%spots.length],0.18);
  for(let i=0;i<(n||1100)*6;i++){g.fillStyle=spots[Math.floor(Math.random()*spots.length)];g.globalAlpha=0.12+Math.random()*0.22;g.fillRect(Math.random()*S,Math.random()*S,1+Math.random()*1.6,1+Math.random()*1.6);}
  g.globalAlpha=1;return g.getImageData(0,0,S,S);}

function g3AsphImg(){return g3Tex('#3f4246',['#4a4d51','#36393d','#45484c','#505357','#2f3236'],1400);}

function g3SetModel(){const m=G3.map,M=P3.M;if(!m||!M||!G3.loaded)return;const rev=(p3Dir(CUR)==='cw')===M.ccw,mod=g3Model(M,rev,G3.curves||[]);
  ['asph','edge','kerb','tyre','grass','sand','start','arrow','rub','pit','pitedge','pitlbl'].forEach(k=>{try{m.getSource('m_'+k).setData(mod[k]);}catch(e){}});G3.tyreXY=mod.tyreXY;G3.rib=mod.rib;g3ThreeData();
  try{const ph=g3Photo(M);m.setPaintProperty('m_asph','fill-opacity',ph?0:1);const b=$('g3view');if(b){b.innerHTML=ph?'🛰️<span class="g3lb"> Foto vera</span>':'🎨<span class="g3lb"> Modello</span>';b.hidden=!(M.al&&(M.al.cov||0)>=0.4);}}catch(e){}}

// ambiente intorno alla pista da OpenStreetMap: alberi singoli, filari, boschi (riempiti di alberi), recinzioni e muri, in 3D
function g3Oct(x,y,r,k){const a=[];for(let i=0;i<(k||8);i++){const t=i/(k||8)*Math.PI*2;a.push({x:x+Math.cos(t)*r,y:y+Math.sin(t)*r});}return a;}

// foto satellitare attorno alla pista (zoom 18, ~0,45 m/pixel) in una tela: serve per mettere in 3D gli alberi che si vedono nella foto e colorare i tetti
async function g3PhotoArea(M,pad){const kx=111320*Math.cos(M.lat0*Math.PI/180),ky=110540,rad=Math.PI/180,TS=256;
  const gxy=(lat,lon,z)=>{const N=(1<<z)*TS;return[(lon+180)/360*N,(1-Math.log(Math.tan(lat*rad)+1/Math.cos(lat*rad))/Math.PI)/2*N];};
  const s=M.lat0+(M.B.y0-pad)/ky,n=M.lat0+(M.B.y1+pad)/ky,w=M.lon0+(M.B.x0-pad)/kx,e=M.lon0+(M.B.x1+pad)/kx;let z=18,a,b;
  for(;z>=16;z--){a=gxy(n,w,z);b=gxy(s,e,z);if((Math.floor(b[0]/TS)-Math.floor(a[0]/TS)+1)*(Math.floor(b[1]/TS)-Math.floor(a[1]/TS)+1)<=110)break;}
  const X0=Math.floor(a[0]/TS),Y0=Math.floor(a[1]/TS),X1=Math.floor(b[0]/TS),Y1=Math.floor(b[1]/TS),cv=document.createElement('canvas');cv.width=(X1-X0+1)*TS;cv.height=(Y1-Y0+1)*TS;
  const g=cv.getContext('2d',{willReadFrequently:true});let ok=0;const jobs=[];
  for(let ty=Y0;ty<=Y1;ty++)for(let tx=X0;tx<=X1;tx++)jobs.push(new Promise(res=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>{g.drawImage(im,(tx-X0)*TS,(ty-Y0)*TS);ok++;res();};im.onerror=()=>res();setTimeout(res,9000);
    im.src=`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;}));
  await Promise.all(jobs);if(ok<jobs.length*0.6)return null;let px;try{px=g.getImageData(0,0,cv.width,cv.height).data;}catch(e){return null;}
  const N=(1<<z)*TS,toXY=(cx,cy)=>{const gx=X0*TS+cx,gy=Y0*TS+cy,lon=gx/N*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*gy/N)))/rad;return{x:(lon-M.lon0)*kx,y:(lat-M.lat0)*ky};};
  const toPx=(x,y)=>{const q=gxy(M.lat0+y/ky,M.lon0+x/kx,z);return[q[0]-X0*TS,q[1]-Y0*TS];};
  return{W:cv.width,H:cv.height,px,toXY,toPx,mpp:156543.034*Math.cos(M.lat0*rad)/(1<<z)};}

// alberi visti nella foto: macchie verde scuro e "ruvide" (chiome con ombre), non il prato liscio
function g3PhotoTrees(ph,avoid){const{W,H,px}=ph,S=Math.max(1,Math.round(1/ph.mpp)),gw=Math.floor(W/S),gh=Math.floor(H/S),veg=new Float32Array(gw*gh),lum=new Float32Array(gw*gh);
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const i=((y*S)*W+x*S)*4,R=px[i],G=px[i+1],B=px[i+2];lum[y*gw+x]=(R+G+B)/3;veg[y*gw+x]=(G>R+4&&G>=B-2&&(R+G+B)/3<105&&(R+G+B)/3>18)?1:0;}
  const sc=new Float32Array(gw*gh),rr=2;
  // media e variazione di luce solo sui pixel verdi: il bordo di una strada accanto al prato non conta come chioma
  let gs=0,gc=0;for(let k=0;k<gw*gh;k++)if(veg[k]){gs+=lum[k];gc++;}const gm=gc?gs/gc:80;
  for(let y=rr;y<gh-rr;y++)for(let x=rr;x<gw-rr;x++){let v=0,m=0,m2=0;const c=(2*rr+1)**2;for(let dy=-rr;dy<=rr;dy++)for(let dx=-rr;dx<=rr;dx++){const k=(y+dy)*gw+x+dx;if(!veg[k])continue;v++;m+=lum[k];m2+=lum[k]*lum[k];}
    if(v/c<0.8){sc[y*gw+x]=0;continue;}const mu=m/v,sd=Math.sqrt(Math.max(0,m2/v-mu*mu));sc[y*gw+x]=sd>11&&mu<gm-4?v/c+sd/60:0;}
  const out=[],sp=Math.max(3,Math.round(4.5/(S*ph.mpp)));
  for(let y=sp;y<gh-sp;y+=2)for(let x=sp;x<gw-sp;x+=2){const v=sc[y*gw+x];if(!v)continue;let mx=true;for(let dy=-sp;dy<=sp&&mx;dy+=1)for(let dx=-sp;dx<=sp;dx+=1)if(sc[(y+dy)*gw+x+dx]>v){mx=false;break;}
    if(!mx)continue;let ext=0;for(let d=1;d<12;d++){if(sc[y*gw+Math.min(gw-1,x+d)]>0||sc[Math.min(gh-1,y+d)*gw+x]>0)ext=d;else break;}
    const p=ph.toXY(x*S,y*S);if(avoid(p.x,p.y))continue;out.push({x:p.x,y:p.y,r:Math.min(4.5,Math.max(1.8,ext*S*ph.mpp*0.9)),dark:lum[y*gw+x]<55});if(out.length>1400)return out;}
  return out;}

// ===== oggetti 3D veri (three.js): alberi con chiome tonde e ombreggiate, barriere di gomme impilate =====
// Se three.js non si carica o dà errore, restano gli alberi e le gomme "a blocchi" di prima.
async function g3ThreeLib(){if(window.__THREE)return window.__THREE;for(const u of['https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js','https://unpkg.com/three@0.170.0/build/three.module.min.js']){try{const T=await import(u);if(T&&T.WebGLRenderer){window.__THREE=T;return T;}}catch(e){}}return null;}

function g3ThreeFallback(on){const m=G3.map;if(!m)return;['env_crown','env_trunk','m_tyre'].forEach(id=>{try{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',on?'visible':'none');}catch(e){}});}

async function g3Three(map){const T=await g3ThreeLib();if(!T||G3.map!==map)return;const M=P3.M;if(!M)return;
  const L={id:'g3three',type:'custom',renderingMode:'3d',dead:false,
    onAdd(m,gl){this.scene=new T.Scene();this.cam=new T.Camera();this.r=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});this.r.autoClear=false;
      this.hemi=new T.HemisphereLight(0xdfeaff,0x3a4a2a,1.1);this.sun=new T.DirectionalLight(0xfff4e0,1.6);this.scene.add(this.hemi,this.sun,this.sun.target);
      const rnd=(()=>{let s=11;return()=>{s=(s*16807)%2147483647;return s/2147483647;};})();
      // chioma: icosaedro "bitorzoluto" con colori diversi sui vertici, come una vera chioma vista da vicino
      const crown=new T.IcosahedronGeometry(1,2),pa=crown.attributes.position,col=[];for(let i=0;i<pa.count;i++){const v=new T.Vector3().fromBufferAttribute(pa,i),k=1+(rnd()-0.5)*0.28;v.multiplyScalar(k);pa.setXYZ(i,v.x,v.y,v.z);const sh=0.75+0.25*(v.z+1)/2+(rnd()-0.5)*0.12;col.push(sh,sh,sh);}
      crown.setAttribute('color',new T.Float32BufferAttribute(col,3));crown.computeVertexNormals();
      const cone=new T.ConeGeometry(1,1,10,3);cone.rotateX(Math.PI/2);cone.translate(0,0,0.5);const trunk=new T.CylinderGeometry(0.6,1,1,7);trunk.rotateX(Math.PI/2);trunk.translate(0,0,0.5);
      const tyre=new T.TorusGeometry(0.28,0.1,6,14);const tyreIn=new T.CylinderGeometry(0.2,0.2,0.18,10);tyreIn.rotateX(Math.PI/2);
      const leaf=new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,metalness:0}),bark=new T.MeshStandardMaterial({color:0x5a4330,roughness:1}),rub=new T.MeshStandardMaterial({color:0x1a1a1c,roughness:0.75}),dark=new T.MeshStandardMaterial({color:0x0c0c0d,roughness:1});
      this.G={crown,cone,trunk,tyre,tyreIn,leaf,bark,rub,dark};this.meshes=[];
      // luce del sole con ombre vere (alberi e gomme fanno ombra sull'asfalto)
      try{this.r.shadowMap.enabled=true;this.r.shadowMap.type=T.PCFSoftShadowMap;this.sun.castShadow=true;const big=Math.min(screen.width,screen.height)>700;this.sun.shadow.mapSize.set(big?2048:1024,big?2048:1024);this.r.shadowMap.autoUpdate=false;this.r.shadowMap.type=big?T.PCFSoftShadowMap:T.PCFShadowMap;this.sun.shadow.bias=-0.0004;this.sun.shadow.normalBias=0.04;this.sun.shadow.radius=3;}catch(e){}
      // trame procedurali dell'asfalto: colore, rugosità e rilievo (normal map) da un rumore a più scale
      const N=512,cv=document.createElement('canvas');cv.width=cv.height=N;const g=cv.getContext('2d'),img=g.createImageData(N,N),H=new Float32Array(N*N);
      for(let o=0;o<4;o++){const cell=[64,16,4,1][o],amp=[0.35,0.3,0.2,0.15][o],gw=Math.ceil(N/cell)+1,gr=new Float32Array(gw*gw).map(()=>rnd());
        for(let y=0;y<N;y++)for(let x=0;x<N;x++){const fx=x/cell,fy=y/cell,x0=Math.floor(fx),y0=Math.floor(fy),tx=fx-x0,ty=fy-y0,sx=tx*tx*(3-2*tx),sy=ty*ty*(3-2*ty),
          v=(a,b)=>gr[((b%(gw-1))*gw+(a%(gw-1)))],h=(v(x0,y0)*(1-sx)+v(x0+1,y0)*sx)*(1-sy)+(v(x0,y0+1)*(1-sx)+v(x0+1,y0+1)*sx)*sy;H[y*N+x]+=h*amp;}}
      for(let i=0;i<N*N;i++){const h=H[i],c=Math.round(62+h*34+(rnd()<0.035?28:0));img.data[i*4]=c;img.data[i*4+1]=c+1;img.data[i*4+2]=c+4;img.data[i*4+3]=255;}
      g.putImageData(img,0,0);const acol=new T.CanvasTexture(cv);acol.colorSpace=T.SRGBColorSpace;
      const cn=document.createElement('canvas');cn.width=cn.height=N;const gn=cn.getContext('2d'),im2=gn.createImageData(N,N);
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,dx=(H[y*N+(x+1)%N]-H[y*N+(x-1+N)%N])*6,dy=(H[((y+1)%N)*N+x]-H[((y-1+N)%N)*N+x])*6,l=Math.hypot(dx,dy,1);
        im2.data[i*4]=128+127*(-dx/l);im2.data[i*4+1]=128+127*(-dy/l);im2.data[i*4+2]=128+127*(1/l);im2.data[i*4+3]=255;}
      gn.putImageData(im2,0,0);const nor=new T.CanvasTexture(cn);[acol,nor].forEach(t=>{t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;});
      this.asphM=new T.MeshStandardMaterial({map:acol,normalMap:nor,normalScale:new T.Vector2(0.6,0.6),side:T.DoubleSide,roughness:0.92,metalness:0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
      this.rubM=new T.MeshStandardMaterial({color:0x0e0f11,roughness:0.85,transparent:true,side:T.DoubleSide,opacity:0.32,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
      this.lineM=new T.MeshStandardMaterial({side:T.DoubleSide,color:0xe2dfd8,roughness:0.7,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
      this.kerbM=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:0.55,metalness:0});
      // cielo per i riflessi dell'asfalto bagnato
      // i kart del giro virtuale, uno per famiglia di categoria (forme curve: vedi g3KartBuild)
      try{const F={kz:{body:0xd7192a,body2:0xf4f4f2,plate:0xf2d300,suit:0x1d3f8f,suit2:0xf2f2f2,hel:0xf4f4f2,wheel:0xd7192a,kz:true,rad:1.15,eng:1.1,num:7},
          ok:{body:0x1565c0,body2:0xf4f4f2,plate:0xf4f4f2,suit:0x202326,suit2:0xffd60a,hel:0xffd60a,wheel:0x1a1a1c,rad:1,eng:1,num:12},
          jr:{body:0x1f9d55,body2:0xf4f4f2,plate:0xf4f4f2,suit:0x2a2d6e,suit2:0xf2f2f2,hel:0xf4f4f2,wheel:0x1f9d55,rad:1,eng:0.95,p:0.88,num:23},
          mini:{s:0.84,body:0xf2b705,body2:0xf4f4f2,plate:0xf4f4f2,suit:0xc8102e,suit2:0xf2f2f2,hel:0x30a0ff,wheel:0x1a1a1c,rad:0.7,eng:0.75,p:0.8,rw:0.15,num:5},
          u10:{s:0.8,body:0xff7a1a,body2:0xf4f4f2,plate:0xf4f4f2,suit:0x1d3f8f,suit2:0xff7a1a,hel:0xf4f4f2,wheel:0x1a1a1c,rad:0.65,eng:0.7,p:0.74,rw:0.15,num:9}};
        // i kart si costruiscono solo quando servono (uno per categoria), non tutti all'avvio
        this.kartCfg=F;this.karts={};this.kartG=null;}catch(e){console.warn('kart 3D',e);this.karts=null;}
      this.envWant=['#5d86c4','#dfe8f2','#6f7563']; // cielo riflesso di partenza (poi cambia con l'ora: vedi envSet)
    },
    // pista vera in 3D: nastro d'asfalto che segue il terreno, gommatura, righe bianche e cordoli con il profilo bombato
    track(M,rib,ev){if(this.trackG){this.trackG.forEach(x=>{this.scene.remove(x);x.geometry.dispose();});}this.trackG=[];if(!rib||rib.photo)return;
      const P=rib.pts,n=P.length,last=rib.closed?n:n-1,Z0=P.map(p=>ev(p.x,p.y)),Z=new Array(n),evz=(x,y)=>{const v=ev(x,y);return v==null?0:v;};
      {const ok=Z0.map((v,i)=>v==null?-1:i).filter(i=>i>=0);if(!ok.length)for(let i=0;i<n;i++)Z[i]=0.04;else for(let i=0;i<n;i++){if(Z0[i]!=null){Z[i]=Z0[i]+0.04;continue;}
        let a=-1,b=-1;for(let d=1;d<n;d++){const ia=rib.closed?(i-d+n)%n:i-d,ib=rib.closed?(i+d)%n:i+d;if(a<0&&ia>=0&&Z0[ia]!=null)a=ia;if(b<0&&ib<n&&Z0[ib]!=null)b=ib;if(a>=0&&b>=0)break;}
        Z[i]=(a>=0&&b>=0?(Z0[a]+Z0[b])/2:(Z0[a>=0?a:b]??0))+0.04;}}let S=[0];for(let k=1;k<n;k++)S[k]=S[k-1]+Math.hypot(P[k].x-P[k-1].x,P[k].y-P[k-1].y);
      const strip=(o0,o1,dz,mat,uvAcross)=>{const pos=[],uv=[],idx=[];for(let k=0;k<=last;k++){const q=P[k%n],s0=k===n?S[n-1]+Math.hypot(P[0].x-P[n-1].x,P[0].y-P[n-1].y):S[k%n],a=o0(k%n),b=o1(k%n);
          pos.push(q.x+q.nx*a,q.y+q.ny*a,Z[k%n]+dz,q.x+q.nx*b,q.y+q.ny*b,Z[k%n]+dz);uv.push(0,s0/uvAcross,(b-a)/uvAcross,s0/uvAcross);if(k<last){const j=k*2;idx.push(j,j+2,j+1,j+1,j+2,j+3);}}
        const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(pos,3));G.setAttribute('uv',new T.Float32BufferAttribute(uv,2));G.setIndex(idx);G.computeVertexNormals();
        const m=new T.Mesh(G,mat);m.receiveShadow=true;m.frustumCulled=false;this.scene.add(m);this.trackG.push(m);return m;};
      strip(k=>-P[k].hw,k=>P[k].hw,0,this.asphM,6).userData.an='lay';
      (rib.pits||[]).forEach(pt=>{const A=pt.pts,m=A.length;if(m<2)return;const z=A.map(p=>evz(p.x,p.y)+0.03),pos=[],uv=[],idx=[];let s0=0;
        for(let i=0;i<m;i++){if(i)s0+=Math.hypot(A[i].x-A[i-1].x,A[i].y-A[i-1].y);const q=A[i];pos.push(q.x-q.nx*3,q.y-q.ny*3,z[i],q.x+q.nx*3,q.y+q.ny*3,z[i]);uv.push(0,s0/6,1,s0/6);if(i<m-1){const j=i*2;idx.push(j,j+2,j+1,j+1,j+2,j+3);}}
        const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(pos,3));G.setAttribute('uv',new T.Float32BufferAttribute(uv,2));G.setIndex(idx);G.computeVertexNormals();const me=new T.Mesh(G,this.asphM);me.userData.an='pit';me.receiveShadow=true;me.frustumCulled=false;this.scene.add(me);this.trackG.push(me);});
      strip(k=>P[k].ro-1.1,k=>P[k].ro+1.1,0.005,this.rubM,6).userData.an='lay';
      strip(k=>P[k].hw-0.45,k=>P[k].hw-0.22,0.008,this.lineM,1).userData.an='lay';strip(k=>-P[k].hw+0.22,k=>-P[k].hw+0.45,0.008,this.lineM,1).userData.an='lay';
      // cordoli: 3 pezzi da 1 m per segmento, profilo bombato (alto) o piatto (basso), rosso mattone e bianco sporco
      const pos=[],colr=[],idx=[],R=[0.66,0.21,0.18],W=[0.85,0.84,0.8];
      (rib.kerbs||[]).forEach(({k,side,kind})=>{const q0=P[k],q1=P[(k+1)%n];if(!q1)return;const prof=kind==='alto'?[[-0.05,0],[0.05,0.05],[0.35,0.11],[0.7,0.13],[0.95,0.06],[1.0,0]]:[[-0.05,0],[0.08,0.025],[1.4,0.03],[1.5,0]];
        for(let u=0;u<3;u++){const t0=u/3,t1=(u+1)/3,c=(k*3+u)%2?W:R,base=pos.length/3;
          [t0,t1].forEach(t=>{const x=q0.x+(q1.x-q0.x)*t,y=q0.y+(q1.y-q0.y)*t,nx=q0.nx+(q1.nx-q0.nx)*t,ny=q0.ny+(q1.ny-q0.ny)*t,hw=q0.hw+(q1.hw-q0.hw)*t,z=Z[k]+(Z[(k+1)%n]-Z[k])*t;
            prof.forEach(([o,h])=>{const off=side*(hw+o);pos.push(x+nx*off,y+ny*off,z+h);colr.push(...c);});});
          const m=prof.length;for(let j=0;j<m-1;j++){const a=base+j,b=base+j+1,c2=base+m+j,d=base+m+j+1;if(side>0)idx.push(a,c2,b,b,c2,d);else idx.push(a,b,c2,b,d,c2);}}});
      if(pos.length){const G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(pos,3));G.setAttribute('color',new T.Float32BufferAttribute(colr,3));G.setIndex(idx);G.computeVertexNormals();
        const m=new T.Mesh(G,this.kerbM);m.userData.an='kerb';m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;this.scene.add(m);this.trackG.push(m);}
      // ombre: la "telecamera" del sole copre tutta la pista
      try{let mx=0;P.forEach(p=>{mx=Math.max(mx,Math.abs(p.x),Math.abs(p.y));});const c=this.sun.shadow.camera,e=mx+40;c.left=-e;c.right=e;c.top=e;c.bottom=-e;c.near=1;c.far=2000;c.updateProjectionMatrix();}catch(e){}
      // la pista si disegna sempre sopra il terreno: il rilievo della mappa cambia dettaglio con lo zoom (anche a tutto schermo)
      // e coprirebbe a tratti l'asfalto. Prima l'asfalto, poi linee e cordoli (che vi poggiano sopra); gommatura, kart e alberi col loro ordine normale
      [this.asphM,this.kerbM].forEach(mt=>{if(mt&&mt.depthFunc!==T.AlwaysDepth){mt.depthFunc=T.AlwaysDepth;mt.needsUpdate=true;}});
      this.trackG.forEach(m=>{m.renderOrder=m.material===this.asphM?-4:m.material===this.kerbM?-2:-3;});
      // animazione "cantiere" (come il palazzo che sale piano per piano): la prima volta che si apre questa pista l'asfalto
      // viene posato lungo il giro con un kart davanti, poi cordoli, alberi e barriere; i numeri contano i metri posati
      try{const lenM=S[n-1]+(rib.closed?Math.hypot(P[0].x-P[n-1].x,P[0].y-P[n-1].y):0);let kM=0;(rib.kerbs||[]).forEach(({k})=>{const a=P[k],b=P[(k+1)%n];if(a&&b)kM+=Math.hypot(b.x-a.x,b.y-a.y);});
        this.anInfo={lenM,kM,P,n,closed:rib.closed};G3.anDone=G3.anDone||{};const key=CUR&&CUR.id;
        if(!this.A&&key&&!G3.anDone[key]&&!matchMedia('(prefers-reduced-motion: reduce)').matches){G3.anDone[key]=1;const M2=P3.M;
          this.A={t0:null,D1:Math.max(3200,Math.min(5600,lenM*4.2)),rev:(p3Dir(CUR)==='cw')===!!(M2&&M2.ccw),touched:false};}}catch(e){this.A=null;}
      this.trackOn=true;},
    animStep(){const A=this.A;if(!A||A.done||!this.anInfo)return;const m=G3.map;if(!m)return;
      if(A.t0==null){if(this.trackOn&&m.getZoom()>=15.2&&!G3.tour)this.animStart();else{this.animApply(0,0,0);return;}}
      const t=performance.now()-A.t0,D=A.D1,cl=x=>Math.max(0,Math.min(1,x)),fl=cl(t/D),el=(1-Math.cos(fl*Math.PI))/2,fk=cl((t-600)/D),fg=cl((t-D*0.5)/2200),fp=cl((t-D)/700);
      this.animApply(el,fk,fg,fp);
      // il kart davanti alla stesa d'asfalto, come il camion che attraversa lo schermo
      const I=this.anInfo,n=I.n;if(!G3.tour&&fl<1){const u=(A.rev?1-el:el)*(n-1),i=Math.floor(u),f=u-i,a=I.P[i],b=I.P[Math.min(n-1,i+1)];
        if(a&&b){const x=a.x+(b.x-a.x)*f,y=a.y+(b.y-a.y)*f,dx=(b.x-a.x)*(A.rev?-1:1),dy=(b.y-a.y)*(A.rev?-1:1),hd=(Math.atan2(dx,dy)*180/Math.PI+360)%360;
          A.kh=A.kh==null?hd:(A.kh+((hd-A.kh+540)%360-180)*0.25+360)%360;try{this.kart(true,x,y,A.kh,0,t/40,0);}catch(e){}}}
      else if(!G3.tour&&!A.kOff){A.kOff=1;try{this.kart(false);}catch(e){}}
      const ov=A.ov;if(ov){const f=v=>Math.round(v).toLocaleString(window.TC_LOC||'it-IT');ov.querySelector('[data-k=m]').textContent=f(I.lenM*el);ov.querySelector('[data-k=k]').textContent=f(I.kM*fk);ov.querySelector('[data-k=t]').textContent=f(A.nT*fg);
        if(t>D+2600&&!A.ovOut){A.ovOut=1;ov.style.opacity='0';ov.style.transform='translateY(10px)';setTimeout(()=>ov.remove(),700);}}
      if((A.fr=(A.fr||0)+1)%3===0){try{this.r.shadowMap.needsUpdate=true;}catch(e){}}
      if(t>D+2800){A.done=true;this.trackG.forEach(x=>x.geometry.setDrawRange(0,Infinity));this.meshes.forEach(x=>{if(x.userData.n!=null)x.count=x.userData.n;});try{this.r.shadowMap.needsUpdate=true;}catch(e){}this.animEnd();}
      m.triggerRepaint();},
    animApply(el,fk,fg,fp){const A=this.A;this.trackG.forEach(x=>{const g=x.geometry,N=g.index?g.index.count:0,u=x.userData.an;const f=u==='lay'?el:u==='kerb'?fk:u==='pit'?(fp||0):1;
        const c=Math.floor(N*f/6)*6;if(A.rev&&u!=='pit')g.setDrawRange(N-c,c);else g.setDrawRange(0,c);});
      this.meshes.forEach(x=>{if(x.userData.n!=null)x.count=Math.floor(x.userData.n*fg);});},
    animStart(){const A=this.A,m=G3.map;A.t0=performance.now();A.nT=((this.data&&this.data.trees)||[]).length+((this.data&&this.data.tyres)||[]).length;
      const cv=m.getCanvas(),tch=()=>{A.touched=true;};['pointerdown','wheel','touchstart'].forEach(e=>cv.addEventListener(e,tch,{once:true,passive:true}));
      const wrap=document.querySelector('.p3wrap.g3');if(wrap){if(!document.getElementById('g3bcss')){const st=document.createElement('style');st.id='g3bcss';
          st.textContent='.g3build{position:absolute;left:12px;bottom:58px;z-index:6;display:flex;gap:18px;padding:12px 16px;border-radius:14px;background:rgba(10,11,13,.58);color:#fff;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);pointer-events:none;opacity:0;transform:translateY(10px);transition:opacity .6s,transform .6s;font-family:var(--ff,system-ui)}.g3build.on{opacity:1;transform:none}.g3build b{color:#fff!important;display:block;font:600 clamp(22px,3vw,30px)/1 var(--ff,system-ui);letter-spacing:-.03em;font-variant-numeric:tabular-nums}.g3build span{display:block;margin-top:5px;font:400 11.5px/1.25 var(--ff,system-ui);color:rgba(255,255,255,.72);max-width:12ch}@media(max-width:560px){.g3build{gap:12px;padding:10px 12px;bottom:54px}.g3build b{font-size:20px}}';document.head.appendChild(st);}
        const EN=window.TC_LANG==='en',ov=document.createElement('div');ov.className='g3build';ov.setAttribute('translate','no');
        ov.innerHTML=`<div><b data-k="m">0</b><span>${EN?'m of asphalt laid':'m d\'asfalto posati'}</span></div><div><b data-k="k">0</b><span>${EN?'m of kerbs':'m di cordoli'}</span></div><div><b data-k="t">0</b><span>${EN?'trees and barriers':'alberi e barriere'}</span></div>`;
        wrap.appendChild(ov);A.ov=ov;requestAnimationFrame(()=>ov.classList.add('on'));}
      // la camera gira piano intorno alla pista mentre si costruisce
      try{if(!m.isMoving())m.easeTo({bearing:m.getBearing()+55,duration:A.D1+2400,easing:x=>x,essential:true});}catch(e){}},
    // alla fine la camera "entra" in pista: scende bassa sul rettilineo, poi torna alla vista d'insieme
    animEnd(){const A=this.A,m=G3.map,M=P3.M,I=this.anInfo;if(!m||!M||!I||A.touched||G3.tour||G3.sel!=null)return;
      try{const i0=A.rev?I.n-1:0,a=I.P[i0],b=I.P[A.rev?I.n-6:5]||a,hd=(Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI+360)%360,L0=Math.hypot(b.x-a.x,b.y-a.y)||1,c=g3LL(M,{x:a.x+(b.x-a.x)/L0*22,y:a.y+(b.y-a.y)/L0*22});
        m.flyTo({center:c,zoom:18.5,pitch:72,bearing:hd,duration:3200,curve:1.3,essential:true});
        m.once('moveend',()=>{setTimeout(()=>{if(G3.map===m&&!A.touched&&!G3.tour&&G3.sel==null)g3Overview();},1500);});}catch(e){}},
    kart(on,x,y,hd,steer,spin,roll,cat){if(this.karts){const f=g3KartFam(cat);
        if(on&&!this.karts[f]&&this.kartCfg){try{const r=g3KartBuild(window.__THREE,this.kartCfg[f]);this.scene.add(r.K);this.karts[f]=r;}catch(e){console.warn('kart 3D',e);this.karts[f]=null;}}
        Object.entries(this.karts).forEach(([k,v])=>{if(!v)return;v.K.visible=false;if(k===f){this.kartG=v.K;this.kW=v.W;this.kSW=v.SW;this.kD=v.D;}});if(on&&!this.karts[f])return false;}
      const K=this.kartG;if(!K)return !on;K.visible=!!on;if(!on)return true;let z=null;try{const v=this.raw?this.raw(x,y):null;if(v!=null)z=v-this.e0;}catch(e){}
      z=z==null?(this.kz||0):(this.kz==null||Math.abs(z-this.kz)>3?z:this.kz+(z-this.kz)*0.25);this.kz=z;
      K.position.set(x,y,z+0.04);K.rotation.set(0,(roll||0),-hd*Math.PI/180,'ZXY');if(this.kSW)this.kSW.rotation.z=-steer*3;if(this.kD)this.kD.rotation.y=Math.max(-0.12,Math.min(0.12,-steer*0.35));if(this.kW){this.kW[0].rotation.z=-steer;this.kW[1].rotation.z=-steer;this.kW.forEach(w=>{w.children.forEach(c=>c.rotation.x=spin);});}return true;},
    // pista bagnata in modo graduale (0 = asciutta, 1 = velo d'acqua): l'asfalto si scurisce, diventa lucido e riflette il cielo,
    // la grana si "riempie" d'acqua; anche cordoli e righe si fanno lucidi. Solo valori del materiale: niente ricompilazione degli shader
    wet(f){if(!this.asphM)return;f=typeof f==='number'?Math.max(0,Math.min(1,f)):(f?1:0);if(this.wf!=null&&Math.abs(this.wf-f)<0.004)return;this.wf=f;
      const A=this.asphM;A.roughness=0.92-0.64*f;A.envMapIntensity=1-0.3*f;A.color.setScalar(1-0.5*f);if(A.normalScale)A.normalScale.set(0.6-0.38*f,0.6-0.38*f);
      if(this.kerbM){this.kerbM.roughness=0.55-0.35*f;this.kerbM.envMapIntensity=1+0.3*f;}if(this.lineM){this.lineM.roughness=0.7-0.45*f;}if(this.rubM){this.rubM.opacity=0.32-0.14*f;}},
    // cielo riflesso dall'asfalto bagnato: cambia con l'ora (azzurro, tramonto, notte), così di notte la pista non riflette un cielo di giorno
    envSet(top,hor,gnd){const k=[top,hor,gnd].join();if(this.envK===k)return;this.envK=k;this.envWant=[top,hor,gnd];},
    envMake(){const w=this.envWant;this.envWant=null;if(!w)return;try{const ce=document.createElement('canvas');ce.width=256;ce.height=128;const ge=ce.getContext('2d'),gg=ge.createLinearGradient(0,0,0,128);
        gg.addColorStop(0,w[0]);gg.addColorStop(0.46,w[1]);gg.addColorStop(0.52,w[2]);gg.addColorStop(1,'#202418');ge.fillStyle=gg;ge.fillRect(0,0,256,128);
        const et=new T.CanvasTexture(ce);et.mapping=T.EquirectangularReflectionMapping;et.colorSpace=T.SRGBColorSpace;const pm=new T.PMREMGenerator(this.r),rt=pm.fromEquirectangular(et);pm.dispose();et.dispose();
        if(this.envRT)this.envRT.dispose();this.envRT=rt;this.scene.environment=rt.texture;
        // da three r163 la forza dei riflessi (envMapIntensity) vale solo se la mappa è sul materiale: la mettiamo su asfalto, cordoli e righe
        [this.asphM,this.kerbM,this.lineM].forEach(mt=>{if(mt){const had=!!mt.envMap;mt.envMap=rt.texture;if(!had)mt.needsUpdate=true;}});}catch(e){}},
    build(M,trees,tyres){const T2=T,G=this.G;this.meshes.forEach(x=>{this.scene.remove(x);});this.meshes=[];const kx=111320*Math.cos(M.lat0*Math.PI/180),ky=110540;
      // quota del terreno: se una tessera del rilievo non è ancora arrivata la quota manca (non zero!), e si ricostruisce quando arriva
      const raw=(x,y)=>{try{const v=G3.map.queryTerrainElevation([M.lon0+x/kx,M.lat0+y/ky]);return v==null||!isFinite(v)?null:v;}catch(e){return null;}};
      let e0=raw(0,0);if(e0==null){const v=((G3.rib&&G3.rib.pts)||[]).filter((_,i)=>i%5===0).map(p=>raw(p.x,p.y)).filter(v=>v!=null).sort((a,b)=>a-b);e0=v.length?v[v.length>>1]:0;}
      this.miss=0;const ev0=(x,y)=>{const v=raw(x,y);if(v==null){this.miss++;return null;}return v;};
      // come nell'esempio ufficiale MapLibre: l'origine sta alla quota del terreno, ogni oggetto alla sua quota meno quella dell'origine
      this.e0=e0;this.raw=raw;this.mc=maplibregl.MercatorCoordinate.fromLngLat([M.lon0,M.lat0],e0);this.s=this.mc.meterInMercatorCoordinateUnits();this.M=M;const ev=(x,y)=>{const v=ev0(x,y);return v==null?null:v-e0;};const evz=(x,y)=>{const v=ev(x,y);return v==null?0:v;};
      const leafy=trees.filter(t=>!t.conif),conif=trees.filter(t=>t.conif),mk=(geo,mat,n)=>{const m=new T2.InstancedMesh(geo,mat,Math.max(1,n));m.count=n;m.userData.n=n;m.frustumCulled=false;this.scene.add(m);this.meshes.push(m);return m;};
      const c1=mk(G.crown,G.leaf,leafy.length*2),c2=mk(G.cone,G.leaf,conif.length*2),tr=mk(G.trunk,G.bark,trees.length),ty=mk(G.tyre,G.rub,tyres.length*3),ti=mk(G.tyreIn,G.dark,tyres.length*3);
      const o=new T2.Object3D(),C=new T2.Color();let a=0,b=0;
      const pal=[[0.2,0.3,0.17],[0.24,0.33,0.19],[0.18,0.27,0.16],[0.27,0.35,0.21],[0.25,0.31,0.18]],cpal=[[0.14,0.22,0.15],[0.16,0.25,0.17],[0.13,0.2,0.14]];
      const put=(m,i,x,y,z,sx,sy,sz,rz)=>{o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.set(0,0,rz||0);o.updateMatrix();m.setMatrixAt(i,o.matrix);};
      this.items=[];
      leafy.forEach((t,i)=>{const z=evz(t.x,t.y),p=pal[i%pal.length],r=t.r,h=t.h;C.setRGB(p[0],p[1],p[2]);
        put(c1,a,t.x,t.y,z+h*0.62,r,r,h*0.36,i);c1.setColorAt(a++,C);put(c1,a,t.x+r*0.25,t.y-r*0.2,z+h*0.8,r*0.72,r*0.72,h*0.26,i*2);C.setRGB(p[0]*1.15,p[1]*1.12,p[2]*1.1);c1.setColorAt(a++,C);
        put(tr,b++,t.x,t.y,z,Math.max(0.18,r*0.09),Math.max(0.18,r*0.09),h*0.55);});
      let c=0;conif.forEach((t,i)=>{const z=evz(t.x,t.y),p=cpal[i%cpal.length],r=t.r,h=t.h;C.setRGB(p[0],p[1],p[2]);put(c2,c,t.x,t.y,z+h*0.18,r,r,h*0.55,i);c2.setColorAt(c++,C);put(c2,c,t.x,t.y,z+h*0.5,r*0.7,r*0.7,h*0.5,i);c2.setColorAt(c++,C);put(tr,b++,t.x,t.y,z,0.2,0.2,h*0.3);});
      let d=0;tyres.forEach(q=>{const z=evz(q.x,q.y);for(let k=0;k<3;k++){put(ty,d,q.x,q.y,z+0.1+k*0.2,1,1,1,0);put(ti,d,q.x,q.y,z+0.1+k*0.2,1,1,1,0);d++;}});
      [c1,c2,tr,ty,ti].forEach(m=>{m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.castShadow=true;});
      try{this.track(M,G3.rib,ev);}catch(e){this.trackOn=false;console.warn('[3D] pista',e&&e.message);}
      this.data={trees,tyres};try{this.r.shadowMap.needsUpdate=true;}catch(e){}},
    // luce del sole che cambia piano con l'ora: posizione, colore (bianco a mezzogiorno, arancio al tramonto) e forza (meno con le nuvole)
    light(st,force){if(!this.sun)return;const el=Math.max(-10,st.sun.el),az=st.sun.az*Math.PI/180,e=Math.max(0.05,el)*Math.PI/180;this.sun.position.set(Math.sin(az)*Math.cos(e)*600,Math.cos(az)*Math.cos(e)*600,Math.sin(e)*600);this.sun.target.position.set(0,0,0);
      const ov=g3Ov(st.p),K=k=>g3Key(k,el);
      try{this.wet(p3WetF(st.p));const cs=el>3;
        // ombre: si ridisegnano solo se il sole si è spostato di almeno mezzo grado (nel timelapse non a ogni fotogramma: più fluido sui telefoni)
        const sk=this.shK;if(force||!sk||sk.cs!==cs||Math.abs(sk.az-st.sun.az)>0.5||Math.abs(sk.el-el)>0.5){this.shK={cs,az:st.sun.az,el};this.sun.castShadow=cs;this.r.shadowMap.needsUpdate=true;}}catch(e){}
      this.sun.intensity=K([[-10,0.05],[-4,0.3],[2,0.7],[10,1.5],[20,1.7]])*(1-0.6*ov);this.sun.color.set(K([[0,'#ff9a5c'],[4,'#ffa36b'],[15,'#fff3df']]));
      this.hemi.intensity=K([[-10,0.22],[-4,0.45],[4,0.75],[12,1.0]]);this.hemi.color.set(K([[-8,'#5a6c99'],[0,'#ffc9a0'],[12,'#dfeaff']]));
      // cielo riflesso: a gradini di 3° di sole, così non si rigenera a ogni fotogramma
      // sotto la pioggia le nuvole sono scure: il riflesso sull'acqua si scurisce (l'asfalto bagnato si legge scuro e lucido, non argentato)
      try{const q=g3SkyPal(Math.round(el/3)*3,Math.round(ov*4)/4),rk=Math.round(Math.min(1,(st.p.pr||0)/0.1)*4)/4*0.85,gd=g3Mix('#0e110c','#6f7563',Math.max(0,Math.min(1,(el+6)/16)));
        this.envSet(g3Mix(q[0],'#3a4352',rk),g3Mix(q[1],'#646b75',rk),g3Mix(gd,'#2a2e28',rk));}catch(e){}},
    render(gl,args){if(this.dead||!this.mc)return;try{if(G3.map&&G3.map.getZoom()<14)return;const mm=args&&args.defaultProjectionData?args.defaultProjectionData.mainMatrix:args;
        // matrici riusate a ogni fotogramma (niente oggetti nuovi 60 volte al secondo: meno pause del garbage collector sui telefoni)
        const X=this.mx||(this.mx={P:new T.Matrix4(),L:new T.Matrix4(),v:new T.Vector3()}),P=X.P.fromArray(mm);
        const Lm=X.L.makeTranslation(this.mc.x,this.mc.y,this.mc.z).scale(X.v.set(this.s,-this.s,this.s));this.cam.projectionMatrix.copy(P.multiply(Lm));
        this.r.resetState();const cv=gl.canvas;if(this.cw!==cv.width||this.ch!==cv.height){this.cw=cv.width;this.ch=cv.height;this.r.setPixelRatio(1);this.r.setSize(cv.width,cv.height,false);}
        if(this.envWant){this.envMake();this.r.resetState();}try{if(this.A&&!this.A.done)this.animStep();}catch(e){console.warn('[3D] cantiere',e&&e.message);if(this.A){this.A.done=true;this.trackG.forEach(x=>x.geometry.setDrawRange(0,Infinity));this.meshes.forEach(x=>{if(x.userData.n!=null)x.count=x.userData.n;});}}this.r.render(this.scene,this.cam);}
      catch(e){this.dead=true;console.warn('[3D] three',e&&e.message);setTimeout(()=>{try{G3.map.removeLayer('g3three');}catch(_){}g3ThreeFallback(true);},0);}}};
  try{map.addLayer(L,'m_kerb');}catch(e){try{map.addLayer(L);}catch(_){return;}}
  G3.three=L;g3ThreeFallback(false);g3ThreeData();}

function g3ThreeData(){const L=G3.three,M=P3.M;if(!L||L.dead||!L.G||!M||!G3.map)return;try{L.build(M,M.trees||[],G3.tyreXY||[]);const st=p3State();if(st)L.light(st);g3ThreeTrackVis();G3.map.triggerRepaint();}catch(e){L.dead=true;g3ThreeFallback(true);g3ThreeTrackVis();}}

// pista disegnata da three.js solo nella vista "Reale" del modello; nelle colorazioni (asfalto, vento…) e nella foto vera resta quella di MapLibre
function g3ThreeTrackVis(){const m=G3.map,L=G3.three;if(!m)return;const on=!!(L&&!L.dead&&L.trackOn&&P3.mode==='real'&&!g3Photo(P3.M));
  try{(L&&L.trackG||[]).forEach(x=>x.visible=on);}catch(e){}['m_asph','m_edge','m_kerb','m_rub'].forEach(id=>{try{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',on?'none':'visible');}catch(e){}});}

async function g3Env(M){const m=G3.map;if(!m||M.env)return;M.env=1;const kx=111320*Math.cos(M.lat0*Math.PI/180),ky=110540,pad=180;
  const s=M.lat0+(M.B.y0-pad)/ky,n=M.lat0+(M.B.y1+pad)/ky,w=M.lon0+(M.B.x0-pad)/kx,e=M.lon0+(M.B.x1+pad)/kx,bb=`${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;
  let j;try{j=await overpass(`[out:json][timeout:25];(node["natural"="tree"](${bb});way["natural"~"^(wood|tree_row|scrub)$"](${bb});way["landuse"="forest"](${bb});way["barrier"~"^(fence|wall|guard_rail|retaining_wall)$"](${bb});way["building"="grandstand"](${bb});way["leisure"="grandstand"](${bb}););out geom;`,25000);}catch(err){M.env=0;return;}
  const xy=g=>({x:(g.lon-M.lon0)*kx,y:(g.lat-M.lat0)*ky}),LL=p=>[M.lon0+p.x/kx,M.lat0+p.y/ky],poly=(pts,pr)=>({type:'Feature',properties:pr,geometry:{type:'Polygon',coordinates:[pts.map(LL).concat([LL(pts[0])])]}});
  const crowns=[],trunks=[],walls=[];let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  const other=[];((CUR&&CUR.shape)||[]).forEach(l=>l.forEach(q=>other.push({x:(q[1]-M.lon0)*kx,y:(q[0]-M.lat0)*ky})));
  const nearTrack=(x,y)=>{for(let i=0;i<M.P.length;i+=2){const p=M.P[i];if((p.x-x)**2+(p.y-y)**2<11*11)return true;}for(const p of other)if((p.x-x)**2+(p.y-y)**2<9*9)return true;return false;};
  M.trees=[];const tree=(x,y,big,R0,conif)=>{if(crowns.length>3600||nearTrack(x,y))return;if(M.trees.some(t=>(t.x-x)**2+(t.y-y)**2<9))return;
    const r=R0||2+rnd()*(big?2.6:1.6),h=Math.max(5,r*(conif?3.4:2.3)+rnd()*3);M.trees.push({x,y,h,r,conif:!!conif});
    if(conif){const g=[[36,56,40],[42,62,45],[32,50,36]][Math.floor(rnd()*3)];for(let k=0;k<4;k++){const f=1-k*0.24;crowns.push(poly(g3Oct(x,y,r*f,8),{c:`rgb(${g[0]+k*5},${g[1]+k*7},${g[2]+k*4})`,b:h*(0.22+k*0.2),h:h*(0.22+k*0.2)+h*0.24}));}}
    else{const g=[[52,76,44],[60,84,50],[46,68,40],[68,88,56],[62,80,48]][Math.floor(rnd()*5)];
      crowns.push(poly(g3Oct(x,y,r*0.8,9),{c:`rgb(${g[0]-6},${g[1]-8},${g[2]-4})`,b:h*0.32,h:h*0.55}));crowns.push(poly(g3Oct(x+(rnd()-0.5)*0.6,y+(rnd()-0.5)*0.6,r,10),{c:`rgb(${g[0]},${g[1]},${g[2]})`,b:h*0.5,h:h*0.85}));
      crowns.push(poly(g3Oct(x,y,r*0.62,8),{c:`rgb(${g[0]+14},${g[1]+18},${g[2]+10})`,b:h*0.85,h}));}
    trunks.push(poly(g3Oct(x,y,Math.max(0.22,r*0.1),6),{c:'#5b4330',b:0,h:h*0.4}));};
  const inside=(pt,pg)=>{let c=false;for(let i=0,k=pg.length-1;i<pg.length;k=i++){const a=pg[i],b=pg[k];if((a.y>pt.y)!==(b.y>pt.y)&&pt.x<(b.x-a.x)*(pt.y-a.y)/(b.y-a.y)+a.x)c=!c;}return c;};
  (j.elements||[]).forEach(el=>{const t=el.tags||{};
    if(el.type==='node'){tree(xy(el).x,xy(el).y,true);return;}if(!el.geometry)return;const g=el.geometry.map(xy);
    if(t.natural==='tree_row'){for(let i=1;i<g.length;i++){const a=g[i-1],b=g[i],d=Math.hypot(b.x-a.x,b.y-a.y);for(let u=0;u<d;u+=7)tree(a.x+(b.x-a.x)*u/d,a.y+(b.y-a.y)*u/d,true);}return;}
    if(t.natural==='wood'||t.landuse==='forest'||t.natural==='scrub'){let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;g.forEach(p=>{x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);});
      const sp=t.natural==='scrub'?7:8.5;for(let y=y0;y<y1;y+=sp)for(let x=x0;x<x1;x+=sp){const q={x:x+(rnd()-0.5)*sp*0.8,y:y+(rnd()-0.5)*sp*0.8};if(inside(q,g))tree(q.x,q.y,t.natural!=='scrub');}return;}
    if(t.barrier){const hgt=t.barrier==='fence'?1.8:t.barrier==='guard_rail'?0.8:2.2,wd=t.barrier==='fence'?0.12:0.35,col=t.barrier==='fence'?'#9aa3ad':t.barrier==='guard_rail'?'#c9ced4':'#cfc8bb';
      // a pezzi da ~2 m: quelli che cadono sull'asfalto (recinzioni disegnate sopra la pista in OpenStreetMap) si saltano
      const onTrack=(x,y)=>{for(const p of M.P){const rr=(p.w||9)/2+0.8;if((p.x-x)**2+(p.y-y)**2<rr*rr)return true;}return false;};
      for(let i=1;i<g.length;i++){const a=g[i-1],b=g[i],d=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/d*wd,ny=(b.x-a.x)/d*wd,st=Math.max(1,Math.ceil(d/2));
        for(let q=0;q<st;q++){const u0=q/st,u1=(q+1)/st,A={x:a.x+(b.x-a.x)*u0,y:a.y+(b.y-a.y)*u0},B={x:a.x+(b.x-a.x)*u1,y:a.y+(b.y-a.y)*u1};if(onTrack((A.x+B.x)/2,(A.y+B.y)/2))continue;
          walls.push(poly([{x:A.x+nx,y:A.y+ny},{x:B.x+nx,y:B.y+ny},{x:B.x-nx,y:B.y-ny},{x:A.x-nx,y:A.y-ny}],{c:col,b:0,h:hgt}));}}return;}
    if(t.building==='grandstand'||t.leisure==='grandstand'){if(!g.some(p=>M.P.some(q=>(q.x-p.x)**2+(q.y-p.y)**2<((q.w||9)/2)**2)))walls.push(poly(g.slice(0,-1),{c:'#d8d2c4',b:0,h:5}));}});
  // alberi presi dalla foto satellitare (dove OpenStreetMap non li ha disegnati)
  let ph=null;try{ph=await g3PhotoArea(M,140);}catch(e){ph=null;}
  if(ph){try{g3PhotoTrees(ph,(x,y)=>nearTrack(x,y)).forEach(t=>tree(t.x,t.y,true,t.r,t.dark&&rnd()<0.5));}catch(e){}G3.photoA=ph;}
  const FC=f=>({type:'FeatureCollection',features:f});try{m.getSource('env_trunk').setData(FC(trunks));m.getSource('env_crown').setData(FC(crowns));m.getSource('env_wall').setData(FC(walls));}catch(err){}
  G3.envN={trees:trunks.length,walls:walls.length};G3.shk=null;g3Update();g3ThreeData();
  // tetti del colore vero: il colore della foto sopra ogni edificio vicino alla pista
  if(ph){const roofs=()=>{try{const kx=111320*Math.cos(M.lat0*Math.PI/180),ky=110540,F=[],seen=new Set();
      const best=new Map();m.querySourceFeatures('ofm',{sourceLayer:'building'}).forEach(f=>{const gm=f.geometry;if(!gm)return;const polys=gm.type==='Polygon'?[gm.coordinates]:gm.type==='MultiPolygon'?gm.coordinates:[];
        polys.forEach((pc,j)=>{const ring=pc[0];if(!ring||ring.length<4)return;let a=0;for(let i=1;i<ring.length;i++)a+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];a=Math.abs(a);
          let cx=0,cy=0;ring.forEach(c=>{cx+=c[0];cy+=c[1];});cx/=ring.length;cy/=ring.length;const key=f.id!=null?f.id+'_'+j:cx.toFixed(5)+','+cy.toFixed(5);const o=best.get(key);if(!o||o.a<a)best.set(key,{a,f,g:{type:'Polygon',coordinates:pc},cx,cy});});});
      best.forEach(({f,g:gm,cx,cy})=>{const key=cx.toFixed(6)+','+cy.toFixed(6);if(seen.has(key))return;seen.add(key);
        const x=(cx-M.lon0)*kx,y=(cy-M.lat0)*ky,[px,py]=ph.toPx(x,y);if(px<2||py<2||px>ph.W-3||py>ph.H-3)return;let R=0,G=0,B=0,c=0;
        for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const i=((Math.round(py)+dy)*ph.W+Math.round(px)+dx)*4;R+=ph.px[i];G+=ph.px[i+1];B+=ph.px[i+2];c++;}
        const h=+((f.properties||{}).render_height||6);F.push({type:'Feature',properties:{c:`rgb(${Math.round(R/c)},${Math.round(G/c)},${Math.round(B/c)})`,b:h,h:h+0.25},geometry:gm});});
      if(F.length&&m.getSource('env_roof'))m.getSource('env_roof').setData({type:'FeatureCollection',features:F.slice(0,2500)});}catch(e){}};
    setTimeout(roofs,1200);let rt=0;m.on('moveend',()=>{if(G3.map!==m)return;clearTimeout(rt);rt=setTimeout(()=>{if(G3.map===m)roofs();},1500);});}}

function g3Update(){const m=G3.map,M=P3.M;if(!m||!M||!G3.loaded)return;const st=p3State();if(!st)return;const rev=(p3Dir(CUR)==='cw')===M.ccw;
  // ombre degli alberi sul prato, lunghe quando il sole è basso; asfalto scuro e lucido se la pista è bagnata
  try{const el=st.sun.el,k2=[Math.round(st.sun.az/3),Math.round(el),(M.trees||[]).length].join();if(G3.shk!==k2){G3.shk=k2;const F=[];
    if(el>2&&M.trees&&M.trees.length){const L=Math.min(45,1/Math.tan(el*Math.PI/180)),a=(st.sun.az+180)*Math.PI/180,dx=Math.sin(a),dy=Math.cos(a),kx=111320*Math.cos(M.lat0*Math.PI/180),LL=p=>[M.lon0+p.x/kx,M.lat0+p.y/110540];
      M.trees.forEach(t=>{const len=t.h*L,cx=t.x+dx*len*0.55,cy=t.y+dy*len*0.55,ring=[];for(let i=0;i<10;i++){const q=i/10*Math.PI*2,u=Math.cos(q)*(len*0.5+t.r),v=Math.sin(q)*t.r;ring.push(LL({x:cx+dx*u-dy*v,y:cy+dy*u+dx*v}));}ring.push(ring[0]);
        F.push({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring]}});});}
    m.getSource('m_shadow').setData({type:'FeatureCollection',features:F});}
    m.setPaintProperty('m_shadow','fill-opacity',(st.p.cc||0)>0.75?0.06:0.2);
    const wet=(st.p.film||0)>0.02||(st.p.pr||0)>0.05;m.setPaintProperty('m_asph','fill-pattern',wet?'asphwet':'asphtex');
    m.setLight({anchor:'map',position:[1.2,(st.sun.az+360)%360,Math.max(10,90-Math.max(0,el))],color:el>8?'#fff6e6':el>-4?'#ffb27a':'#6f86b8',intensity:el>0?0.55:0.25});}catch(e){}
  try{m.getSource('trk').setData(g3Feat(M,st,rev));}catch(e){}
  try{m.setPaintProperty('trk','line-opacity',P3.mode==='real'?0:0.92);m.setPaintProperty('trk-case','line-opacity',P3.mode==='real'?0:0.9);m.setPaintProperty('trk','line-opacity',P3.mode==='real'?0:0.8);}catch(e){}
  try{if(G3.three&&!G3.three.dead){G3.three.light(st);g3ThreeTrackVis();}}catch(e){}g3Sky(st);const k=JSON.stringify([rev,M.id]);if(G3.ck!==k){G3.ck=k;G3.rev=rev;G3.curves=g3Curves(M,rev);g3Marks();g3SetModel();}
  if(G3.sel!=null)g3Card(G3.sel);const lg=$('g3leg');if(lg&&P3.mode==='wet'){lg.style.display='';lg.classList.add('wetleg');lg.innerHTML=p3WetLegend(rev);if(!lg.dataset.w){lg.dataset.w=1;lg.addEventListener('click',e=>{const b=e.target.closest('[data-wsc]');if(!b)return;P3.wetSc=b.dataset.wsc;g3Update();});}}
  else if(lg){lg.classList.remove('wetleg');lg.style.display=P3.mode==='real'?'none':'';lg.innerHTML=({asph:['#4664ff,#3cc8e6,#50d278,#ffd23c,#ff7828,#dc2828','freddo','caldo'],wind:['#ff463c,#c8cdd7,#3cdc78','contro','a favore'],glare:['#5a6476 50%,#ffd60a 50%','ok','sole negli occhi'],slope:['#468cff,#c8cdd7,#ff5a3c','discesa','salita']}[P3.mode]||['#fff','','']).reduce((h,v,j)=>j?h+`<i>${v}</i>`:`<span style="background:linear-gradient(90deg,${v})"></span>`,'');}
  const tl=$('g3tl');if(tl)tl.textContent=P3.ti?`${lblTime(st.label)} · tra ${P3.ti>=4?fmt(P3.ti/4,1).replace(',0','')+' h':P3.ti*15+' min'}`:`${lblTime(st.label)} · adesso`;
  p3Info(st,rev);}

function g3Marks(){G3.markers.forEach(x=>x.remove());G3.markers=[];const M=P3.M;
  const row=$('g3curves');if(row)row.innerHTML=`<button class="g3c" data-all>🗺️ Tutta la pista</button>`+((M&&M.pits&&M.pits.length)?`<button class="g3c" data-pit>🔧 Corsia box</button>`:'')+G3.curves.map(c=>`<button class="g3c" data-c="${c.n}"><b>${c.n}</b> ${c.right?'↱ destra':'↰ sinistra'} · ${c.tipo}</button>`).join('');}

function g3Pin(c){G3.markers.forEach(x=>x.remove());G3.markers=[];if(!c||!G3.map||!P3.M)return;const el=document.createElement('div');el.className='g3m';el.innerHTML=`<b>${c.n}</b>`;
  G3.markers.push(new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat(g3LL(P3.M,P3.M.P[c.apex])).addTo(G3.map));}

function g3CurveAt(i){const M=P3.M,n=M?M.P.length:0,k=G3.rev?n-1-i:i;return G3.curves.find(c=>c.k0<=c.k1?(k>=c.k0-4&&k<=c.k1+4):(k>=c.k0-4||k<=c.k1+4));}

function g3Fly(i,curve){const m=G3.map,M=P3.M;if(!m||!M)return;g3Tour(false);G3.sel=i;const rev=(p3Dir(CUR)==='cw')===M.ccw,P=M.P;
  // la telecamera sta 35 m prima del punto, guarda nel senso di marcia (come entrare in curva)
  const back=Math.max(0,Math.min(P.length-1,rev?i+12:i-12)),hd=rev?(P[back].hd+180)%360:P[back].hd;
  m.flyTo({center:g3LL(M,P[i]),zoom:curve?19.3:19.6,pitch:70,bearing:hd,duration:2200,essential:true,curve:1.6});
  g3Card(i);g3Pin(curve?g3CurveAt(i):null);document.querySelectorAll('#g3curves .g3c').forEach(b=>b.classList.toggle('on',curve&&+b.dataset.c===(g3CurveAt(i)||{}).n));}

function g3Overview(){const m=G3.map,M=P3.M;if(!m||!M)return;g3Tour(false);G3.sel=null;g3Pin(null);$('g3card').hidden=true;const c=M.P.map(p=>g3LL(M,p));
  const b=c.reduce((a,p)=>[[Math.min(a[0][0],p[0]),Math.min(a[0][1],p[1])],[Math.max(a[1][0],p[0]),Math.max(a[1][1],p[1])]],[[180,90],[-180,-90]]);
  m.fitBounds(b,{padding:{top:70,bottom:110,left:40,right:40},pitch:55,bearing:m.getBearing()||-20,duration:1800});document.querySelectorAll('#g3curves .g3c').forEach(x=>x.classList.toggle('on',x.hasAttribute('data-all')));}

function g3Apple(ll,name,z){return `https://maps.apple.com/?ll=${ll[1].toFixed(6)},${ll[0].toFixed(6)}&q=${encodeURIComponent(name||'Pista')}&t=k&z=${z||18}`;}

function g3Card(i){const el=$('g3card'),M=P3.M,st=p3State();if(!el||!M||!st)return;const o=(P3.segInfo||[])[Math.min(i,M.P.length-2)];if(!o)return;
  const rev=(p3Dir(CUR)==='cw')===M.ccw,c=g3CurveAt(i),P=M.P,S0=g3Start(M),d0=rev?M.lenM-P[S0.i].s:P[S0.i].s,dr=rev?M.lenM-P[i].s:P[i].s,dist=M.closed?((dr-d0)%M.lenM+M.lenM)%M.lenM:dr,r=Math.PI/180;
  const avg=(P3.segInfo.reduce((a,x)=>a+x.asph,0)/P3.segInfo.length)||o.asph,dA=o.asph-avg;
  const wetF=o.wetF!=null?o.wetF:(st.p.film||0),wet=o.wetF!=null?wetWord(wetF)+(P3.wetSc&&P3.wetSc!=='now'?' *':''):wetF>0.15?'bagnata':wetF>0.02?'umida':'asciutta';
  let rain='';try{const r=NC&&NC.res;if(r){const age=Math.round((Date.now()-r.ms)/60e3),f=r.leads.find(l=>l.p>=0.5);if(r.here&&r.here.p>=0.5)rain='🌧️ <b class="g3w">piove adesso</b> (radar)';else if(f)rain=`🌧️ <b class="g3w">pioggia in arrivo tra ${Math.max(0,f.L-age)} min</b> (radar)`;else rain='🌤️ radar: niente pioggia nei prossimi 60 min';}}catch(e){}
  if(!rain)rain=(st.p.pr||0)>0.05?`🌧️ pioggia ora: ${fmt(st.p.pr*4,1)} mm/h`:`☁️ ${Math.round((st.p.cc||0)*100)}% di nuvole · probabilità pioggia ${st.p.pp??0}%`;
  const rel=angD(o.hd,st.sun.az),sunTxt=st.sun.el<=0?'sole tramontato':o.glare?'<b class="g3w">sole negli occhi</b>':Math.abs(rel)>135?'sole alle spalle':`sole a ${rel>0?'destra':'sinistra'} (${fmt(st.sun.el,0)}° di altezza)`;
  const wTxt=o.along==null?'—':`${Math.abs(o.along)<1.5?'quasi nullo in direzione di marcia':(o.along<0?'<b class="g3w">contro</b> ':'a favore ')+fmt(Math.abs(o.along),0)+' km/h'} · ${Math.abs(o.cross)<1.5?'niente laterale':'laterale da '+(o.cross>0?'sinistra':'destra')+' '+fmt(Math.abs(o.cross),0)+' km/h'}`;
  el.hidden=false;el.innerHTML=`<div class="g3h"><div><div class="g3t">${c?`Curva ${c.n}`:'Rettilineo'}</div><div class="g3s">${c?`${c.right?'a destra':'a sinistra'} · ${c.tipo} di ${fmt(c.ang,0)}° · `:''}${fmt(dist,0)} m dal traguardo${S0.user?'':' (stimato)'}</div></div>
     <div class="g3nav"><button data-nv="-1" title="Curva precedente">‹</button><button data-nv="1" title="Curva successiva">›</button><button data-nv="0" title="Chiudi">✕</button></div></div>
   <div class="g3g"><div><span>Asfalto</span><b>${fmt(o.asph,1)}°</b><em>${Math.abs(dA)<0.15?'come il resto della pista':(dA>0?'+':'−')+fmt(Math.abs(dA),1)+'° sulla media'}</em></div>
     <div><span>Pista</span><b>${wet}</b><em>aria ${fmt(st.p.ta,1)}° · umidità ${Math.round(st.p.rh)}%</em></div>
     <div><span>Pendenza</span><b>${o.gr>0?'+':''}${fmt(o.gr,1)}%</b><em>${Math.abs(o.gr)<0.5?'in piano':o.gr>0?'in salita':'in discesa'}</em></div></div>
   ${c?`<div class="g3r">🟥 Cordolo <b>alto</b> all'interno della curva, <b>basso</b> e piatto all'esterno${M.al&&(M.al.cov||0)>=0.4?' (posizione dalla foto)':' (stima)'}</div>`:''}<div class="g3r">💨 ${wTxt}</div><div class="g3r">☀️ ${sunTxt}</div><div class="g3r">${rain}</div>
   <button class="g3ai" id="g3ai">📸 Ricostruzione IA di questo punto</button>
   <button class="g3apl" id="g3st">🏁 Il traguardo è qui</button>
   <a class="g3apl" href="${g3Apple(g3LL(M,M.P[Math.min(i,M.P.length-1)]),(CUR&&CUR.name||'Pista')+(c?' · curva '+c.n:''),19)}" target="_blank" rel="noopener">🗺️ Guarda questo punto in Apple Maps 3D</a>`;
  $('g3ai').onclick=()=>g3AI(i);$('g3st').onclick=()=>{store.set('tc_p3start_'+M.id,{i,n:M.P.length});G3.ck=null;g3Update();g3SetModel();if(typeof toast==='function')toast('🏁 Traguardo salvato per questa pista');};
  el.querySelectorAll('[data-nv]').forEach(b=>b.onclick=()=>{const v=+b.dataset.nv;if(!v){el.hidden=true;G3.sel=null;g3Pin(null);return;}if(!G3.curves.length)return;
    const cur=g3CurveAt(G3.sel);let j=cur?cur.n-1+v:(v>0?0:G3.curves.length-1);j=(j+G3.curves.length)%G3.curves.length;g3Fly(G3.curves[j].apex,true);});}

// ricostruzione IA del punto: la vista 3D di adesso + il meteo vanno al server del sito, che chiede l'immagine al servizio IA
// foto aerea vera (Esri, zoom 19 ≈ 0,2 m/pixel) del punto, girata con il senso di marcia verso l'alto: è il riferimento "dalle mappe" per l'IA
async function g3Aerial(ll,hd,meters,size){const lat=ll[1],lon=ll[0],rad=Math.PI/180,TS=256,z=19,N=(1<<z)*TS;
  const gx=(lon+180)/360*N,gy=(1-Math.log(Math.tan(lat*rad)+1/Math.cos(lat*rad))/Math.PI)/2*N,mpp=156543.034*Math.cos(lat*rad)/(1<<z),half=meters/mpp*0.75;
  const X0=Math.floor((gx-half)/TS),X1=Math.floor((gx+half)/TS),Y0=Math.floor((gy-half)/TS),Y1=Math.floor((gy+half)/TS);
  const src=document.createElement('canvas');src.width=(X1-X0+1)*TS;src.height=(Y1-Y0+1)*TS;const g=src.getContext('2d');let ok=0;
  await Promise.all([...Array((X1-X0+1)*(Y1-Y0+1)).keys()].map(k=>new Promise(res=>{const tx=X0+k%(X1-X0+1),ty=Y0+Math.floor(k/(X1-X0+1)),im=new Image();im.crossOrigin='anonymous';
    im.onload=()=>{g.drawImage(im,(tx-X0)*TS,(ty-Y0)*TS);ok++;res();};im.onerror=()=>res();setTimeout(res,8000);
    im.src=`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;})));
  if(!ok)return null;const out=document.createElement('canvas');out.width=out.height=size;const o=out.getContext('2d'),sc=size/(meters/mpp);
  o.translate(size/2,size/2);o.rotate(-hd*rad);o.scale(sc,sc);o.drawImage(src,-(gx-X0*TS),-(gy-Y0*TS));return out;}

async function g3AI(i){const m=G3.map,M=P3.M,st=p3State();if(!m||!M||!st)return;g3Tour(false);
  const ov=document.createElement('div');ov.className='g3aiov';ov.innerHTML=`<div class="g3aibox"><div class="g3ait">📸 Ricostruzione IA</div><div class="g3aiw"><div class="g3spin"></div><div class="sub">Prendo la foto satellitare della curva e preparo l'immagine (5–30 secondi)…</div></div><button class="g3aix">✕</button></div>`;
  document.body.appendChild(ov);ov.querySelector('.g3aix').onclick=()=>ov.remove();ov.onclick=e=>{if(e.target===ov)ov.remove();};
  const fail=msg=>{const w=ov.querySelector('.g3aiw');if(w)w.innerHTML=`<div class="sub" style="padding:20px;text-align:center">${msg}</div>`;};
  // 1) la foto aerea vera della curva, dalle mappe satellitari
  const cA=g3CurveAt(i),rev=(p3Dir(CUR)==='cw')===M.ccw,P=M.P,ai=cA?cA.apex:i,hdAt=k=>rev?(P[k].hd+180)%360:P[k].hd,i0=cA?cA.i0:i;
  let aer=null,aerial=null;try{aer=await g3Aerial(g3LL(M,P[ai]),hdAt(i0),cA?Math.min(130,Math.max(70,cA.ang*0.55)):70,512);if(aer)aerial=aer.toDataURL('image/jpeg',0.9);}catch(e){aer=null;}
  // 2) la vista 3D fotografata senza il modello disegnato da noi (solo foto satellitare, rilievo ed edifici veri)
  const hideL=['m_grass','m_sand','m_shadow','m_asph','m_edge','m_kerb','m_tyre','m_start','m_arrow','m_rub','trk','trk-case'],was={};
  try{hideL.forEach(id=>{if(m.getLayer(id)){was[id]=m.getLayoutProperty(id,'visibility')||'visible';m.setLayoutProperty(id,'visibility','none');}});
    var wasB=m.getPaintProperty('sat','raster-brightness-max'),wasS=m.getPaintProperty('sat','raster-saturation');m.setPaintProperty('sat','raster-brightness-max',1);m.setPaintProperty('sat','raster-saturation',0);}catch(e){}
  try{(G3.three&&G3.three.trackG||[]).forEach(x=>x.visible=false);}catch(e){}
  const restore=()=>{try{g3ThreeTrackVis();}catch(e){}try{Object.keys(was).forEach(id=>m.setLayoutProperty(id,'visibility',was[id]));m.setPaintProperty('sat','raster-brightness-max',wasB==null?1:wasB);m.setPaintProperty('sat','raster-saturation',wasS==null?0:wasS);}catch(e){}};
  let shot;try{await new Promise(r=>{m.once('idle',r);m.triggerRepaint();setTimeout(r,2500);});const cv=m.getCanvas(),W=1024,H=Math.round(1024*cv.height/cv.width),c2=document.createElement('canvas');c2.width=W;c2.height=H;
    const c3=document.createElement('canvas');c3.width=508;c3.height=Math.min(508,Math.round(508*H/W));
    await new Promise(r=>{m.once('render',()=>{try{c2.getContext('2d').drawImage(cv,0,0,W,H);c3.getContext('2d').drawImage(cv,0,0,c3.width,c3.height);}catch(e){}r();});m.triggerRepaint();setTimeout(r,1500);});
    shot=c2.toDataURL('image/jpeg',0.86);var shot512=c3.toDataURL('image/jpeg',0.88);}catch(e){restore();if(!aerial)return fail('Non riesco a fotografare la vista 3D su questo dispositivo.');}
  restore();if(!shot&&aerial){shot=aerial;shot512=aerial;}
  const c=g3CurveAt(i),o=(P3.segInfo||[])[Math.min(i,M.P.length-2)]||{},el=st.sun.el,
    time=el>12?'daytime, sun '+Math.round(el)+' degrees high':el>0?'low sun, golden hour':el>-6?'dusk twilight':'night',sky=(st.p.pr||0)>0.05?'raining, wet shiny asphalt, puddles':(st.p.film||0)>0.02?'damp asphalt drying':(st.p.cc||0)>0.7?'overcast sky, dry asphalt':(st.p.cc||0)>0.3?'partly cloudy, dry asphalt':'clear sky, dry asphalt';
  try{const r=await fetch((PONTE||'')+'/ia-curva',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({img:shot,img512:shot512,aerial:aerial,curve:c?`${c.right?'right':'left'}-hand ${c.tipo==='tornante'?'hairpin':c.tipo==='curva'?'corner':'kink'} of ${Math.round(c.ang)} degrees`:'straight',time,sky,wind:Math.round(st.ws),track:CUR?CUR.name:''})});
    const j=await r.json().catch(()=>({}));
    if(r.status===503)return fail('La ricostruzione IA non è ancora attiva: manca la chiave del servizio IA nei segreti del sito (GEMINI_API_KEY oppure OPENAI_API_KEY su Cloudflare).');
    if(r.status===429)return fail('Hai usato tutte le ricostruzioni IA di oggi. Riprova domani.');
    if(!r.ok&&/neuron|quota|limit|4006/i.test(j.error||''))return fail('Le ricostruzioni IA gratuite di oggi sono finite (Cloudflare dà un numero limitato di immagini gratis al giorno). Riprova domani dopo l\'1 di notte.');
    if(!r.ok||!j.b64)return fail('Il servizio IA non ha risposto ('+(j.error||r.status)+'). Riprova tra poco.');
    const w=ov.querySelector('.g3aiw');w.innerHTML=`<img src="data:image/png;base64,${j.b64}" alt="Ricostruzione IA">${aerial?`<div class="g3aicmp"><img src="${aerial}" alt="Foto satellitare vera"><div><b>Foto satellitare vera</b> di questo punto (senso di marcia verso l'alto). L'IA l'ha usata come base: confrontale.</div></div>`:''}<div class="g3ain">⚠️ Immagine creata dall'intelligenza artificiale partendo dalla foto satellitare, dalla vista 3D e dal meteo: dettagli piccoli possono essere diversi da quelli veri.</div>`;
  }catch(e){fail('Connessione non riuscita. Riprova tra poco.');}}

function g3Tour(on){const m=G3.map,M=P3.M;const b=$('g3tour');if(on===false||(on==null&&G3.tour)){if(G3.tour){cancelAnimationFrame(G3.tour.raf);G3.tour=null;}try{G3.three&&G3.three.kart(false);}catch(e){}g3KartFallback(null);const sp=$('g3kmh');if(sp)sp.remove();const lb=$('g3lap');if(lb)lb.remove();document.querySelector('.p3wrap.g3')?.classList.remove('g3touring');if(b)b.innerHTML='▶︎<span class="g3lb"> Giro virtuale</span><span class="g3sh"> Giro</span>';return;}
  if(!m||!M)return;if(G3.lapse)g3Lapse(false,null,{keep:true});const rev=(p3Dir(CUR)==='cw')===M.ccw,P=M.P,n=P.length;if(b)b.innerHTML='⏸ Ferma';$('g3card').hidden=false;
  const cat=store.get('tc_p3cat','kz2'),lvl=store.get('tc_p3lvl','fast'),LT=g3LapTarget(M,rev,cat,lvl),S0=g3Start(M),k0=rev?n-1-S0.i:S0.i;
  const T={d:k0*3,d0:k0*3,bh:null,last:performance.now(),v:12,spin:0,kh:null,lt:0,lap:0,best:null,LT};G3.tour=T;g3LapBar(T);document.querySelector('.p3wrap.g3')?.classList.add('g3touring');
  // il kart gira sulla traiettoria (la gommatura), più veloce sui rettilinei e più lento nelle curve strette; la telecamera lo segue da dietro
  const hdK=k=>{const q=Math.max(0,Math.min(n-1,k)),i=rev?n-1-q:q;return rev?(P[i].hd+180)%360:P[i].hd;},id=k=>M.closed?((k%n)+n)%n:Math.max(0,Math.min(n-1,k));
  const ro=G3.ro||null,posK=u=>{const k0=Math.floor(u/3),f=u/3-k0,a=id(k0),b=id(k0+1),ia=rev?n-1-a:a,ib=rev?n-1-b:b,h=hdK(a)*Math.PI/180,nx=-Math.cos(h),ny=Math.sin(h),o=ro?(ro[a]*(1-f)+ro[b]*f):0;
    return{x:P[ia].x+(P[ib].x-P[ia].x)*f+nx*o,y:P[ia].y+(P[ib].y-P[ia].y)*f+ny*o};};
  const step=now=>{if(G3.tour!==T)return;const dt=Math.min(0.1,(now-T.last)/1000);T.last=now;
    const k=id(Math.floor(T.d/3)),f=T.d/3-Math.floor(T.d/3),pv=T.LT.pr.v,vk=(pv[k]*(1-f)+pv[id(k+1)]*f)*T.LT.scale;T.v=vk;
    const before=T.d;T.d+=dt*T.v;T.lt+=dt;if(T.d>=M.lenM){if(M.closed)T.d-=M.lenM;else{g3Tour(false);return;}}
    const crossed=M.closed?((before<T.d0&&T.d>=T.d0)||(before>T.d&&(T.d>=T.d0||before<T.d0))):false;
    if(crossed&&T.lt>T.LT.tgt*0.5){T.lap++;T.last1=T.lt;T.best=T.best==null?T.lt:Math.min(T.best,T.lt);T.lt=0;}
    const a=posK(T.d),b=posK(T.d+2.5),hd=(Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI+360)%360;T.kh=T.kh==null?hd:(T.kh+angD(T.kh,hd)*Math.min(1,dt*9)+360)%360;
    const steer=Math.max(-0.45,Math.min(0.45,angD(T.kh,(Math.atan2(posK(T.d+6).x-a.x,posK(T.d+6).y-a.y)*180/Math.PI+360)%360)*Math.PI/180*1.6));T.spin=(T.spin+T.v*dt/0.14)%(Math.PI*2);
    const L=G3.three,shown=!!(L&&!L.dead&&L.kart(true,a.x,a.y,T.kh,steer,T.spin,-steer*0.05,T.LT&&T.LT.c&&T.LT.c.id));T.kart=shown;if(!shown)g3KartFallback(M,a,T.kh);
    T.bh=T.bh==null?T.kh:(T.bh+angD(T.bh,T.kh)*Math.min(1,dt*2.6)+360)%360;const br=T.bh*Math.PI/180,c={x:a.x+Math.sin(br)*4.5,y:a.y+Math.cos(br)*4.5};
    m.jumpTo({center:g3LL(M,c),bearing:T.bh,pitch:72,zoom:21});if(Math.round(T.d/3)%5===0&&!(T.narrow??(T.narrow=matchMedia('(max-width:560px)').matches))){const i=rev?n-1-k:k;if(G3.sel!==i){G3.sel=i;g3Card(i);}}
    g3LapBarTick(T);T.raf=requestAnimationFrame(step);};
  m.easeTo({center:g3LL(M,P[S0.i]),zoom:20.5,pitch:72,bearing:rev?(P[S0.i].hd+180)%360:P[S0.i].hd,duration:1200});setTimeout(()=>{if(G3.tour===T)T.raf=requestAnimationFrame(t0=>{T.last=t0;step(t0);});},1250);}

// Kart 3D del giro virtuale (misure in metri; x = destra, y = avanti, z = su).
// Passo 1,04 m, carreggiata ~1,25/1,40 m, gomme 10x4.60-5 / 11x7.10-5 come un kart vero.
// o: {s scala, body, body2, plate, suit, suit2, hel, wheel, kz, rad, eng, p scala pilota, num, rw}
function g3KartBuild(T,o){
  const K=new T.Group(),G=new T.Group();K.add(G);G.scale.setScalar(o.s||1);
  const std=(c,r,m)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m||0});
  const paint=c=>new T.MeshPhysicalMaterial({color:c,roughness:0.28,metalness:0.02,clearcoat:0.8,clearcoatRoughness:0.18});
  const mBody=paint(o.body),mBody2=paint(o.body2||0xf4f4f2),mDark=paint(0x17181b),mBlk=std(0x141517,0.6),mTyre=std(0x1a1a1c,0.92),
    mRim=std(0xaeb3b9,0.3,0.8),mTube=std(o.tube||0x9a9fa6,0.28,0.85),mAlu=std(0xc3c7cc,0.32,0.85),mCast=std(0x8d9196,0.55,0.6),mSeat=std(0x2b2e33,0.35,0.15),
    mChr=std(0xdadde1,0.15,0.95),mRad=std(0x30343b,0.65,0.4),mSuit=std(o.suit,0.8),mSuit2=std(o.suit2||0xf2f2f2,0.8),mGlove=std(0x18191c,0.7),
    mHel=paint(o.hel),mVis=new T.MeshPhysicalMaterial({color:0x0a0b0e,roughness:0.05,metalness:0.5,clearcoat:1}),mTank=std(0xe9e6dc,0.4),mChain=std(0x3a3c40,0.5,0.8),mWheel=paint(o.wheel||0x1a1a1c);
  const add=(geo,mat,x,y,z,par)=>{const m=new T.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);m.castShadow=true;m.receiveShadow=true;(par||G).add(m);return m;};
  // curva chiusa morbida attraverso i punti (Catmull-Rom), per profili senza spigoli
  const smooth=(p,n)=>{const out=[],L=p.length;n=n||6;for(let i=0;i<L;i++){const a=p[(i-1+L)%L],b=p[i],c=p[(i+1)%L],d=p[(i+2)%L];
    for(let k=0;k<n;k++){const u=k/n,f=(A,B,C,D)=>0.5*(2*B+(-A+C)*u+(2*A-5*B+4*C-D)*u*u+(-A+3*B-3*C+D)*u*u*u);out.push([f(a[0],b[0],c[0],d[0]),f(a[1],b[1],c[1],d[1])]);}}return out;};
  // deforma i vertici (pance più strette davanti, musetto con le punte all'indietro, ecc.)
  const deform=(g,f)=>{const a=g.attributes&&g.attributes.position;if(a){for(let i=0;i<a.count;i++){const v=f(a.getX(i),a.getY(i),a.getZ(i));a.setXYZ(i,v[0],v[1],v[2]);}a.needsUpdate=true;g.computeVertexNormals();}
    else if(g.P)g.P=g.P.map(pl=>pl.map(p=>f(p[0],p[1],p[2])));return g;};
  const SIDE=new T.Matrix4().set(0,0,1,0, 1,0,0,0, 0,1,0,0, 0,0,0,1);
  // profilo laterale (u = avanti, v = su) estruso in larghezza w, centrato in x0
  const sideG=(pts,w,bev,x0,sm)=>{const P=sm===false?pts:smooth(pts,6),sh=new T.Shape(P.map(p=>new T.Vector2(p[0],p[1])));
    const g=new T.ExtrudeGeometry(sh,{depth:w,bevelEnabled:bev>0,bevelThickness:bev,bevelSize:bev,bevelSegments:4,curveSegments:12,steps:Math.max(1,Math.round(w/0.04))});
    g.applyMatrix4(SIDE);g.translate((x0||0)-w/2,0,0);return g;};
  const topG=(pts,h,bev,z0,sm)=>{const P=sm===false?pts:smooth(pts,6),sh=new T.Shape(P.map(p=>new T.Vector2(p[0],p[1])));
    const g=new T.ExtrudeGeometry(sh,{depth:h,bevelEnabled:bev>0,bevelThickness:bev,bevelSize:bev,bevelSegments:4,curveSegments:12});g.translate(0,0,z0||0);return g;};
  const tube=(pts,r,mat,par)=>{const c=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(p[0],p[1],p[2])));return add(new T.TubeGeometry(c,Math.max(10,pts.length*10),r,10,false),mat,0,0,0,par);};
  const limb=(a,b,r,mat,par,sx,sz)=>{const A=new T.Vector3(a[0],a[1],a[2]),B=new T.Vector3(b[0],b[1],b[2]),d=B.clone().sub(A),L=d.length();
    const m=add(new T.CapsuleGeometry(r,Math.max(0.001,L-2*r),6,14),mat,0,0,0,par);m.position.copy(A.clone().add(B).multiplyScalar(0.5));
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());if(sx||sz)m.scale.set(sx||1,1,sz||1);return m;};
  const cyl=(r,h,mat,x,y,z,axis,seg,par)=>{const g=new T.CylinderGeometry(r,r,h,seg||20);if(axis==='x')g.rotateZ(Math.PI/2);else if(axis==='z')g.rotateX(Math.PI/2);return add(g,mat,x,y,z,par);};
  const box=(w,l,h,mat,x,y,z,par)=>add(new T.BoxGeometry(w,l,h),mat,x,y,z,par);
  const basis=(m,ax,ay,az)=>{m.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(ax[0],ax[1],ax[2]),new T.Vector3(ay[0],ay[1],ay[2]),new T.Vector3(az[0],az[1],az[2])));return m;};
  const hex=c=>'#'+c.toString(16).padStart(6,'0');
  const plateMat=(txt)=>{let mat=std(o.plate||0xf2d300,0.45);
    try{const cv=document.createElement('canvas');cv.width=256;cv.height=192;const g=cv.getContext('2d');g.fillStyle=hex(o.plate||0xf2d300);g.fillRect(0,0,256,192);
      g.fillStyle='#111';g.font='bold 150px Arial Black,Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(String(txt),128,104);
      const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;mat=new T.MeshStandardMaterial({map:t,roughness:0.45});}catch(e){}return mat;};
  const num=o.num||7,mPlate=plateMat(num);
  const plate=(w,h,x,y,z,ax,ay,az)=>{const m=add(new T.PlaneGeometry(w,h),mPlate,x,y,z);m.castShadow=false;return basis(m,ax,ay,az);};

  // ================= TELAIO (tubi Ø 30/32 mm)
  for(const s of [1,-1]){
    tube([[0.16*s,0.6,0.07],[0.2*s,0.46,0.06],[0.27*s,0.2,0.055],[0.3*s,-0.1,0.055],[0.3*s,-0.42,0.07],[0.26*s,-0.6,0.09]],0.016,mTube);   // longherone
    tube([[0.16*s,0.6,0.07],[0.33*s,0.56,0.09],[0.43*s,0.53,0.11]],0.015,mTube);                                    // braccio del fusello
    tube([[0.25*s,0.3,0.06],[0.42*s,0.28,0.08],[0.47*s,0.05,0.085],[0.44*s,-0.25,0.08],[0.29*s,-0.3,0.065]],0.012,mTube); // paraurti laterale (sotto la pancia)
    box(0.05,0.07,0.1,mCast,0.455*s,0.52,0.12);                                                                       // supporto del fuso a C
    cyl(0.01,0.12,mChr,0.465*s,0.52,0.13,null,10);                                                                    // perno del fuso
    tube([[0.03*s,0.47,0.1],[0.25*s,0.49,0.11],[0.44*s,0.5,0.12]],0.007,mChr);                                        // tirante dello sterzo
    box(0.07,0.09,0.06,mCast,0.27*s,-0.52,0.13);}                                                                     // supporti cuscinetti asse
  tube([[-0.16,0.6,0.07],[0.16,0.6,0.07]],0.016,mTube);tube([[-0.3,-0.08,0.055],[0.3,-0.08,0.055]],0.014,mTube);tube([[-0.28,-0.45,0.07],[0.28,-0.45,0.07]],0.014,mTube);
  // paraurti anteriore (sotto il musetto)
  tube([[-0.16,0.6,0.07],[-0.22,0.8,0.08],[-0.18,0.93,0.1],[0.18,0.93,0.1],[0.22,0.8,0.08],[0.16,0.6,0.07]],0.012,mTube);
  tube([[-0.12,0.62,0.13],[0,0.9,0.15],[0.12,0.62,0.13]],0.01,mTube);
  add(topG([[-0.17,0.0],[0.17,0.0],[0.19,0.55],[-0.19,0.55]],0.004,0,0.048,false),mAlu);                            // pianale
  for(const x of [-0.09,0.09]){box(0.07,0.1,0.012,mAlu,x,0.56,0.15);tube([[x,0.54,0.06],[x,0.56,0.145]],0.008,mChr);}   // pedali freno/gas
  // serbatoio fra le gambe
  add(topG([[-0.08,0.2],[0.08,0.2],[0.09,0.38],[-0.09,0.38]],0.09,0.02,0.07),mTank);cyl(0.025,0.02,mBlk,0,0.3,0.2,'z',14);
  // asse posteriore, disco e pinza del freno, corona
  cyl(0.025,1.2,mChr,0,-0.52,0.142,'x',16);
  cyl(0.1,0.01,mAlu,-0.2,-0.52,0.142,'x',28);box(0.05,0.05,0.07,mDark,-0.2,-0.47,0.21);
  cyl(0.085,0.008,mChain,0.37,-0.52,0.142,'x',28);cyl(0.06,0.03,mAlu,0.37,-0.52,0.142,'x',16);

  // ================= RUOTE: gomme slick con spalla arrotondata, cerchi a razze
  const wheel=(x,y,r,w,brake)=>{const g=new T.Group(),q=w/2,side=Math.sign(x);
    const P=[[0.62*r,-q+0.004]];for(let i=0;i<=6;i++){const a=Math.PI/2*(i/6);P.push([r-0.028+0.028*Math.sin(a),-q+0.028-0.028*Math.cos(a)]);}
    for(let i=0;i<=6;i++){const a=Math.PI/2*(i/6);P.push([r-0.028+0.028*Math.cos(a),q-0.028+0.028*Math.sin(a)]);}P.push([0.62*r,q-0.004]);
    const tg=new T.LatheGeometry(P.map(p=>new T.Vector2(p[0],p[1])),40);tg.rotateZ(Math.PI/2);const ty=new T.Mesh(tg,mTyre);ty.castShadow=true;g.add(ty);
    const rg=new T.CylinderGeometry(0.62*r,0.62*r,w*0.97,28,1,true);rg.rotateZ(Math.PI/2);g.add(new T.Mesh(rg,mRim));
    const face=new T.CylinderGeometry(0.6*r,0.6*r,0.006,28);face.rotateZ(Math.PI/2);const fc=new T.Mesh(face,mRad);fc.position.x=side*(q-0.012);g.add(fc);
    for(let k=0;k<6;k++){const a=k/6*Math.PI*2,sp=new T.Mesh(new T.BoxGeometry(0.012,0.022,0.5*r),mRim);sp.position.set(side*(q-0.008),Math.sin(a)*0.32*r,Math.cos(a)*0.32*r);sp.rotation.x=-a;g.add(sp);}
    const hg=new T.CylinderGeometry(0.18*r,0.18*r,w*1.04,14);hg.rotateZ(Math.PI/2);g.add(new T.Mesh(hg,mAlu));
    const nut=new T.CylinderGeometry(0.07*r,0.07*r,0.02,6);nut.rotateZ(Math.PI/2);const nt=new T.Mesh(nut,mChr);nt.position.x=side*(q+0.015);g.add(nt);
    if(brake){const dg=new T.CylinderGeometry(0.45*r,0.45*r,0.008,24);dg.rotateZ(Math.PI/2);const d=new T.Mesh(dg,mAlu);d.position.x=-side*(q+0.012);g.add(d);
      const cp=new T.Mesh(new T.BoxGeometry(0.03,0.05,0.04),mDark);cp.position.set(-side*(q+0.012),-0.03,0.04);g.add(cp);}
    g.position.set(x,y,r);G.add(g);return g;};
  const rw=o.rw||0.215;
  const W=[wheel(0.555,0.52,0.139,0.13,!!o.kz),wheel(-0.555,0.52,0.139,0.13,!!o.kz),wheel(0.6,-0.52,0.142,rw,false),wheel(-0.6,-0.52,0.142,rw,false)];

  // ================= CARROZZERIA (plastica stampata, verniciata)
  // pance laterali: più strette e basse davanti, salgono verso le ruote posteriori
  for(const s of [1,-1]){const x0=0.49*s,w=0.17,taper=(x,y,z)=>{const t=Math.min(1,Math.max(0,(0.36-y)/0.72));return[x0+(x-x0)*(0.72+0.28*t),y,z];};
    add(deform(sideG([[0.36,0.075],[0.37,0.125],[0.3,0.16],[0.05,0.18],[-0.22,0.205],[-0.355,0.2],[-0.37,0.14],[-0.35,0.075]],w,0.022,x0),taper),mBody);
    add(deform(sideG([[0.35,0.08],[0.33,0.11],[0.0,0.125],[-0.3,0.15],[-0.34,0.1],[0.0,0.088]],w+0.05,0,x0),taper),mBody2);       // fascia bianca
    add(deform(sideG([[0.3,0.128],[0.0,0.142],[-0.26,0.168],[-0.27,0.158],[0.0,0.134],[0.3,0.122]],w+0.052,0,x0,false),taper),mDark); // filetto nero
    const px=x0+s*(w/2+0.023);plate(0.17,0.075,px,-0.24,0.163,[0,s,0],[0,0,1],[s,0,0]);}
  // musetto: largo davanti alle ruote, punte all'indietro e rialzate, fascia bianca in cima
  const noseDef=(x,y,z)=>{const u=Math.min(1,Math.abs(x)/0.53);return[x,y-0.075*u*u,z+0.035*Math.pow(u,4)];};
  add(deform(sideG([[0.68,0.06],[0.97,0.07],[1.0,0.1],[0.95,0.16],[0.82,0.19],[0.71,0.175],[0.67,0.11]],1.04,0.022,0),noseDef),mBody);
  add(deform(sideG([[0.74,0.2],[0.86,0.198],[0.95,0.172],[0.97,0.155],[0.88,0.178],[0.75,0.188]],1.06,0,0,false),noseDef),mBody2);
  add(deform(sideG([[0.97,0.068],[1.0,0.1],[0.99,0.11],[0.965,0.08]],1.05,0,0,false),noseDef),mDark);                // labbro inferiore
  plate(0.2,0.1,0,0.84,0.205,[1,0,0],[0,0.55,0.83],[0,-0.83,0.55]);
  // carenatura frontale (protegge le gambe), si stringe verso l'alto
  const panDef=(x,y,z)=>[x*(1-0.4*Math.min(1,Math.max(0,(z-0.12)/0.28))),y,z];
  add(deform(sideG([[0.65,0.1],[0.68,0.15],[0.56,0.25],[0.38,0.36],[0.3,0.385],[0.3,0.33],[0.44,0.21],[0.55,0.1]],0.34,0.035,0),panDef),mBody);
  add(deform(sideG([[0.64,0.135],[0.66,0.165],[0.55,0.245],[0.52,0.225],[0.6,0.155]],0.43,0,0,false),panDef),mBody2);
  plate(0.15,0.1,0,0.43,0.335,[-1,0,0],[0,-0.82,0.57],[0,0.57,0.82]);
  // paraurti posteriore: tubi e guscio di plastica a tutta larghezza
  for(const s of [1,-1])tube([[0.26*s,-0.6,0.09],[0.45*s,-0.68,0.12],[0.58*s,-0.78,0.13]],0.013,mTube);
  tube([[-0.58,-0.78,0.13],[0,-0.8,0.13],[0.58,-0.78,0.13]],0.013,mTube);
  add(topG([[-0.62,-0.86],[0,-0.875],[0.62,-0.86],[0.64,-0.76],[0,-0.75],[-0.64,-0.76]],0.07,0.025,0.085),mBody);
  add(topG([[-0.6,-0.892],[0.6,-0.877],[0.6,-0.87],[-0.6,-0.885]],0.025,0,0.12,false),mBody2);
  // sedile in vetroresina con i fianchi avvolgenti
  const seatDef=(x,y,z)=>[x*(1+0.25*Math.min(1,Math.max(0,(z-0.12)/0.3))),y,z];
  add(deform(sideG([[0.02,0.058],[-0.27,0.058],[-0.4,0.11],[-0.47,0.42],[-0.41,0.45],[-0.35,0.17],[-0.26,0.105],[0.02,0.105]],0.34,0.02,0),seatDef),mSeat);
  for(const s of [1,-1]){add(deform(sideG([[0.0,0.08],[-0.36,0.08],[-0.45,0.38],[-0.38,0.39],[-0.31,0.2],[0.0,0.165]],0.025,0.008,0.19*s),seatDef),mSeat);
    tube([[0.17*s,-0.3,0.1],[0.28*s,-0.36,0.08]],0.008,mChr);tube([[0.2*s,-0.4,0.35],[0.3*s,-0.45,0.08]],0.008,mChr);}  // staffe del sedile
  // piantone e volante (gira con lo sterzo)
  tube([[0,0.56,0.09],[0,0.44,0.19],[0,0.22,0.37]],0.011,mChr);
  const SW=new T.Group(),swT=new T.Group();swT.position.set(0,0.2,0.39);swT.rotation.x=0.62;swT.add(SW);G.add(swT);
  add(new T.TorusGeometry(0.15,0.014,12,48),mWheel,0,0,0,SW);
  for(const a of [0.08,0.92]){const gp=add(new T.TorusGeometry(0.15,0.02,12,16,Math.PI*0.34),mBlk,0,0,0,SW);gp.rotation.z=Math.PI*(a-0.17);}
  const hb=new T.CylinderGeometry(0.045,0.045,0.025,20);hb.rotateX(Math.PI/2);add(hb,mDark,0,0,0,SW);
  for(const a of [0,2.15,-2.15]){const sp=add(new T.BoxGeometry(0.024,0.11,0.006),mAlu,-Math.sin(a)*0.095,Math.cos(a)*0.095,0,SW);sp.rotation.z=a;}
  const disp=add(new T.BoxGeometry(0.1,0.045,0.02),mDark,0,0.035,0.014,SW);disp.castShadow=false;

  // ================= MOTORE sul lato destro (cilindro alettato, testa, carburatore, scatola filtro, scarico)
  const e=o.eng||1,EX=0.37,EY=-0.36;
  add(topG([[EX-0.1*e,EY-0.13*e],[EX+0.09*e,EY-0.13*e],[EX+0.1*e,EY+0.12*e],[EX-0.09*e,EY+0.12*e]],0.14*e,0.02,0.11),mCast);   // carter
  cyl(0.068*e,0.18*e,mCast,EX,EY,0.27+0.08*e,'z',24);
  cyl(0.074*e,0.012,mAlu,EX,EY,0.27+0.17*e,'z',24);                                                                            // giunto testa (motore raffreddato ad acqua)
  add(new T.SphereGeometry(0.07*e,20,12,0,Math.PI*2,0,Math.PI/2),mAlu,EX,EY,0.27+0.18*e).rotation.x=Math.PI/2;                 // testa
  cyl(0.012,0.04,mBlk,EX,EY,0.29+0.22*e,'z',10);
  cyl(0.028,0.1,mAlu,EX-0.14,EY+0.02,0.22,'x',16);cyl(0.035,0.04,mBlk,EX-0.21,EY+0.02,0.22,'x',16);                            // carburatore
  add(topG([[0.02,-0.1],[0.2,-0.1],[0.21,0.02],[0.03,0.02]],0.1,0.025,0.12),mDark);tube([[0.12,-0.05,0.24],[0.2,-0.2,0.24],[EX-0.22,EY+0.02,0.22]],0.022,mBlk); // scatola filtro
  if(o.kz){cyl(0.1,0.045,mCast,EX+0.12,EY,0.19,'x',28);cyl(0.06,0.05,mAlu,EX+0.15,EY,0.19,'x',20);                            // frizione e cambio
    tube([[0.2,0.08,0.1],[0.21,0.1,0.28],[0.23,0.12,0.4]],0.01,mChr);add(new T.SphereGeometry(0.024,14,10),mBlk,0.23,0.12,0.41);    // leva del cambio
    box(0.08,0.12,0.08,mDark,-0.32,-0.38,0.13);}                                                                              // batteria
  tube([[EX+0.06,EY+0.04,0.3*e],[EX+0.14,EY-0.04,0.31*e],[EX+0.16,EY-0.18,0.3],[EX+0.14,EY-0.32,0.27]],0.03*e,mChr);         // collettore
  cyl(0.06*e,0.16*e,mChr,EX+0.14,EY-0.4,0.265,null,24);cyl(0.045*e,0.16*e,mAlu,EX+0.13,EY-0.55,0.26,null,24);cyl(0.018,0.05,mChr,EX+0.13,EY-0.65,0.26,null,12);                         // silenziatore
  // catena dal pignone alla corona
  tube([[EX-0.02,EY,0.17],[0.37,-0.52,0.23],[0.37,-0.6,0.142],[0.37,-0.52,0.06],[EX-0.02,EY,0.12]],0.006,mChain);
  // radiatore a sinistra del pilota con i manicotti
  if(o.rad){const r=o.rad;box(0.04,0.3*r,0.28*r,mRad,-0.37,-0.14,0.33);
    for(const dz of [0.15,-0.15])box(0.055,0.32*r,0.018,mAlu,-0.37,-0.14,0.33+dz*r);for(const dy of [0.16,-0.16])box(0.055,0.018,0.3*r,mAlu,-0.37,-0.14+dy*r,0.33);
    tube([[-0.36,-0.29,0.22],[-0.2,-0.46,0.17],[0.2,-0.45,0.2],[EX-0.05,EY-0.05,0.3]],0.013,mBlk);tube([[-0.36,0.01,0.22],[-0.25,0.05,0.12],[0.2,-0.2,0.14],[EX-0.06,EY,0.18]],0.013,mBlk);}

  // ================= PILOTA (tuta a due colori, guanti, stivaletti, casco con visiera). D si inclina in curva.
  const p=o.p||1,Pp=(x,y,z)=>[x*p,-0.3+(y+0.3)*p,0.06+(z-0.06)*p];
  const D=new T.Group();G.add(D);
  limb(Pp(0,-0.31,0.18),Pp(0,-0.38,0.47),0.135*p,mSuit,D,1.2,0.8);                                          // busto
  limb(Pp(0,-0.36,0.43),Pp(0,-0.37,0.5),0.115*p,mSuit2,D,1.3,0.85);                                        // spalle (colore 2)
  const nk=Pp(0,-0.375,0.56);cyl(0.045*p,0.07*p,mSuit2,nk[0],nk[1],nk[2],'z',12,D);                         // collo
  for(const s of [1,-1]){limb(Pp(0.09*s,-0.2,0.14),Pp(0.1*s,0.14,0.19),0.07*p,mSuit,G);                     // coscia
    limb(Pp(0.1*s,0.14,0.19),Pp(0.1*s,0.5,0.12),0.055*p,mSuit,G);                                          // gamba
    limb(Pp(0.1*s,0.5,0.12),Pp(0.1*s,0.58,0.14),0.045*p,mGlove,G);                                          // stivaletto
    limb(Pp(0.18*s,-0.37,0.47),Pp(0.19*s,-0.14,0.36),0.048*p,mSuit2,D);                                     // braccio
    const hand=[0.135*s,0.155,0.44];limb(Pp(0.19*s,-0.14,0.36),hand,0.042*p,mSuit,D);                        // avambraccio
    add(new T.SphereGeometry(0.035,14,10),mGlove,hand[0],hand[1],hand[2],D);}                                // guanto
  const hp=Pp(0,-0.37,0.66),hr=0.13*Math.max(0.86,p);
  const helm=add(new T.SphereGeometry(hr,32,24),mHel,hp[0],hp[1],hp[2],D);helm.scale.set(1,1.12,1);
  const chin=add(new T.SphereGeometry(hr*0.75,24,12,0,Math.PI*2,Math.PI*0.55,Math.PI*0.45),mHel,hp[0],hp[1]+hr*0.35,hp[2]-hr*0.25,D);chin.rotation.x=Math.PI/2;chin.scale.set(1.05,1,0.9);
  const vis=add(new T.SphereGeometry(hr*1.02,32,12,-Math.PI/2-0.95,1.9,1.25,0.5),mVis,hp[0],hp[1],hp[2],D);vis.rotation.x=Math.PI/2;vis.scale.set(1,1.12,1);
  const st=add(new T.TorusGeometry(hr*1.0,0.014,6,32,Math.PI),mSuit2,hp[0],hp[1],hp[2],D);basis(st,[0,1,0],[0,0,1],[1,0,0]);st.scale.set(1,1,1.12);
  // ombra morbida sotto il kart (l'ombra vera della scena non si aggiorna a ogni fotogramma) e unione dei pezzi per materiale:
  // da ~250 oggetti a poche decine, così il giro virtuale resta fluido anche sul telefono
  try{const cv=document.createElement('canvas');cv.width=cv.height=128;const g=cv.getContext('2d'),gr=g.createRadialGradient(64,64,8,64,64,64);
    gr.addColorStop(0,'rgba(0,0,0,0.55)');gr.addColorStop(0.6,'rgba(0,0,0,0.25)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
    const tx=new T.CanvasTexture(cv),sh=new T.Mesh(new T.PlaneGeometry(1.5,2.2),new T.MeshBasicMaterial({map:tx,transparent:true,depthWrite:false}));sh.position.z=0.006;sh.renderOrder=-1;G.add(sh);}catch(e){}
  const merge=par=>{if(!T.BufferGeometry||!par.children)return;const by=new Map();
    for(const m of [...par.children]){if(!m.isMesh||!m.geometry||!m.geometry.attributes||(m.material&&m.material.transparent))continue;m.updateMatrix();
      const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(m.matrix);if(!g.attributes.normal)g.computeVertexNormals();
      if(!by.has(m.material))by.set(m.material,[]);by.get(m.material).push(g);(by.olds||(by.olds=[])).push(m);}
    const out=[];
    by.forEach((list,mat)=>{const n=list.reduce((a,g)=>a+g.attributes.position.count,0),uvOK=list.every(g=>g.attributes.uv&&g.attributes.uv.itemSize===2);
      const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=uvOK?new Float32Array(n*2):null;let o=0;
      list.forEach(g=>{const c=g.attributes.position.count;pos.set(g.attributes.position.array.subarray(0,c*3),o*3);nor.set(g.attributes.normal.array.subarray(0,c*3),o*3);if(uv)uv.set(g.attributes.uv.array.subarray(0,c*2),o*2);o+=c;g.dispose();});
      const bg=new T.BufferGeometry();bg.setAttribute('position',new T.BufferAttribute(pos,3));bg.setAttribute('normal',new T.BufferAttribute(nor,3));if(uv)bg.setAttribute('uv',new T.BufferAttribute(uv,2));
      bg.computeBoundingSphere();const mm=new T.Mesh(bg,mat);mm.receiveShadow=true;out.push(mm);});
    (by.olds||[]).forEach(m=>{par.remove(m);m.geometry.dispose();});out.forEach(m=>par.add(m));};
  try{merge(G);W.forEach(merge);merge(D);merge(SW);}catch(e){console.warn('kart merge',e);}
  K.traverse&&K.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  K.visible=false;return{K,W,D,SW};}

// barra del giro: categoria, livello, cronometro, velocità
function g3LapBar(T){let e=$('g3lap');if(!e){e=document.createElement('div');e.id='g3lap';e.className='g3lap';document.querySelector('.p3wrap.g3')?.appendChild(e);}
  const cat=store.get('tc_p3cat','kz2'),lvl=store.get('tc_p3lvl','fast');
  e.innerHTML=`<div class="g3lr"><select id="g3cat" aria-label="Categoria">${LAPCAT.map(c=>`<option value="${c.id}" ${c.id===cat?'selected':''}>${c.n}</option>`).join('')}</select>
    <select id="g3lvl" aria-label="Livello">${LAPLVL.map(l=>`<option value="${l.id}" ${l.id===lvl?'selected':''}>${l.n}</option>`).join('')}</select>
    <select id="g3tyre" aria-label="Gomme" title="Gomme">${T.LT.ty.L.map(t=>`<option value="${t[0]}" ${t[0]===T.LT.ty.t[0]?'selected':''}>🛞 ${t[1]}</option>`).join('')}</select>
    <select id="g3wear" aria-label="Stato gomme">${TYREWEAR.map(w=>`<option value="${w[0]}" ${w[0]===T.LT.ty.w[0]?'selected':''}>${w[1]}</option>`).join('')}</select>
    <span class="g3lt">giro in <b>${fmt(T.LT.tgt,1)} s</b></span><button id="g3my" title="Scrivi il tuo tempo su questa pista">✏️</button></div>
    <div class="g3lr g3lr2"><span id="g3clk" class="g3clk">0,0</span><span id="g3spd" class="g3spd">0 km/h</span><span class="g3src">${T.LT.src}</span></div>${T.LT.est?`<div class="g3note">⚠️ Su questa pista la simulazione con tempi reali non è possibile per mancanza di materiale: per varie ragioni (gare poco documentate, risultati dei cronometristi non pubblicati, pista rifatta di recente) non esistono tempi ufficiali consultabili. Il giro è solo una stima calcolata dal disegno del tracciato e può non essere realistico. Se conosci un tempo vero, inseriscilo con ✏️.</div>`:''}`;
  const re=()=>{g3Tour(false);g3Tour(true);};
  $('g3cat').onchange=ev=>{store.set('tc_p3cat',ev.target.value);re();};$('g3lvl').onchange=ev=>{store.set('tc_p3lvl',ev.target.value);re();};$('g3tyre').onchange=ev=>{store.set('tc_p3tyre_'+T.LT.ty.fam,ev.target.value);re();};$('g3wear').onchange=ev=>{store.set('tc_p3wear',ev.target.value);re();};
  $('g3my').onclick=()=>{const M=P3.M,c=T.LT.c,k='tc_p3lap_'+M.id+'_'+c.id,cur=store.get(k,null),v=prompt(`Il tuo tempo sul giro in ${c.n} su questa pista (secondi, es. 46,2). Lascia vuoto per tornare al tempo stimato.`,cur?String(cur).replace('.',TC_DEC):'');
    if(v==null)return;const x=parseFloat(String(v).replace(',','.'));store.set(k,x>20&&x<200?x:null);re();};}

function g3LapBarTick(T){const c=$('g3clk'),s=$('g3spd');if(c)c.textContent=fmt(T.lt,1)+(T.last1?` · ultimo ${fmt(T.last1,1)}`:'');if(s)s.textContent=Math.round(T.v*3.6)+' km/h';}

// kart di riserva (se il motore 3D non c'è): sagoma a blocchi con MapLibre
function g3KartFallback(M,a,hd){const m=G3.map;if(!m)return;try{if(!m.getSource('m_kart')){m.addSource('m_kart',{type:'geojson',data:{type:'FeatureCollection',features:[]}});m.addLayer({id:'m_kart',type:'fill-extrusion',source:'m_kart',paint:{'fill-extrusion-color':['get','c'],'fill-extrusion-base':['get','b'],'fill-extrusion-height':['get','h']}});}
  if(!M){m.getSource('m_kart').setData({type:'FeatureCollection',features:[]});return;}const h=hd*Math.PI/180,fx=Math.sin(h),fy=Math.cos(h),rx=Math.cos(h),ry=-Math.sin(h);
  const box=(cx,cy,w,l,b,t,c)=>{const p=(u,v)=>g3LL(M,{x:a.x+fx*(cy+v)+rx*(cx+u),y:a.y+fy*(cy+v)+ry*(cx+u)}),r=[p(-w/2,-l/2),p(w/2,-l/2),p(w/2,l/2),p(-w/2,l/2)];r.push(r[0]);return{type:'Feature',properties:{c,b,h:t},geometry:{type:'Polygon',coordinates:[r]}};};
  m.getSource('m_kart').setData({type:'FeatureCollection',features:[box(0,0,1.25,1.9,0.03,0.12,'#2b2d31'),box(0.52,0,0.22,0.85,0.05,0.25,'#c8102e'),box(-0.52,0,0.22,0.85,0.05,0.25,'#c8102e'),box(0,0.85,0.95,0.3,0.05,0.28,'#c8102e'),
    box(0.62,0.68,0.14,0.27,0,0.27,'#111'),box(-0.62,0.68,0.14,0.27,0,0.27,'#111'),box(0.66,-0.7,0.2,0.28,0,0.28,'#111'),box(-0.66,-0.7,0.2,0.28,0,0.28,'#111'),box(0,-0.25,0.36,0.3,0.12,0.62,'#1d3f8f'),box(0,-0.2,0.24,0.24,0.6,0.84,'#f2f2f2')]});}catch(e){}}

// vento: scie in sovrimpressione che seguono la direzione vera, ruotata con la vista
function g3WindLoop(){cancelAnimationFrame(G3.raf);const cv=$('g3wind'),m=G3.map;if(!cv||!m||$('pt-p3d').hidden||document.hidden){G3.raf=0;return;}
  if(!G3.wio&&window.IntersectionObserver){G3.wvis=true;G3.wio=new IntersectionObserver(es=>{G3.wvis=es.some(e=>e.isIntersecting);if(G3.wvis&&!G3.raf&&P3.gl)g3WindLoop();});G3.wio.observe(cv);}
  if(G3.wio&&G3.wobs!==cv){G3.wio.disconnect();G3.wio.observe(cv);G3.wobs=cv;}
  if(G3.wvis===false||G3.tour){if(!G3.wclr){cv.getContext('2d').clearRect(0,0,cv.width,cv.height);G3.wclr=1;}G3.raf=0;return;}G3.wclr=0;
  const tn=performance.now();if(!G3.wst||tn-G3.wst.t>(G3.lapse?120:500))G3.wst={t:tn,v:p3State()};
  const st=G3.wst.v,W=cv.clientWidth,H=cv.clientHeight,dpr=Math.min(2,devicePixelRatio||1);if(cv.width!==Math.round(W*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  if(st&&st.wd!=null&&st.ws>0.5){const a=((st.wd+180)-m.getBearing())*Math.PI/180,vx=Math.sin(a),vy=-Math.cos(a)*Math.cos(m.getPitch()*Math.PI/180*0.6),sp=10+st.ws*2.2,now=performance.now(),dt=Math.min(0.05,(now-(G3.wind.t||now))/1000);G3.wind.t=now;
    if(G3.wind.parts.length!==90)G3.wind.parts=[...Array(90)].map(()=>({x:Math.random()*W,y:Math.random()*H,a:Math.random()}));
    g.lineCap='round';G3.wind.parts.forEach(q=>{q.x+=vx*sp*dt*3;q.y+=vy*sp*dt*3;q.a+=dt*0.6;if(q.x<-20||q.x>W+20||q.y<-20||q.y>H+20||q.a>3){q.x=Math.random()*W;q.y=Math.random()*H;q.a=0;}
      const al=Math.min(1,q.a)*Math.max(0,1-(q.a-2))*0.5;g.strokeStyle=`rgba(255,255,255,${al})`;g.lineWidth=1.3;g.beginPath();g.moveTo(q.x,q.y);g.lineTo(q.x-vx*sp*0.9,q.y-vy*sp*0.9);g.stroke();});}
  // pioggia: gocce che cadono quando il modello dà precipitazione all'ora scelta (più fitte se piove forte, inclinate dal vento)
  const mmh=st?(st.p.pr||0)*4:0;if(mmh>0.08){const N=Math.min(240,Math.round(30+mmh*45)),now=performance.now(),dt=Math.min(0.05,(now-(G3.rainT||now))/1000);G3.rainT=now;
    if(!G3.rain||G3.rain.length<N)G3.rain=[...Array(240)].map(()=>({x:Math.random()*W,y:Math.random()*H,v:650+Math.random()*350,l:9+Math.random()*9}));
    let sx=0;if(st.wd!=null){const a=((st.wd+180)-m.getBearing())*Math.PI/180;sx=Math.sin(a)*Math.min(0.45,st.ws/40);}
    g.strokeStyle=st.sun.el>0?'rgba(215,228,245,.42)':'rgba(170,190,220,.3)';g.lineWidth=1;g.beginPath();
    for(let i=0;i<N;i++){const q=G3.rain[i];q.y+=q.v*dt;q.x+=q.v*dt*sx;if(q.y>H+20){q.y=-20-Math.random()*40;q.x=Math.random()*W;}if(q.x<-20)q.x+=W+40;else if(q.x>W+20)q.x-=W+40;g.moveTo(q.x,q.y);g.lineTo(q.x-sx*q.l,q.y-q.l);}g.stroke();}
  else G3.rainT=0;
  G3.raf=requestAnimationFrame(g3WindLoop);}

// ===== Timelapse della giornata: le prossime ore (fino a 12) in una ventina di secondi =====
// Il tempo scorre "con la virgola" (P3.tf): sole, colore della luce, cielo e asfalto bagnato cambiano piano tra un passo da 15 minuti e l'altro.
// La pista si bagna quando arriva la pioggia del modello e si asciuga dopo (velo d'acqua calcolato dal bilancio dell'asfalto);
// quando piove o la pista è bagnata il tempo rallenta, per vedere bene quel momento. La camera entra e gira piano intorno alla pista.
// cine=false: è il ▶︎ della barra dell'ora, lo stesso scorrimento morbido ma senza camera né riquadro, in ciclo.
function g3LapseMax(){return SIM?Math.max(0,Math.min(48,SIM.S.length-1-SIM.ni)):0;}
function g3LapseCss(){if(document.getElementById('g3lcss'))return;const st=document.createElement('style');st.id='g3lcss';
  st.textContent='.g3lhud{position:absolute;left:12px;bottom:62px;z-index:6;width:min(560px,calc(100% - 24px));box-sizing:border-box;padding:10px 14px 9px;border-radius:16px;background:rgba(10,11,13,.6);color:#fff;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.1);font-family:var(--ff,Inter,system-ui,sans-serif);opacity:0;transform:translateY(12px);transition:opacity .6s,transform .6s;pointer-events:none}'+
  '.g3lhud.on{opacity:1;transform:none}.g3lhud .lr{display:flex;align-items:flex-end;gap:16px}.g3lhud .lt{display:flex;flex-direction:column;gap:3px;flex:none}.g3lhud .lc{font:600 34px/1 var(--ff,Inter,system-ui,sans-serif);letter-spacing:-.04em;font-variant-numeric:tabular-nums;color:#fff}'+
  '.g3lhud .ld{font-size:11.5px;color:rgba(255,255,255,.72);white-space:nowrap}.g3lhud .lx{position:absolute;top:8px;right:8px;pointer-events:auto;border:0;background:rgba(255,255,255,.12);color:#fff;border-radius:9px;padding:4px 8px;font:700 11.5px Inter,system-ui,sans-serif;cursor:pointer}'+
  '.g3lhud .lk{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,1.45fr);gap:8px;flex:1;min-width:0;padding-top:22px}.g3lhud .lk>div{min-width:0}.g3lhud .lk b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:600 18px/1.1 var(--ff,Inter,system-ui,sans-serif);letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:#fff!important}.g3lhud .lk span{display:block;font-size:10.5px;color:rgba(255,255,255,.66);margin-top:2px}'+
  '.g3lhud .lb{position:relative;height:8px;border-radius:4px;overflow:hidden;margin-top:11px;display:flex}.g3lhud .lb i{flex:1;height:100%}.g3lhud .lh{position:absolute;top:-3px;width:3px;height:14px;border-radius:2px;background:#ffcc33;box-shadow:0 0 6px rgba(255,204,51,.8);transform:translateX(-1px)}'+
  '.g3lhud .ll{display:flex;justify-content:space-between;font-size:10px;color:rgba(255,255,255,.55);margin-top:4px}.g3lhud .lw{display:inline-block;width:8px;height:8px;border-radius:2px;margin:0 3px 0 8px;vertical-align:-1px}'+
  '.g3time #g3lapse{white-space:nowrap}.g3time #g3lapse.on{background:#ffcc33;color:#111}@media(max-width:560px){.g3lhud{bottom:58px;padding:9px 11px 8px}.g3lhud .lr{display:block}.g3lhud .lt{flex-direction:row;align-items:baseline;gap:8px}.g3lhud .lc{font-size:28px}.g3lhud .lk{padding-top:7px;gap:6px;grid-template-columns:minmax(0,.85fr) minmax(0,.85fr) minmax(0,1.25fr) minmax(0,1.3fr)}.g3lhud .lk b{font-size:14px}.g3lhud .lk span{font-size:9.5px}.g3time #g3lapse .g3lb{display:none}}';document.head.appendChild(st);}

function g3Lapse(on,cine,opt){const m=G3.map,Ls=G3.lapse;
  if(!on){if(!Ls)return;cancelAnimationFrame(Ls.raf);clearTimeout(Ls.tm);G3.lapse=null;P3.play=false;
    P3.ti=opt&&opt.keep?Math.max(0,Math.min(Ls.mx,Math.round(Ls.tf))):Ls.ti0;P3.tf=null;const s=$('p3t');if(s)s.value=P3.ti;const pb=$('p3play');if(pb)pb.textContent='▶︎';const lb=$('g3lapse');if(lb)lb.classList.remove('on');
    if(Ls.hud){const h=Ls.hud;h.classList.remove('on');setTimeout(()=>h.remove(),650);}
    if(Ls.cine&&m&&!Ls.touched){try{m.stop();}catch(e){}}
    try{g3Update();if(G3.three&&!G3.three.dead)G3.three.light(p3State(),true);m&&m.triggerRepaint();}catch(e){}return;}
  if(Ls)g3Lapse(false,null,{keep:!Ls.cine});const M=P3.M,mx=g3LapseMax();if(!m||!M||!SIM||mx<2)return;
  if(G3.tour)g3Tour(false);
  const L={cine:!!cine,mx,ti0:P3.ti,tf:cine?0:Math.min(P3.ti,mx),last:performance.now(),upd:0,lastI:-1,touched:false,raf:0,t0:performance.now(),small:Math.min(screen.width,screen.height)<700};G3.lapse=L;P3.play=true;
  const pb=$('p3play');if(pb&&!cine)pb.textContent='⏸';const lb=$('g3lapse');if(lb&&cine)lb.classList.add('on');
  if(cine){g3LapseCss();G3.sel=null;g3Pin(null);const cd=$('g3card');if(cd)cd.hidden=true;
    const wrap=document.querySelector('.p3wrap.g3'),EN=window.TC_LANG==='en',S=SIM.S,seg=[];
    // striscia delle prossime ore: blu = piove, azzurro = pista bagnata, scuro = notte
    for(let k=0;k<mx;k++){const p=S[Math.min(S.length-1,SIM.ni+k)],sun=sunAzEl(M.lat0,M.lon0,Date.now()+(p.ts-SIM.nowTs));
      seg.push(`<i style="background:${(p.pr||0)>0.02?'#3b82f6':(p.film||0)>0.02?'#7dd3fc':sun.el>0?'rgba(255,255,255,.28)':'rgba(255,255,255,.1)'}"></i>`);}
    const t0=lblTime(S[SIM.ni].label),t1=lblTime(S[Math.min(S.length-1,SIM.ni+mx)].label);
    if(wrap){const h=document.createElement('div');h.className='g3lhud';h.setAttribute('translate','no');
      h.innerHTML=`<button class="lx" type="button">✕ ${EN?'Stop':'Ferma'}</button><div class="lr"><div class="lt"><span class="lc" data-k="c">${t0}</span><span class="ld" data-k="d"></span></div>
        <div class="lk"><div><b data-k="a">–</b><span>${EN?'asphalt':'asfalto'}</span></div><div><b data-k="t">–</b><span>${EN?'air':'aria'}</span></div><div><b data-k="r">–</b><span>${EN?'rain':'pioggia'}</span></div><div><b data-k="w">–</b><span>${EN?'track':'pista'}</span></div></div></div>
        <div class="lb">${seg.join('')}<span class="lh" data-k="h" style="left:0"></span></div>
        <div class="ll"><span>${t0}</span><span><span class="lw" style="background:#3b82f6"></span>${EN?'rain':'pioggia'}<span class="lw" style="background:#7dd3fc"></span>${EN?'wet track':'pista bagnata'}</span><span>${t1}</span></div>`;
      h.querySelector('.lx').onclick=()=>g3Lapse(false);wrap.appendChild(h);L.hud=h;requestAnimationFrame(()=>h.classList.add('on'));}
    // camera: entra sulla pista vista d'insieme, poi gira piano intorno (se l'utente tocca la mappa, la camera resta a lui)
    const cv=m.getCanvas(),tch=()=>{L.touched=true;};['pointerdown','wheel','touchstart'].forEach(e=>cv.addEventListener(e,tch,{once:true,passive:true}));
    const busy=G3.three&&G3.three.A&&!G3.three.A.done;
    if(!busy&&!matchMedia('(prefers-reduced-motion: reduce)').matches){try{const c=M.P.map(p=>g3LL(M,p)),b=c.reduce((a,p)=>[[Math.min(a[0][0],p[0]),Math.min(a[0][1],p[1])],[Math.max(a[1][0],p[0]),Math.max(a[1][1],p[1])]],[[180,90],[-180,-90]]),br=m.getBearing()||-20;
      m.fitBounds(b,{padding:{top:70,bottom:200,left:40,right:40},pitch:62,bearing:br-25,duration:1500,essential:true});
      L.tm=setTimeout(()=>{if(G3.lapse===L&&!L.touched&&G3.map===m){try{m.easeTo({bearing:br+50,pitch:64,duration:22000,easing:x=>x,essential:true});}catch(e){}}},1550);}catch(e){}}}
  const fmtC=v=>fmt(v,1),EN=window.TC_LANG==='en',WW={asciutta:'dry',umida:'damp',bagnata:'wet','molto bagnata':'very wet','acqua ferma':'standing water'};
  const fr=()=>{if(G3.lapse!==L)return;if(G3.map!==m){G3.lapse=null;P3.tf=null;P3.play=false;return;}const pane=$('pt-p3d');if(!pane||pane.hidden||document.hidden){g3Lapse(false,null,{keep:!L.cine});return;}
    const now=performance.now(),dt=Math.min(0.1,(now-L.last)/1000);L.last=now;
    let sp=L.cine?L.mx/16:1/0.7; // passi da 15 min al secondo: timelapse = tutte le ore in ~16 s; ▶︎ = come prima (un passo ogni 0,7 s) ma continuo
    if(L.cine){const p0=p3State().p;if((p0.pr||0)>0.02||p3WetF(p0)>0.08)sp*=0.5;if(now-L.t0<1200)sp=0;} // all'inizio la camera entra, poi parte il tempo
    L.tf+=sp*dt;if(L.tf>=L.mx){if(L.cine){L.tf=L.mx;L.endAt=L.endAt||now;if(now-L.endAt>2400){g3Lapse(false);return;}}else L.tf=L.tf-L.mx;}
    P3.tf=L.tf;const st=p3State();if(!st){g3Lapse(false);return;}L.st=st;
    try{if(G3.three&&!G3.three.dead)G3.three.light(st);}catch(e){}try{g3Sky(st);}catch(e){}
    // aggiornamento completo (colori della pista, ombre degli alberi, scheda dati) solo a ogni passo nuovo e non troppo spesso
    const I=Math.floor(L.tf);if(I!==L.lastI&&now-L.upd>(L.small?600:350)){L.lastI=I;L.upd=now;P3.ti=Math.min(L.mx,I);const s=$('p3t');if(s)s.value=P3.ti;try{g3Update();}catch(e){}}
    const clk=new Date(st.p.ts).toISOString().slice(11,16),tl=$('g3tl'),mins=Math.round(L.tf*15);
    if(tl)tl.textContent=`${clk} · ${mins?(EN?'in ':'tra ')+(mins>=60?Math.floor(mins/60)+' h '+(mins%60?String(mins%60).padStart(2,'0')+'′':''):mins+' min'):(EN?'now':'adesso')}`;
    if(L.hud){const q=k=>L.hud.querySelector(`[data-k=${k}]`),p=st.p,ww=wetWord(p.film||0);q('c').textContent=clk;q('d').textContent=lblDay(st.label)+(st.sun.el>0?` · ☀️ ${fmt(st.sun.el,0)}°`:' · 🌙');
      q('a').textContent=fmtC(p.asph)+'°';q('t').textContent=fmtC(p.ta)+'°';q('r').textContent=(p.pr||0)>0.005?fmt(p.pr*4,1)+' mm/h':'—';q('w').textContent=(EN?WW[ww]:ww)||ww;if((p.film||0)>=0.01)q('w').style.setProperty('color','#7dd3fc','important');else q('w').style.removeProperty('color');
      q('h').style.left=(L.tf/L.mx*100).toFixed(2)+'%';}
    m.triggerRepaint();L.raf=requestAnimationFrame(fr);};
  L.raf=requestAnimationFrame(fr);}

// vista 3D a tutto schermo (come la matrice "Apri in grande"): la stessa mappa, ingrandita sopra la pagina, con le curve in basso
function g3Full(on){const wrap=document.querySelector('.p3wrap.g3'),m=G3.map;if(!wrap)return;const row=$('g3curves');
  if(on===wrap.classList.contains('g3fs'))return;wrap.classList.toggle('g3fs',on);document.body.classList.toggle('g3fs-on',on);
  // la vista si sposta direttamente nel corpo della pagina: dentro le schede (sfocature, bordi arrotondati) "fixed" non copre tutto lo schermo su iPhone e Safari
  if(on){const ph=document.createElement('div');ph.id='g3fs-ph';wrap.before(ph);document.body.appendChild(wrap);if(row)wrap.appendChild(row);G3.fsY=window.scrollY;
    try{if(wrap.requestFullscreen&&!document.fullscreenElement)wrap.requestFullscreen({navigationUI:'hide'}).catch(()=>{});}catch(e){}}
  else{const ph=$('g3fs-ph');if(ph)ph.replaceWith(wrap);if(row)wrap.after(row);try{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}catch(e){}if(G3.fsY!=null){window.scrollTo(0,G3.fsY);G3.fsY=null;}}
  const a=$('g3fs'),b=$('g3fsx');if(a)a.hidden=on;if(b)b.hidden=!on;
  [30,250,600].forEach(ms=>setTimeout(()=>{try{m&&m.resize();}catch(e){}},ms));}

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.querySelector('.p3wrap.g3fs'))g3Full(false);});

document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&document.querySelector('.p3wrap.g3fs'))g3Full(false);});

async function g3Init(P,t){const M=P3.M;if(!M)return false;if(!g3WebGL())return false;const ok=await g3Load();if(!ok||CUR!==t||!window.maplibregl)return false;
  if(document.querySelector('.p3wrap.g3fs'))g3Full(false);const ph0=$('g3fs-ph');if(ph0)ph0.remove();
  const wrap=P.querySelector('.p3wrap');if(!wrap)return false;wrap.classList.add('g3');wrap.innerHTML=`<div id="g3map"></div><div id="g3vig" class="g3vig"></div><canvas id="g3wind"></canvas>
    <div class="g3top"><div class="g3modes" id="p3modes">${[['real','📷 Reale'],['asph','🌡️ Asfalto'],['wind','💨 Vento'],['glare','☀️ Sole'],['slope','⛰️ Pendenza'],['wet','💧 Bagnato']].map(([k,n])=>`<button class="${P3.mode===k?'on':''}" data-m="${k}">${n}</button>`).join('')}</div></div>
    <div class="g3side"><button id="g3earth" title="Vista dallo spazio">🌍</button><button id="g3all" title="Vista d'insieme">⤢</button><button id="g3tour">▶︎<span class="g3lb"> Giro virtuale</span><span class="g3sh"> Giro</span></button><button id="g3view" hidden title="Foto satellitare vera oppure modello disegnato">🛰️<span class="g3lb"> Foto vera</span></button><button id="g3fs" title="Apri la vista 3D a tutto schermo">🔍<span class="g3lb"> Apri in grande</span></button><button id="g3fsx" hidden title="Torna alla pagina">✕ Chiudi</button><a id="g3apple" class="g3aplb" href="${g3Apple(g3LL(M,{x:M.cx,y:M.cy}),CUR&&CUR.name,17)}" target="_blank" rel="noopener" title="Apri la pista in Apple Maps (vista satellitare 3D)">🗺️<span class="g3lb"> Apple Maps</span></a></div>
    <div class="g3leg" id="g3leg"></div><div class="g3card" id="g3card" hidden></div>
    <div class="g3time"><button id="p3play">▶︎</button><button id="g3lapse" title="${window.TC_LANG==='en'?'The next hours in 20 seconds: sun, light, rain and the track getting wet and drying':'Le prossime ore in 20 secondi: sole, luce, pioggia e pista che si bagna e si asciuga'}">🎬<span class="g3lb"> Timelapse</span></button><input type="range" id="p3t" min="0" max="48" value="${P3.ti}"><span id="g3tl"></span></div>
    <div class="p3msg" id="p3msg" style="display:none"></div>`;
  P.querySelectorAll('.pt-row').forEach(r=>{if(r.querySelector('#p3play')||r.id==='p3modes')r.remove();});const old=P.querySelector('.p3modes');if(old&&!old.closest('.p3wrap'))old.remove();
  if(!$('g3curves')){const row=document.createElement('div');row.className='g3curves';row.id='g3curves';wrap.after(row);}
  const c0=M.P.map(p=>g3LL(M,p));const ctr=g3LL(M,{x:M.cx,y:M.cy});
  const intro=!G3.introDone;const map=new maplibregl.Map({container:'g3map',pixelRatio:Math.min(2,window.devicePixelRatio||1),center:intro?[ctr[0]-25,ctr[1]-8]:ctr,zoom:intro?1.6:16,pitch:intro?0:60,bearing:intro?0:-25,maxPitch:80,attributionControl:{compact:true},
    style:{version:8,sources:{sat:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Foto © Esri, Maxar, Earthstar Geographics'},
      dem:{type:'raster-dem',tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],encoding:'terrarium',tileSize:256,maxzoom:15,attribution:'Quote © Mapzen, AWS Terrain Tiles'},
      ofm:{type:'vector',url:'https://tiles.openfreemap.org/planet'}},
      glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      layers:[{id:'sat',type:'raster',source:'sat',paint:{'raster-fade-duration':200}},{id:'hill',type:'hillshade',source:'dem',paint:{'hillshade-shadow-color':'#000','hillshade-highlight-color':'#fff','hillshade-exaggeration':0.3}},
        {id:'bld',type:'fill-extrusion',source:'ofm','source-layer':'building',minzoom:14,paint:{'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],6],3,'#d9cfbf',8,'#e6dfd3',20,'#cfd4da'],'fill-extrusion-height':['coalesce',['get','render_height'],6],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':0.88}},
        {id:'plc',type:'symbol',source:'ofm','source-layer':'place',filter:['in',['get','class'],['literal',['city','town','village','country','state']]],layout:{'text-field':['coalesce',['get','name:it'],['get','name']],'text-font':['Noto Sans Bold'],'text-size':['interpolate',['linear'],['zoom'],3,11,12,15]},paint:{'text-color':'#fff','text-halo-color':'rgba(0,0,0,.75)','text-halo-width':1.6}}],
      terrain:{source:'dem',exaggeration:P3.ex*0.5}}});
  G3.map=map;G3.loaded=false;G3.ck=null;G3.sel=null;
  window.__g3=G3;map.on('error',e=>{try{console.warn('[3D]',e&&e.error&&e.error.message||e);}catch(_){}});
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true,showZoom:false}),'top-right');
  map.on('load',()=>{if(G3.map!==map)return;
    const E={type:'FeatureCollection',features:[]};['asph','edge','kerb','tyre','grass','sand','shadow','start','arrow','rub','pit','pitedge','pitlbl'].forEach(k=>map.addSource('m_'+k,{type:'geojson',data:E}));
    try{map.addImage('asphtex',g3AsphImg());map.addImage('asphwet',g3Tex('#26292d',['#2f3338','#1f2226','#3a4048','#4d5560'],900));
      map.addImage('grasstex',g3Tex('#5b6e48',['#62764e','#52653f','#6a7c55','#4d5f3c','#71815c']));map.addImage('sandtex',g3Tex('#bcab8a',['#c6b593','#ad9b7a','#cdbf9f','#a39272']));}catch(e){}
    map.addLayer({id:'m_grass',type:'fill',source:'m_grass',paint:{'fill-pattern':'grasstex','fill-antialias':false,'fill-opacity':0.55}});
    map.addLayer({id:'m_sand',type:'fill',source:'m_sand',paint:{'fill-pattern':'sandtex','fill-antialias':false,'fill-opacity':0.85}});
    map.addLayer({id:'m_shadow',type:'fill',source:'m_shadow',paint:{'fill-color':'#0b120a','fill-opacity':0.3,'fill-antialias':true}});
    map.addLayer({id:'m_asph',type:'fill',source:'m_asph',paint:{'fill-pattern':'asphtex','fill-antialias':false}});
    ['env_trunk','env_crown','env_wall','env_roof'].forEach(k=>map.addSource(k,{type:'geojson',data:E}));
    ['env_trunk','env_crown','env_wall','env_roof'].forEach(k=>map.addLayer({id:k,type:'fill-extrusion',source:k,minzoom:14.5,paint:{'fill-extrusion-color':['get','c'],'fill-extrusion-base':['get','b'],'fill-extrusion-height':['get','h'],'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':true}}));
    map.addLayer({id:'m_edge',type:'fill',source:'m_edge',paint:{'fill-color':'#e4e1da','fill-opacity':0.72}});
    map.addLayer({id:'m_pit',type:'fill',source:'m_pit',paint:{'fill-pattern':'asphtex','fill-antialias':false}});
    map.addLayer({id:'m_pitedge',type:'fill',source:'m_pitedge',paint:{'fill-color':'#e4e1da','fill-opacity':0.72}});
    map.addLayer({id:'m_rub',type:'fill',source:'m_rub',paint:{'fill-color':'#141517','fill-opacity':0.2,'fill-antialias':true}});
    map.addLayer({id:'m_start',type:'fill',source:'m_start',paint:{'fill-color':['get','c'],'fill-opacity':0.85}});
    map.addLayer({id:'m_arrow',type:'fill',source:'m_arrow',minzoom:17,paint:{'fill-color':'#ffffff','fill-opacity':0.22}});
    map.addLayer({id:'m_kerb',type:'fill-extrusion',source:'m_kerb',paint:{'fill-extrusion-color':['get','c'],'fill-extrusion-height':['coalesce',['get','h'],0.08],'fill-extrusion-opacity':1,'fill-extrusion-vertical-gradient':true}});
    map.addLayer({id:'m_tyre',type:'fill-extrusion',source:'m_tyre',minzoom:16,paint:{'fill-extrusion-color':['get','c'],'fill-extrusion-height':0.9,'fill-extrusion-opacity':1}});
    map.addSource('trk',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addSource('line',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:c0}}});
    map.addLayer({id:'trk-case',type:'line',source:'line',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],14,2,17,5,19,16],'line-opacity':0.35}});
    map.addLayer({id:'trk',type:'line',source:'trk',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','c'],'line-width':['interpolate',['exponential',2],['zoom'],14,1.2,17,4,19,16,21,64],'line-opacity':0.92}});
    map.addLayer({id:'trk-hit',type:'line',source:'line',paint:{'line-color':'#000','line-width':28,'line-opacity':0.01}});
    try{map.addLayer({id:'m_pitlbl',type:'symbol',source:'m_pitlbl',minzoom:15.5,layout:{'text-field':['get','t'],'text-font':['Noto Sans Bold'],'text-size':13,'text-letter-spacing':0.12,'text-allow-overlap':true},paint:{'text-color':'#ffffff','text-halo-color':'rgba(10,12,16,.85)','text-halo-width':1.6}});}catch(e){}
    G3.loaded=true;g3Update();g3Env(M);g3Three(map);let rb=0;map.on('idle',()=>{const L=G3.three;if(G3.map===map&&L&&!L.dead&&L.miss>0&&rb<6){rb++;g3ThreeData();}});let tt=0;map.on('moveend',()=>{clearTimeout(tt);tt=setTimeout(()=>{if(G3.map===map&&G3.three&&!G3.three.dead&&!G3.tour)g3ThreeData();},1200);});
    setTimeout(()=>{const a=document.querySelector('#g3map .maplibregl-ctrl-attrib');if(a){a.classList.remove('maplibregl-compact-show');a.removeAttribute('open');}},400);
    if(intro){G3.introDone=true;map.flyTo({center:ctr,zoom:15.6,pitch:58,bearing:-25,duration:7000,curve:1.8,essential:true});map.once('moveend',()=>{if(G3.map===map&&G3.sel==null&&!G3.tour)g3Overview();});
      const skip=()=>{map.stop();g3Overview();};map.getCanvas().addEventListener('pointerdown',skip,{once:true});}
    else g3Overview();});
  map.on('style.load',()=>{try{if(map.setProjection)map.setProjection({type:'globe'});}catch(e){}});
  // Controllo: a volte (globo + rilievo) la mappa disegna un quadro vuoto e resta nera. Se succede, si riapplica il rilievo.
  let heal=0,okN=0,lastChk=0,want=false;const chk=()=>{if(G3.map!==map||heal>6||okN>=3||G3.tour)return;const t=performance.now();if(t-lastChk<2000||want)return;lastChk=t;want=true;map.once('render',read);map.triggerRepaint();};
  const read=()=>{want=false;if(G3.map!==map)return;try{const gl=map.painter&&map.painter.context&&map.painter.context.gl;if(!gl)return;const W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,q=new Uint8Array(4);let empty=true;
      for(const[x,y]of[[.5,.6],[.3,.8],[.7,.75]]){gl.readPixels(W*x|0,H*(1-y)|0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,q);if(q[3]>0){empty=false;break;}}if(!empty)okN++;else okN=0;
      if(empty){heal++;if(heal>=2&&G3.three&&!G3.three.dead){G3.three.dead=true;try{map.removeLayer('g3three');}catch(_){}g3ThreeFallback(true);g3ThreeTrackVis();console.warn('[3D] three spento: schermo vuoto');}const t=map.getTerrain&&map.getTerrain();map.setTerrain(null);setTimeout(()=>{if(G3.map===map){try{map.setTerrain(t||{source:'dem',exaggeration:P3.ex*0.5});}catch(_){}map.triggerRepaint();}},250);}}catch(e){}};
  map.on('idle',()=>setTimeout(chk,60));
  map.on('click',e=>{const pt=e.point;let bi=null,bd=40*40;M.P.forEach((p,i)=>{const q=map.project(g3LL(M,p));const d=(q.x-pt.x)**2+(q.y-pt.y)**2;if(d<bd){bd=d;bi=i;}});if(bi!=null)g3Fly(bi,!!g3CurveAt(bi));});
  map.on('mouseenter','trk-hit',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','trk-hit',()=>map.getCanvas().style.cursor='');
  map.on('dragstart',()=>g3Tour(false));
  $('p3modes').onclick=e=>{const b=e.target.closest('button');if(!b)return;P3.mode=b.dataset.m;$('p3modes').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));g3Update();};
  $('p3t').oninput=e=>{if(G3.lapse)g3Lapse(false,null,{keep:true});P3.ti=+e.target.value;P3.play=false;$('p3play').textContent='▶︎';g3Update();};
  // ▶︎ fa scorrere l'ora in modo continuo (luce e pista bagnata sfumano tra un quarto d'ora e l'altro); 🎬 è il timelapse con camera e numeri
  $('p3play').onclick=()=>{if(G3.lapse&&!G3.lapse.cine){g3Lapse(false,null,{keep:true});return;}g3Lapse(true,false);};
  $('g3lapse').onclick=()=>{if(G3.lapse&&G3.lapse.cine){g3Lapse(false);return;}g3Lapse(true,true);};g3LapseCss();
  $('g3all').onclick=g3Overview;$('g3fs').onclick=()=>g3Full(true);$('g3fsx').onclick=()=>g3Full(false);$('g3view').onclick=()=>{store.set('tc_p3view',store.get('tc_p3view','modello')==='foto'?'modello':'foto');g3SetModel();};$('g3earth').onclick=()=>{g3Tour(false);G3.sel=null;$('g3card').hidden=true;map.flyTo({center:ctr,zoom:2.2,pitch:0,bearing:0,duration:4000});};$('g3tour').onclick=()=>g3Tour(G3.tour?false:true);
  $('g3curves').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-all'))return g3Overview();if(b.hasAttribute('data-pit')){const M=P3.M,S=M.pits[0].pts,c=g3LL(M,S[Math.floor(S.length/2)]);g3Tour(false);$('g3card').hidden=true;map.flyTo({center:c,zoom:18.6,pitch:62,bearing:map.getBearing(),duration:2000,essential:true});document.querySelectorAll('#g3curves .g3c').forEach(x=>x.classList.toggle('on',x===b));return;}const c=G3.curves.find(x=>x.n===+b.dataset.c);if(c)g3Fly(c.apex,true);};
  const ex=$('p3ex');if(ex)ex.oninput=e=>{P3.ex=+e.target.value;$('p3exl').textContent='×'+P3.ex;try{map.setTerrain({source:'dem',exaggeration:P3.ex*0.5});}catch(_){}};
  const dir=$('p3dir');if(dir){const prev=dir.onclick;dir.onclick=()=>{prev&&prev();G3.ck=null;g3Update();};}
  if(SIM){$('p3t').max=Math.min(48,SIM.S.length-1-SIM.ni);}
  g3WindLoop();return true;}

async function renderP3D(){const P=$('pt-p3d');if(!P)return;const t=CUR;
  if(!t){P.innerHTML='<div class="sub">Scegli una pista.</div>';return;}
  try{g3Full(false);}catch(e){}if(!P.querySelector('.p3wrap')||P3.id!==t.id){if(G3.lapse)g3Lapse(false);if(G3.map){try{G3.map.remove();}catch(e){}G3.map=null;g3Tour(false);}P3.gl=false;
    P.innerHTML=`<div class="sub">La pista vera vista dall'alto in 3D: foto aerea sul rilievo del terreno, luce del sole e cielo dell'ora scelta. Trascina per girarlo, rotella o due dita per avvicinarti, doppio tocco per tornare alla vista iniziale. Scegli cosa colorare e l'ora con lo slider.</div>
    <div class="pt-row p3modes" id="p3modes">${[['real','📷 Reale'],['asph','🌡️ Asfalto'],['wind','💨 Vento contro / a favore'],['glare','☀️ Sole negli occhi'],['slope','⛰️ Pendenza'],['wet','💧 Bagnato']].map(([k,n])=>`<button class="chipb${P3.mode===k?' on':''}" data-m="${k}">${n}</button>`).join('')}</div>
    <div class="p3wrap"><canvas id="p3c"></canvas><div class="p3leg" id="p3leg"></div><div class="p3msg" id="p3msg">Preparo la pista in 3D…</div></div>
    <div class="pt-row" style="align-items:center"><button class="chipb" id="p3play">▶︎ Play</button><input type="range" id="p3t" min="0" max="48" value="${P3.ti}" style="flex:1;min-width:160px"><span class="sub" id="p3tl"></span></div>
    <div class="pt-row" style="align-items:center"><span class="sub">Rilievo</span><input type="range" id="p3ex" min="1" max="12" value="${P3.ex}" style="width:130px"><span class="sub" id="p3exl">×${P3.ex}</span>
      <span class="sub" style="margin-left:10px">Senso di marcia</span><button class="chipb" id="p3dir"></button></div>
    <div class="p3info" id="p3info"></div>
    <div class="sub" style="margin-top:6px">Quote: Open-Meteo (modello del terreno Copernicus, 90 m) · tracciato © OpenStreetMap. L'asfalto è quello calcolato dal modello per la pista; le rampe esposte al sole sono un po' più calde. Il senso di marcia non è scritto su OpenStreetMap: controllalo.</div>`;
    P3.id=t.id;P3.M=null;P3.parts=[];
    const cv=$('p3c');let drag=null,pinch=null;
    cv.addEventListener('pointerdown',e=>{P3.drag=1;drag={x:e.clientX,y:e.clientY,yaw:P3.yaw,pitch:P3.pitch};P3.auto=false;cv.setPointerCapture(e.pointerId);});
    cv.addEventListener('pointermove',e=>{if(drag&&!pinch){P3.yaw=drag.yaw+(e.clientX-drag.x)*0.008;P3.pitch=Math.max(0.15,Math.min(1.45,drag.pitch+(e.clientY-drag.y)*0.006));return;}
      if(!P3.M)return;const rc=cv.getBoundingClientRect(),pr=p3Proj(cv.clientWidth,cv.clientHeight),mx=e.clientX-rc.left,my=e.clientY-rc.top;let bi=null,bd=196;
      P3.M.P.forEach((p,i)=>{const q=pr(p.x,p.y,p.zr);const d=(q[0]-mx)**2+(q[1]-my)**2;if(d<bd){bd=d;bi=i;}});P3.hover=bi;});
    cv.addEventListener('pointerup',()=>{drag=null;P3.drag=0;P3.dirty=1;});cv.addEventListener('pointerleave',()=>{drag=null;P3.drag=0;P3.dirty=1;P3.hover=null;});
    cv.addEventListener('wheel',e=>{e.preventDefault();P3.auto=false;P3.zoom=Math.max(0.6,Math.min(5,P3.zoom*Math.exp(-e.deltaY*0.0015)));},{passive:false});
    cv.addEventListener('touchstart',e=>{if(e.touches.length===2){pinch={d:Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY),z:P3.zoom};}},{passive:true});
    cv.addEventListener('touchmove',e=>{if(pinch&&e.touches.length===2){e.preventDefault();const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);P3.zoom=Math.max(0.6,Math.min(5,pinch.z*d/pinch.d));}},{passive:false});
    cv.addEventListener('touchend',e=>{if(e.touches.length<2)pinch=null;});
    cv.addEventListener('dblclick',()=>{P3.yaw=-0.6;P3.pitch=0.85;P3.zoom=1;P3.auto=true;});
    $('p3modes').onclick=e=>{const b=e.target.closest('button');if(!b)return;P3.mode=b.dataset.m;$('p3modes').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));};
    $('p3t').oninput=e=>{P3.ti=+e.target.value;P3.play=false;$('p3play').textContent='▶︎ Play';};
    $('p3play').onclick=()=>{P3.play=!P3.play;$('p3play').textContent=P3.play?'⏸ Pausa':'▶︎ Play';};
    $('p3ex').oninput=e=>{P3.ex=+e.target.value;$('p3exl').textContent='×'+P3.ex;};
    const dirLbl=()=>{$('p3dir').textContent=p3Dir(t)==='cw'?'↻ orario':'↺ antiorario';};dirLbl();
    $('p3dir').onclick=()=>{store.set('tc_p3dir_'+t.id,p3Dir(t)==='cw'?'ccw':'cw');dirLbl();};
    if(!t.shape||!t.shape.length){$('p3msg').textContent='Tracciato non ancora disponibile da OpenStreetMap: riprovo tra poco.';P3.retry=(P3.retry||0)+1;if(P3.retry<6)setTimeout(()=>{if(P3.id===t.id&&!P3.M){P3.id=null;if(!$('pt-p3d').hidden)renderP3D();}},4000);else $('p3msg').textContent='Tracciato non disponibile da OpenStreetMap per questa pista.';return;}
    try{P3.M=await p3Build(t);}catch(e){P3.M=null;console.warn("[3D] build",e&&e.stack);}
    if(CUR!==t)return;
    if(!P3.M){$('p3msg').textContent='Il tracciato di questa pista non è disegnato bene su OpenStreetMap: non riesco a farlo in 3D.';return;}
    $('p3msg').style.display='none';
    try{P3.gl=await g3Init(P,t);}catch(e){console.warn(e);P3.gl=false;}if(P3.gl){g3Update();return;}}
  if(P3.gl){try{G3.map.resize();}catch(e){}g3Update();if(!G3.raf)g3WindLoop();return;}
  if(SIM){const mx=Math.min(48,SIM.S.length-1-SIM.ni);const s=$('p3t');if(s){s.max=mx;if(P3.ti>mx)P3.ti=mx;}}
  const tl=$('p3tl');if(tl&&SIM){const p=SIM.S[Math.min(SIM.S.length-1,SIM.ni+P3.ti)];tl.textContent=P3.ti?'+'+fmt(P3.ti/4,P3.ti%4?2:0).replace(',00','')+' h':'adesso';}
  if(!P3.raf)p3Loop();}

setInterval(()=>{if(P3.gl&&!$('pt-p3d').hidden&&G3.sel==null&&!G3.tour&&!P3.play&&!G3.lapse&&Date.now()-(G3.upd||0)>60e3){G3.upd=Date.now();g3Update();}},5000);

setInterval(()=>{const tl=$('p3tl');if(tl&&SIM&&P3.M){tl.textContent=P3.ti?`tra ${P3.ti>=4?fmt(P3.ti/4,1).replace(',0','')+' h':P3.ti*15+' min'} (${lblTime(SIM.S[Math.min(SIM.S.length-1,SIM.ni+P3.ti)].label)})`:'adesso';}
  if(!$('pt-p3d').hidden&&CUR&&P3.id!==CUR.id)renderP3D();if(P3.M&&!P3.gl&&!P3.raf&&!$('pt-p3d').hidden)p3Loop();if(P3.gl&&!$('pt-p3d').hidden&&!G3.raf)g3WindLoop();},500);


// pulsante "Pista 3D" nella scheda della mappa: al posto della mappa compare la vista 3D
function p3Toggle(on){const pane=$('pt-p3d'),b=$('tg-3d');if(!pane||!b)return;if(!on)try{g3Full(false);}catch(e){}pane.hidden=!on;b.classList.toggle('on',on);
  ['map','radarbar'].forEach(id=>{const e=$(id);if(e)e.style.display=on?'none':'';});['mapov','rb-badge'].forEach(id=>{const e=$(id);if(e&&on)e.style.display='none';});
  if(on){renderP3D();}else{try{if(G3.lapse)g3Lapse(false);}catch(e){}cancelAnimationFrame(P3.raf);P3.raf=0;P3.play=false;try{g3Tour(false);cancelAnimationFrame(G3.raf);G3.raf=0;}catch(e){}try{map.invalidateSize();}catch(e){}}}

;({p3Toggle,renderP3D})
