import json,importlib.util,re
D={}
import glob,os
for i in sorted(int(os.path.basename(f)[1:-3]) for f in glob.glob('t[0-9]*.py')):
    sp=importlib.util.spec_from_file_location(f't{i}',f't{i}.py');m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m)
    for k,v in m.T.items():
        k2=' '.join(k.replace("\\'","'").split());v=' '.join(v.split())
        if k2!=v: D[k2]=v
D.update({"Lingua":"Language","Piste":"Tracks","pioggia (colore = mm/h)":"rain (colour = mm/h)"})
# senza punteggiatura iniziale (". I modelli…" → "I modelli…")
import re as _re
for k,v in list(D.items()):
    m=_re.match(r'^[.,:;)]\s+(.+)$',k)
    if m and m.group(1) not in D: D[m.group(1)]=_re.sub(r'^[.,:;)]\s+','',v)
# varianti minuscole e MAIUSCOLE
for k,v in list(D.items()):
    if k[:1].isupper() and k[1:2].islower() and len(k.split())<=4:
        lk=k[0].lower()+k[1:]
        if lk not in D: D[lk]=v[0].lower()+v[1:] if v[:1].isupper() and not v[:2].isupper() else v
    if len(k)<=32 and k.upper()!=k and k.upper() not in D: D[k.upper()]=v.upper()
json.dump(D,open('en.json','w'),ensure_ascii=False)
rt=open('runtime.js').read()
rt=rt.replace("  if(L!=='en'){window.tcTr=s=>s;return;}","""  document.addEventListener('DOMContentLoaded',()=>{const w=document.getElementById('langsw');if(!w)return;w.querySelectorAll('button').forEach(b=>{b.classList.toggle('on',b.dataset.l===L);b.onclick=()=>{if(b.dataset.l!==L)window.tcSetLang(b.dataset.l);};});});
  if(L!=='en'){window.tcTr=s=>s;return;}""")

import hashlib
dj=json.dumps(D,ensure_ascii=False)
open('../../i18n-en.js','w').write('// TrackCast · dizionario italiano → inglese (generato da tools/i18n/build.py)\nwindow.__TC_EN='+dj+';\n')
ver=hashlib.md5(dj.encode()).hexdigest()[:8]
# il dizionario (circa 200 KB) si scarica solo con la pagina in inglese
loader="(function(){var L=null;try{L=JSON.parse(localStorage.getItem('tc_lang'))}catch(e){}if(L!=='it'&&L!=='en')L=(navigator.language||'it').toLowerCase().indexOf('it')===0?'it':'en';if(L==='en')document.write('<script src=\"i18n-en.js?v="+ver+"\"><\\/script>');})();"
blob='<!--i18n--><script>'+loader+'</script><script>'+rt+'</script><!--/i18n-->'
p='../../index.html';s=open(p).read()
if '<!--i18n-->' in s: s=re.sub(r'<!--i18n-->[\s\S]*?<!--/i18n-->',lambda m:blob,s,count=1)
else:
    s=re.sub(r'<script>window\.__TC_EN=[\s\S]*?</script><script>[\s\S]*?</script>',lambda m:blob,s,count=1)
open(p,'w').write(s);print(len(D),'entries',len(blob)//1024,'KB')
