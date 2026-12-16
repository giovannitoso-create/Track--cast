import json,importlib.util,re
D={}
for i in range(1,8):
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
rt=rt.replace("'(?<![\\\\p{L}\\\\p{N}])(?:'+parts.map(esc).join('|')+')(?![\\\\p{L}\\\\p{N}])'","'(?<![\\\\p{L}\\\\p{N}\\\\-.@/])(?:'+parts.map(esc).join('|')+')(?![\\\\p{L}\\\\p{N}\\\\-@/])'")
assert '\\\\-.@/' in rt
blob='<!--i18n--><script>window.__TC_EN='+json.dumps(D,ensure_ascii=False).replace('</','<\\/')+';</script><script>'+rt+'</script><!--/i18n-->'
p='../../index.html';s=open(p).read()
if '<!--i18n-->' in s: s=re.sub(r'<!--i18n-->[\s\S]*?<!--/i18n-->',lambda m:blob,s,count=1)
else:
    s=re.sub(r'<script>window\.__TC_EN=[\s\S]*?</script><script>[\s\S]*?</script>',lambda m:blob,s,count=1)
open(p,'w').write(s);print(len(D),'entries',len(blob)//1024,'KB')
