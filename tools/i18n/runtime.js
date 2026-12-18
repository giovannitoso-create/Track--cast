// ---- Lingua della pagina (italiano / inglese) ----
// La pagina è scritta in italiano. Con l'inglese, un traduttore sostituisce i testi visibili usando il dizionario __TC_EN
// (frasi intere prima, poi pezzi di frase), anche quando la pagina si aggiorna da sola, nei titoli, nei suggerimenti,
// nelle finestre di avviso e nei testi disegnati nei grafici. Numeri e date passano al formato inglese.
(function(){
  let L=null;try{L=JSON.parse(localStorage.getItem('tc_lang'));}catch(e){}
  if(L!=='it'&&L!=='en')L=(navigator.language||'it').toLowerCase().startsWith('it')?'it':'en';
  window.TC_LANG=L;window.TC_LOC=L==='en'?'en-GB':'it-IT';window.TC_DEC=L==='en'?'.':',';
  document.documentElement.lang=L;
  window.tcSetLang=function(l){try{localStorage.setItem('tc_lang',JSON.stringify(l));}catch(e){}location.reload();};
  if(L!=='en'){window.tcTr=s=>s;return;}
  const D=window.__TC_EN||{},cache=new Map();
  // parole singole che compaiono anche nei nomi delle piste: tradotte solo quando sono tutto il testo
  const KEEP=new Set(['Pista','Italia','Sole','Mare','Lago','Kartodromo','Circuito','Nuovo','Trevi','Arcobaleno','Paradiso','Winner','Azzurra','PISTA','ITALIA']);
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const parts=Object.keys(D).filter(k=>k.length>=3&&!KEEP.has(k)).sort((a,b)=>b.length-a.length);
  // il confine di parola serve solo dove la frase inizia o finisce con una lettera o una cifra
  const AN=/^[\p{L}\p{N}]/u,ANe=/[\p{L}\p{N}]$/u,LB='(?<![\\p{L}\\p{N}\\-.@/])',LA='(?![\\p{L}\\p{N}\\-@/])';
  const RE=parts.length?new RegExp(parts.map(k=>(AN.test(k)?LB:'')+esc(k)+(ANe.test(k)?LA:'')).join('|'),'gu'):null;
  const IT=/[A-Za-zÀ-ÿ]{2}/;
  function tr(s){if(!s||!IT.test(s))return s;const c=cache.get(s);if(c!==undefined)return c;
    const lead=s.match(/^\s*/)[0],trail=s.match(/\s*$/)[0],t=s.trim().replace(/\s+/g,' ');let o;
    if(D[t]!==undefined)o=lead+D[t]+trail;
    else o=RE?s.replace(RE,m=>D[m]??m):s;
    o=o.replace(/\bda (N|NE|E|SE|S|SW|W|NW|SO|O|NO)\b/g,(m,d)=>'from '+({SO:'SW',O:'W',NO:'NW'}[d]||d)).replace(/(\d)' fa\b/g,"$1' ago").replace(/(\d) ?(h|min|s) fa\b/g,'$1 $2 ago');
    if(cache.size>8000)cache.clear();cache.set(s,o);return o;}
  window.tcTr=tr;
  const SKIP=/^(SCRIPT|STYLE|TEXTAREA|CODE|PRE|NOSCRIPT)$/,ATTR=['placeholder','title','aria-label','alt'],mine=new WeakMap();
  const skipEl=el=>{for(let e=el;e&&e.nodeType===1;e=e.parentElement){if(SKIP.test(e.tagName)||e.isContentEditable||e.getAttribute('translate')==='no'||e.classList.contains('notranslate'))return true;}return false;};
  function doText(n){if(mine.get(n)===n.data)return;if(n.parentElement&&skipEl(n.parentElement))return;const o=tr(n.data);if(o!==n.data)n.data=o;mine.set(n,n.data);}
  function doAttr(el){if(skipEl(el))return;for(const a of ATTR){const v=el.getAttribute&&el.getAttribute(a);if(v){const o=tr(v);if(o!==v)el.setAttribute(a,o);}}
    if(el.tagName==='INPUT'&&(el.type==='button'||el.type==='submit')&&el.value){const o=tr(el.value);if(o!==el.value)el.value=o;}}
  function walk(root){if(root.nodeType===3){doText(root);return;}if(root.nodeType!==1&&root.nodeType!==11)return;if(root.nodeType===1){if(SKIP.test(root.tagName))return;doAttr(root);}
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n;while((n=w.nextNode())){if(n.nodeType===3)doText(n);else doAttr(n);}}
  let tt=null;const fixTitle=()=>{const o=tr(document.title);if(o!==document.title)document.title=o;};
  const mo=new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')doText(m.target);else if(m.type==='attributes')doAttr(m.target);else m.addedNodes.forEach(walk);}
    clearTimeout(tt);tt=setTimeout(fixTitle,50);});
  const start=()=>{walk(document.body);fixTitle();mo.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTR});
    const t=document.querySelector('title');if(t)new MutationObserver(fixTitle).observe(t,{childList:true,characterData:true,subtree:true});};
  if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
  // finestre di avviso e testi disegnati nei grafici
  const A=window.alert.bind(window),C=window.confirm.bind(window),P=window.prompt.bind(window);
  window.alert=m=>A(tr(String(m)));window.confirm=m=>C(tr(String(m)));window.prompt=(m,d)=>P(tr(String(m)),d);
  try{const f=CanvasRenderingContext2D.prototype.fillText,st=CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.fillText=function(s,...a){return f.call(this,typeof s==='string'?tr(s):s,...a);};
    CanvasRenderingContext2D.prototype.strokeText=function(s,...a){return st.call(this,typeof s==='string'?tr(s):s,...a);};}catch(e){}
})();
