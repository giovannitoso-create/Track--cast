// ================= Apertura cinematografica (satellite della pista) =================
// In cima alla pagina: la foto satellitare della pista a tutto schermo, il nome gigante, il tracciato disegnato sopra le lettere
// con un punto rosso che gira, e i valori di adesso. Scorrendo la vista scende sulla pista e lascia il posto allo strumento.
const HX=(()=>{
  const EN=window.TC_LANG==='en',RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T=EN?{l:['Weather','Radar','Day','3D track'],cta:'Find a track',down:'Scroll',ex:'Example · pick your track',
      t:'Track weather, <em>before the start.</em>',p:'Asphalt, air, wind and rain at your track, worked out for karting and refreshed every 15 minutes.',
      asph:'asphalt now',ta:'air',ws:'wind',pr:'rain, next hour',open:'Open the full forecast ↓',find:'Pick another track',
      e:'Weather for people who <em>race.</em>',s1:'TrackCast · karting weather',s2:'Data Open-Meteo · OpenStreetMap · Esri',
      lA:'Asphalt',lT:'Air',lW:'Wind',lR:'Rain',km:'km/h',none:'no rain'}
    :{l:['Meteo','Radar','Giornata','Pista 3D'],cta:'Cerca pista',down:'Scorri',ex:'Esempio · scegli la tua pista',
      t:'Il meteo della pista, <em>prima del via.</em>',p:'Asfalto, aria, vento e pioggia della tua pista, calcolati per il kart e aggiornati ogni 15 minuti.',
      asph:'asfalto adesso',ta:'aria',ws:'vento',pr:'pioggia, prossima ora',open:'Apri il meteo completo ↓',find:'Scegli un\'altra pista',
      e:'Il meteo per chi <em>corre.</em>',s1:'TrackCast · meteo per il kart',s2:'Dati Open-Meteo · OpenStreetMap · Esri',
      lA:'Asfalto',lT:'Aria',lW:'Vento',lR:'Pioggia',km:'km/h',none:'niente pioggia'};
  const el=id=>document.getElementById(id);
  const hero=el('hero');if(!hero)return{set(){},track(){},wx(){}};
  const sat=el('hx-sat'),svg=el('hx-trk'),path=el('hx-path'),dot=el('hx-dot'),word=el('hx-word'),fade=el('hx-fade');
  // testi
  const words=(html)=>{let i=0;return html.replace(/(<em>|<\/em>)|([^\s<]+)/g,(m,tag,w)=>tag?tag:`<span class="w" style="--i:${i++}">${w}</span>`);};
  const nm='TrackCast';word.innerHTML=[...nm].map((c,i)=>(i===5?'<span class="br"></span>':'')+`<span class="ch" style="--i:${i}">${c}</span>`).join('')+`<span class="rf" aria-hidden="true">${nm}</span>`;
  ['hx-l1','hx-l2','hx-l3','hx-l4'].forEach((id,i)=>el(id).textContent=T.l[i]);el('hx-cta').textContent=T.cta;el('hx-down').firstChild.textContent=T.down;
  el('hx-t').innerHTML=words(T.t);el('hx-p').textContent=T.p;
  document.querySelectorAll('#hx-n .l').forEach(l=>l.textContent=T[l.dataset.l]);
  el('hx-open').textContent=T.open;el('hx-find').textContent=T.find;
  const e1=el('hx-e');if(e1)e1.innerHTML=words(T.e);if(el('hx-s1'))el('hx-s1').textContent=T.s1;if(el('hx-s2'))el('hx-s2').textContent=T.s2;
  requestAnimationFrame(()=>requestAnimationFrame(()=>hero.classList.add('go')));
  // pulsanti
  const toTool=(sel)=>{const t=document.querySelector(sel)||el('nowcard');if(!t)return;const y=t.getBoundingClientRect().top+scrollY-70;scrollTo({top:y,behavior:RM?'auto':'smooth'});};
  const find=()=>{toTool('header');setTimeout(()=>{try{el('q').focus({preventScroll:true});}catch(e){}},RM?0:600);};
  el('hx-cta').onclick=find;el('hx-find').onclick=find;el('hx-open').onclick=()=>toTool('#nowcard');
  hero.querySelectorAll('[data-hx]').forEach(a=>a.onclick=ev=>{ev.preventDefault();const k=a.dataset.hx;
    if(k==='3d'){toTool('#map');setTimeout(()=>{const b=el('tg-3d');if(b&&!b.classList.contains('on'))b.click();},RM?0:500);}else toTool(k);});
  // ---- mosaico satellitare (Web Mercator) ----
  let G=null; // {z,x0,y0,W,H,cx,cy}
  const tx=(lon,z)=>(lon+180)/360*2**z,ty=(lat,z)=>{const r=lat*Math.PI/180;return(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**z;};
  let center=null,line=null,key='';
  function build(){if(!center)return;const vw=innerWidth,vh=hero.querySelector('.hx-stick').clientHeight||innerHeight;
    let z=vw<700?16:17;
    if(line&&line.length>3){let a=1e9,b=-1e9,c=1e9,d=-1e9;line.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1]);});
      const ext=Math.max((b-a)*111e3,(d-c)*111e3*Math.cos(center[0]*Math.PI/180),120);
      z=Math.floor(Math.log2(0.52*Math.min(vw,vh*0.8)*40075016*Math.cos(center[0]*Math.PI/180)/(256*ext)));z=Math.max(15,Math.min(18,z));}
    const k=[z,center[0].toFixed(5),center[1].toFixed(5),Math.round(vw/120),Math.round(vh/120),line?line.length:0].join('|');if(k===key)return;key=k;
    const cxT=tx(center[1],z),cyT=ty(center[0],z);
    const C=Math.min(9,Math.ceil(vw/256)+2),R=Math.min(8,Math.ceil(vh/256)+2);
    const x0=Math.floor(cxT-C/2),y0=Math.floor(cyT-R/2);G={z,x0,y0,W:C*256,H:R*256,cx:(cxT-x0)*256,cy:(cyT-y0)*256};
    sat.style.width=svg.style.width=G.W+'px';sat.style.height=svg.style.height=G.H+'px';svg.setAttribute('viewBox',`0 0 ${G.W} ${G.H}`);
    const old=new Map([...sat.children].map(i=>[i.dataset.k,i]));const frag=document.createDocumentFragment(),n=2**z;
    for(let r=0;r<R;r++)for(let c=0;c<C;c++){const X=x0+c,Y=y0+r,kk=z+'/'+Y+'/'+X;let im=old.get(kk);
      if(im){old.delete(kk);}else{im=new Image();im.alt='';im.decoding='async';im.dataset.k=kk;im.onload=()=>im.classList.add('ok');
        im.src=`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${Y}/${((X%n)+n)%n}`;}
      im.style.left=c*256+'px';im.style.top=r*256+'px';frag.appendChild(im);}
    old.forEach(i=>i.remove());sat.appendChild(frag);
    drawLine();onScroll();}
  let plen=0;
  function drawLine(){if(!G||!line||line.length<3){path.setAttribute('d','');dot.setAttribute('cx',-99);plen=0;return;}
    const pts=line.map(p=>[(tx(p[1],G.z)-G.x0)*256,(ty(p[0],G.z)-G.y0)*256]);
    path.setAttribute('d','M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L'));
    try{plen=path.getTotalLength();}catch(e){plen=0;}
    path.style.strokeDasharray='1';path.style.strokeDashoffset=RM?'0':'1';
    if(!RM){path.getBoundingClientRect();path.style.transition='stroke-dashoffset 2.6s cubic-bezier(.45,.05,.2,1) .5s';requestAnimationFrame(()=>path.style.strokeDashoffset='0');}}
  // punto rosso che fa il giro (un giro ogni ~7 s)
  let t0=performance.now(),scale=1;
  function lap(now){if(plen&&!RM&&hero.getBoundingClientRect().bottom>0){const f=((now-t0)/7000)%1;try{const p=path.getPointAtLength(f*plen);dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.setAttribute('r',(6/scale).toFixed(2));}catch(e){}}
    else if(plen&&RM){try{const p=path.getPointAtLength(0);dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);}catch(e){}}
    requestAnimationFrame(lap);}
  requestAnimationFrame(lap);
  // ---- effetto allo scorrimento: la vista scende sulla pista, il nome si allarga e svanisce ----
  const sm=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  let ticking=false;
  function onScroll(){if(ticking)return;ticking=true;requestAnimationFrame(()=>{ticking=false;
    const vh=hero.querySelector('.hx-stick').clientHeight||innerHeight,span=Math.max(1,hero.offsetHeight-vh),p=RM?0:Math.max(0,Math.min(1,(scrollY-hero.offsetTop)/span));
    if(G){const vw=innerWidth,s0=Math.max(vw/2/Math.min(G.cx,G.W-G.cx),vh/2/Math.min(G.cy,G.H-G.cy),1);scale=s0*(1+1.7*sm(0,1,p));
      const tr=`translate(${(vw/2-G.cx*scale).toFixed(1)}px,${(vh/2-G.cy*scale).toFixed(1)}px) scale(${scale.toFixed(4)})`;sat.style.transform=svg.style.transform=tr;}
    word.style.transform=`translateY(-58%) scale(${(1+.55*sm(0,.8,p)).toFixed(4)})`;word.style.opacity=(1-sm(.15,.62,p)).toFixed(3);word.style.filter=p>.02?`blur(${(sm(.1,.62,p)*10).toFixed(1)}px)`:'';
    hero.querySelectorAll('.hx-nav,.hx-foot,.hx-down,.hx-cred').forEach(x=>x.style.opacity=(1-sm(.05,.4,p)).toFixed(3));
    fade.style.opacity=sm(.72,1,p).toFixed(3);});}
  addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',()=>{key='';build();});
  // ---- numeri grandi che si mettono a fuoco e contano ----
  const N={};let seenN=false;
  function count(v,to,dec,unit){const from=N[v.dataset.k]??(seenN?to:0);N[v.dataset.k]=to;const d0=performance.now(),D=RM?0:1100;v.classList.remove('blur');void v.offsetWidth;if(!RM)v.classList.add('blur');
    const step=now=>{const f=D?Math.min(1,(now-d0)/D):1,e=1-Math.pow(1-f,3),x=from+(to-from)*e;v.innerHTML=x.toFixed(dec).replace('.',window.TC_DEC||',')+unit;if(f<1)requestAnimationFrame(step);};requestAnimationFrame(step);}
  let pending=null;
  const io='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;e.target.classList.add('in');io.unobserve(e.target);
    if(e.target.id==='hx-n'){seenN=true;if(pending){const p=pending;pending=null;wx(p);}}
    if(e.target.id==='hx-end'){const ep=el('hx-ep');if(ep&&!RM){ep.style.transition='stroke-dashoffset 2.4s cubic-bezier(.45,.05,.2,1)';ep.style.strokeDashoffset='0';}}}),{threshold:.18}):null;
  // ---- dati ----
  function set(t,example){if(!t||t.lat==null)return;center=[t.lat,t.lon];if(!example){line=null;}
    el('hx-place').innerHTML=`${esc(t.name||'')}<small>${example?T.ex:esc(t.city||'')}</small>`;
    const s=el('hx-len');if(s)s.textContent='';const es=el('hx-s1');if(es)es.textContent=example?T.s1:`${t.name}${t.city?' · '+t.city:''}`;
    if(example)el('hx-live').innerHTML='';
    build();}
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function track(t){if(!t)return;let l=t.mainLine;if((!l||l.length<4)&&t.shape&&t.shape.length)l=t.shape.slice().sort((a,b)=>b.length-a.length)[0];
    if(l&&l.length>3){line=l;let a=1e9,b=-1e9,c=1e9,d=-1e9;l.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1]);});center=[(a+b)/2,(c+d)/2];key='';build();endLine(l);}
    const s=el('hx-len'),m=t.aci&&t.aci.m?t.aci.m:(t.lenKm?Math.round(t.lenKm*1000):null);if(s)s.textContent=m?m.toLocaleString(window.TC_LOC||'it-IT')+' m':'';}
  function endLine(l){const sv=el('hx-esvg'),ep=el('hx-ep'),e0=el('hx-ep0'),ed=el('hx-ed');if(!sv||!ep)return;
    const lat0=l[0][0],kx=Math.cos(lat0*Math.PI/180);let a=1e9,b=-1e9,c=1e9,d=-1e9;const P=l.map(p=>[p[1]*kx,-p[0]]);P.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1]);});
    const w=b-a||1e-9,h=d-c||1e-9,S=100/Math.max(w,h*1.4);const VW=w*S,VH=h*S;sv.setAttribute('viewBox',`-4 -4 ${(VW+8).toFixed(1)} ${(VH+8).toFixed(1)}`);
    const dd='M'+P.map(p=>((p[0]-a)*S).toFixed(2)+' '+((p[1]-c)*S).toFixed(2)).join('L');ep.setAttribute('d',dd);e0.setAttribute('d',dd);try{let bg='',n=sv;while(n&&n.nodeType===1){const c=getComputedStyle(n).backgroundColor;if(c&&!/rgba\(0, 0, 0, 0\)|transparent/.test(c)){bg=c;break;}n=n.parentElement;}e0.style.stroke=bg||getComputedStyle(document.body).backgroundColor;}catch(e){}
    ep.style.strokeDasharray='1';if(!el('hx-end').classList.contains('in')&&!RM)ep.style.strokeDashoffset='1';
    try{const q=ep.getPointAtLength(0);ed.setAttribute('cx',q.x);ed.setAttribute('cy',q.y);ed.setAttribute('r',(Math.max(VW,VH)/55).toFixed(2));}catch(e){}}
  function wx(S){if(!S)return;if(!seenN&&io){pending=S;}
    const i=S.ni,s=S.S[i];if(!s)return;let pr=0;for(let k=i;k<Math.min(S.S.length,i+4);k++)pr+=S.S[k].pr||0;
    const V={asph:[s.asph,0,'<sup>°</sup>'],ta:[s.ta,0,'<sup>°</sup>'],ws:[s.ws,0,`<sup>${T.km}</sup>`],pr:[pr,1,'<sup>mm</sup>']};
    if(seenN||!io)document.querySelectorAll('#hx-n .v').forEach(v=>{const x=V[v.dataset.k];if(x&&x[0]!=null&&isFinite(x[0]))count(v,+x[0],x[1],x[2]);});
    const f=(v,d)=>v==null||!isFinite(v)?'—':(+v).toFixed(d).replace('.',window.TC_DEC||',');
    el('hx-live').innerHTML=`<span>${T.lA} <b>${f(s.asph,0)}°</b></span><span>${T.lT} <b>${f(s.ta,0)}°</b></span><span>${T.lW} <b>${f(s.ws,0)} ${T.km}</b></span><span>${pr>=0.05?T.lR+' <b>'+f(pr,1)+' mm</b>':T.none}</span>`;}
  // le schede dello strumento compaiono mettendosi a fuoco
  if(io&&!RM){['hx-n','hx-intro','hx-end'].forEach(id=>{const x=el(id);if(x)io.observe(x);});
    const io2=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io2.unobserve(e.target);}}),{threshold:.04,rootMargin:'0px 0px -4% 0px'});
    document.querySelectorAll('.wrap>.card,.wrap>.grid>.card,.wrap>section.card').forEach(c=>{if(c.getBoundingClientRect().top>innerHeight){c.classList.add('rv');io2.observe(c);}});
    setTimeout(()=>document.querySelectorAll('.rv:not(.in)').forEach(c=>{if(c.getBoundingClientRect().top<innerHeight)c.classList.add('in');}),2500);}
  else{['hx-n','hx-intro','hx-end'].forEach(id=>{const x=el(id);if(x)x.classList.add('in');});seenN=true;}
  return{set,track,wx,_g:()=>G};
})();
