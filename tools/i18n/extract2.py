import re,json,html,sys
s=open('../../index.html').read()
# only the original app (skip the injected dictionary/runtime in head)
s=re.sub(r'<script>window\.__TC_EN=[\s\S]*?</script><script>[\s\S]*?</script>','',s,count=1)
frags=set()
def add(t):
    t=html.unescape(t);t=re.sub(r'\s+',' ',t).strip()
    if len(t)<2 or not re.search(r'[A-Za-zÀ-ÿ]{2}',t):return
    if re.search(r'="|^["#&/@]|^\(max-|\bpx\b|^\d+ \d+px|sans-serif|monospace|[<>]',t):return
    if re.search(r'[{}]|=>|\bfunction\b|\bconst\b|\breturn\b|var\(--|^https?:|rgba?\(|^[#.][\w-]+$',t):return
    if re.fullmatch(r'\s*([\w-]+\s*:\s*[^;]+;?\s*)+',t) and not re.search(r'\s\w+\s\w+\s',t):return
    if re.fullmatch(r'[a-z0-9_:\-\[\]=.*"\' ]+',t) and not re.search(r'[àèéìòù]',t) and ' ' not in t:return
    frags.add(t)
def addHtmlish(t):
    a=t.find('>');b=t.find('<')
    if a>=0 and (b<0 or a<b):t=t[a+1:]
    a=t.rfind('<');b=t.rfind('>')
    if a>=0 and a>b:t=t[:a]
    for seg in re.split(r'<[^>]*>',t):
        for x in seg.split('\\n'):add(x.replace("\\'","'").replace('\\"','"'))
    for m in re.finditer(r'\b(?:placeholder|title|aria-label|alt)="([^"]+)"',t):add(m.group(1))
REPREV=set('(,=:[!&|?{};+-*%<>~^')
def scan(js):
    i=0;n=len(js);last=''
    def skip_ws_comments(i):
        return i
    out=[]
    stack=[]  # for templates: we handle recursively
    def code(i,stop_brace=False):
        nonlocal last
        depth=0
        while i<n:
            c=js[i]
            if c in ' \t\r\n':i+=1;continue
            if js.startswith('//',i):
                j=js.find('\n',i);i=n if j<0 else j;continue
            if js.startswith('/*',i):
                j=js.find('*/',i+2);i=n if j<0 else j+2;continue
            if c in '\'"':
                j=i+1;buf=''
                while j<n and js[j]!=c:
                    if js[j]=='\\':buf+=js[j:j+2];j+=2;continue
                    if js[j]=='\n':break
                    buf+=js[j];j+=1
                addHtmlish(buf);i=j+1;last='a';continue
            if c=='`':
                i=template(i+1);last='a';continue
            if c=='/':
                if last=='' or last in REPREV or last=='kw':
                    j=i+1;cls=False
                    while j<n:
                        if js[j]=='\\':j+=2;continue
                        if js[j]=='[':cls=True
                        elif js[j]==']':cls=False
                        elif js[j]=='/' and not cls:break
                        elif js[j]=='\n':break
                        j+=1
                    j+=1
                    while j<n and js[j].isalpha():j+=1
                    i=j;last='a';continue
                last='/';i+=1;continue
            if c=='{':depth+=1;last='{';i+=1;continue
            if c=='}':
                if stop_brace and depth==0:return i+1
                depth-=1;last='}';i+=1;continue
            m=re.match(r'[A-Za-z_$][\w$]*',js[i:i+60])
            if m:
                w=m.group(0);last='kw' if w in('return','typeof','case','in','of','do','else','void','yield','await','delete','new') else 'a';i+=len(w);continue
            m=re.match(r'\d[\w.]*',js[i:i+40])
            if m:i+=len(m.group(0));last='a';continue
            last=c;i+=1
        return i
    def template(i):
        buf=''
        while i<n:
            c=js[i]
            if c=='\\':buf+=js[i:i+2];i+=2;continue
            if c=='`':addHtmlish(buf);return i+1
            if js.startswith('${',i):
                addHtmlish(buf);buf='';i=code(i+2,stop_brace=True);continue
            buf+=c;i+=1
        addHtmlish(buf);return i
    code(0)
body=re.sub(r'<script[\s\S]*?</script>|<style[\s\S]*?</style>','',s)
for m in re.finditer(r'>([^<]+)<',body):add(m.group(1))
for m in re.finditer(r'\b(placeholder|title|aria-label|alt)="([^"]+)"',body):add(m.group(2))
for js in re.findall(r'<script>([\s\S]*?)</script>',s):scan(js)
D=json.load(open('./en.json'))
old=set(json.load(open('./frags.json')))
new=sorted(f for f in frags if f not in D and f not in old)
json.dump(sorted(frags),open('./frags2.json','w'),ensure_ascii=False)
json.dump(new,open('./missing.json','w'),ensure_ascii=False,indent=0)
print(len(frags),'frags;',len(new),'new not seen before')
