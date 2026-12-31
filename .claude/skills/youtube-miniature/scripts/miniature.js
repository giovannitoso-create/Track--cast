// Uso: node miniature.js miniature.json cartella-uscita
const fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const [, , lista, uscita] = process.argv;
if (!lista || !uscita) { console.error('Uso: node miniature.js miniature.json cartella-uscita'); process.exit(1); }
const base = path.dirname(path.resolve(lista));
const voci = JSON.parse(fs.readFileSync(lista, 'utf8'));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TIPI = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };
const dati = f => {
  const p = path.resolve(base, f), tipo = TIPI[path.extname(p).toLowerCase()];
  if (!tipo) throw new Error(`Formato immagine non supportato: ${f}`);
  return `data:image/${tipo};base64,${fs.readFileSync(p).toString('base64')}`;
};
const STILI = ['sinistra', 'basso', 'confronto'];

function html(v) {
  const stile = v.stile || 'sinistra', accento = v.accento || '#e10600';
  if (!STILI.includes(stile)) throw new Error(`Stile sconosciuto: ${stile} (validi: ${STILI.join(', ')})`);
  if (!/^#[0-9a-f]{6}$/i.test(accento)) throw new Error(`Accento non valido: ${accento}`);
  const foto = [v.immagine, stile === 'confronto' && v.immagine2].filter(Boolean)
    .map(f => `<img src="${dati(f)}">`).join('');
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{width:1280px;height:720px;overflow:hidden;background:#15171c;position:relative;font-family:"Arial Black","Liberation Sans",Arial,sans-serif}
.f{position:absolute;inset:0;display:flex;gap:10px;background:${foto ? '#fff' : '#15171c'}}.f img{flex:1;min-width:0;height:100%;object-fit:cover}
.o{position:absolute;inset:0}.sinistra .o{background:linear-gradient(90deg,#000d 0,#0008 45%,#0000 72%)}
.basso .o,.confronto .o{background:linear-gradient(0deg,#000d 0,#0006 38%,#0000 60%)}
.t{position:absolute;color:#fff;font-weight:900;line-height:1;letter-spacing:-.02em;overflow-wrap:normal}
.sinistra .t{left:60px;top:60px;width:620px;height:600px;display:flex;align-items:center}
.basso .t,.confronto .t{left:60px;bottom:50px;width:960px;height:270px;display:flex;align-items:flex-end}
.t span{border-left:18px solid ${accento};padding-left:28px}
</style><body class="${stile}"><div class="f">${foto}</div><div class="o"></div><div class="t"><span>${esc(v.testo)}</span></div>`;
}

(async () => {
  fs.mkdirSync(uscita, { recursive: true });
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    const fatti = [];
    for (const v of voci) {
      if (!/^[\w-]+$/.test(v.nome || '')) throw new Error(`Nome non valido: ${v.nome}`);
      await p.setContent(html(v), { waitUntil: 'load' });
      // il testo piu' grande che entra nel riquadro
      await p.evaluate(() => {
        const t = document.querySelector('.t'), s = t.firstElementChild;
        for (let n = 170; n >= 40; n -= 4) {
          s.style.fontSize = n + 'px';
          if (s.scrollWidth <= t.clientWidth && s.offsetWidth <= t.clientWidth && s.offsetHeight <= t.clientHeight) break;
        }
      });
      const f = path.join(uscita, v.nome + '.png');
      await p.screenshot({ path: f });
      if (fs.statSync(f).size > 2e6) {
        fs.unlinkSync(f);
        const j = f.replace(/png$/, 'jpg');
        await p.screenshot({ path: j, type: 'jpeg', quality: 88 });
        fatti.push(j);
      } else fatti.push(f);
    }
    await p.setViewportSize({ width: 200 * fatti.length + 20, height: 135 });
    await p.setContent(`<body style="margin:10px;background:#fff;display:flex;gap:16px">` + fatti.map(f =>
      `<img width="184" height="104" src="data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}">`).join(''), { waitUntil: 'load' });
    await p.screenshot({ path: path.join(uscita, 'controllo.png') });
    fatti.forEach(f => console.log(f, Math.round(fs.statSync(f).size / 1024) + ' KB'));
  } finally { await b.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
