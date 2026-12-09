// TrackCast Kart · sito + ponte radar in un solo Cloudflare Worker (pubblicato da GitHub a ogni modifica)
//   tutto il resto -> i file del sito (index.html ecc.)
//   /dpc/...       -> https://radar-api.protezionecivile.it/...                  (elenco e link dei fotogrammi radar/satellite)
//   /dpcs3/...     -> https://s3-prod-dpc-radar.s3.eu-south-1.amazonaws.com/...  (file radar e satellite)
// Il browser non può leggere direttamente i dati della Protezione Civile: il Worker li va a prendere per lui.
// PIANO PRO (facoltativo): con le variabili SUPABASE_URL e SUPABASE_ANON_KEY il radar avanzato resta solo per chi è Pro.

const SITI_AMMESSI = [/\.github\.io$/, /\.workers\.dev$/, /\.netlify\.app$/, /^localhost$/, /^127\.0\.0\.1$/];
const PRO_CACHE = new Map();

function cors(req) {
  const o = req.headers.get('Origin') || '';
  let ok = false;
  try { const h = new URL(o).hostname; ok = SITI_AMMESSI.some(r => r.test(h)); } catch (e) {}
  return {
    'Access-Control-Allow-Origin': ok ? o : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, Authorization',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

async function isPro(req, env) {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return false;
  const c = PRO_CACHE.get(token);
  if (c && c.until > Date.now()) return c.pro;
  let pro = false;
  try {
    const r = await fetch(env.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/is_pro', {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: '{}',
    });
    pro = r.ok && (await r.json()) === true;
  } catch (e) {}
  PRO_CACHE.set(token, { pro, until: Date.now() + 5 * 60e3 });
  if (PRO_CACHE.size > 5000) PRO_CACHE.clear();
  return pro;
}

async function ponte(req, env, u) {
  const h = cors(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  const target = u.pathname.startsWith('/dpc/')
    ? 'https://radar-api.protezionecivile.it/' + u.pathname.slice(5) + u.search
    : 'https://s3-prod-dpc-radar.s3.eu-south-1.amazonaws.com/' + u.pathname.slice(7) + u.search;
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && !(await isPro(req, env)))
    return new Response(JSON.stringify({ error: 'pro', message: 'Radar avanzato riservato al piano Pro' }), { status: 402, headers: { ...h, 'Content-Type': 'application/json' } });
  const fwd = new Headers();
  const ct = req.headers.get('Content-Type'); if (ct) fwd.set('Content-Type', ct);
  const rg = req.headers.get('Range'); if (rg) fwd.set('Range', rg);
  if (target.includes('radar-api')) fwd.set('Origin', 'https://' + u.hostname);
  const r = await fetch(target, { method: req.method, headers: fwd, body: req.method === 'POST' ? await req.text() : undefined });
  const out = new Response(r.body, r);
  for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
  out.headers.set('Cache-Control', 'no-store');
  return out;
}

// /lt-check?url=...  -> dice solo se un sito di live timing si lascia mostrare dentro un altro sito (non scarica né inoltra la pagina)
async function ltCheck(req, u) {
  const h = { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  let t; try { t = new URL(u.searchParams.get('url') || ''); } catch (e) { return new Response('{"error":"url"}', { status: 400, headers: h }); }
  if (!/^https?:$/.test(t.protocol)) return new Response('{"error":"url"}', { status: 400, headers: h });
  try {
    const r = await fetch(t.toString(), { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 TrackCast-check' }, signal: AbortSignal.timeout(8000) });
    try { r.body && r.body.cancel(); } catch (e) {}
    const xfo = (r.headers.get('X-Frame-Options') || '').toLowerCase();
    const csp = r.headers.get('Content-Security-Policy') || '';
    const fa = (csp.match(/frame-ancestors([^;]*)/i) || [, ''])[1].trim().toLowerCase();
    const blocked = /deny|sameorigin/.test(xfo) || (fa && !/(^|\s)\*(\s|$)|https:/.test(fa));
    return new Response(JSON.stringify({ ok: r.ok, status: r.status, final: r.url, https: r.url.startsWith('https:'), blocked: !!blocked }), { headers: h });
  } catch (e) { return new Response(JSON.stringify({ error: 'fetch', message: String(e && e.message || e) }), { headers: h }); }
}

// /eu-kart?cc=XX -> tutti i kartodromi mappati su OpenStreetMap in una nazione europea (per mettere le piste sul tracciato vero).
// La richiesta a Overpass la fa il server una volta sola e la tiene in cache 30 giorni: il telefono riceve solo l'elenco già pronto.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function euKart(req, u, ctx) {
  const h = { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' };
  const cc = (u.searchParams.get('cc') || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return new Response('{"error":"cc"}', { status: 400, headers: h });
  const key = new Request('https://cache.trackcast/eu-kart/v1/' + cc);
  const hit = await caches.default.match(key);
  if (hit) { const r = new Response(hit.body, hit); Object.entries(h).forEach(([k, v]) => r.headers.set(k, v)); r.headers.set('X-Cache', 'HIT'); return r; }
  const q = `[out:json][timeout:120];area["ISO3166-1"="${cc}"][admin_level=2]->.a;(nwr["sport"="karting"](area.a);way["highway"="raceway"]["name"~"[Kk]art"](area.a););out center tags;`;
  let j = null, err = '';
  for (const ep of OVERPASS) {
    try {
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'TrackCast-Kart/1.0 (track--cast.giovannitoso.workers.dev)' }, signal: AbortSignal.timeout(110000) });
      if (!r.ok) { err = 'HTTP ' + r.status; continue; }
      j = await r.json(); if (j && j.elements) break; j = null;
    } catch (e) { err = String(e && e.message || e); }
  }
  if (!j) return new Response(JSON.stringify({ error: 'overpass', message: err }), { status: 502, headers: { ...h, 'Cache-Control': 'no-store' } });
  const els = j.elements.map(e => { const t = e.tags || {}, la = e.center ? e.center.lat : e.lat, lo = e.center ? e.center.lon : e.lon;
    return la == null ? null : [+la.toFixed(6), +lo.toFixed(6), t.name || '', t.highway === 'raceway' ? 1 : 0, (t.indoor === 'yes' || t.building) ? 1 : 0]; }).filter(Boolean);
  const body = JSON.stringify({ cc, at: Date.now(), els });
  const res = new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=2592000' } });
  if (els.length) ctx && ctx.waitUntil ? ctx.waitUntil(caches.default.put(key, res.clone())) : await caches.default.put(key, res.clone());
  return new Response(body, { headers: { ...h, 'Cache-Control': 'public, max-age=86400', 'X-Cache': 'MISS' } });
}

// /rvtile?p=/v2/radar/<id>&z=7&x=..&y=.. -> tessera radar RainViewer (Universal Blue, 512 px, senza smussatura) dallo stesso indirizzo del sito,
// così il browser può leggerne i pixel per la matrice delle piste all'estero. Le tessere di un fotogramma non cambiano: cache 1 giorno.
async function rvTile(req, u, ctx) {
  const h = { ...cors(req) };
  const p = u.searchParams.get('p') || '', z = +u.searchParams.get('z'), x = +u.searchParams.get('x'), y = +u.searchParams.get('y');
  if (!/^\/v2\/radar\/[A-Za-z0-9_-]{4,40}$/.test(p) || !(z >= 0 && z <= 7) || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= (1 << z) || y >= (1 << z))
    return new Response('bad request', { status: 400, headers: h });
  const src = `https://tilecache.rainviewer.com${p}/512/${z}/${x}/${y}/2/0_0.png`;
  const key = new Request('https://cache.trackcast/rv/' + p + '/' + z + '/' + x + '/' + y);
  const hit = await caches.default.match(key);
  if (hit) { const r = new Response(hit.body, hit); Object.entries(h).forEach(([k, v]) => r.headers.set(k, v)); return r; }
  const r = await fetch(src, { headers: { 'User-Agent': 'TrackCast-Kart/1.0 (track--cast.giovannitoso.workers.dev)' } });
  if (!r.ok) return new Response('upstream ' + r.status, { status: 502, headers: { ...h, 'Cache-Control': 'no-store' } });
  const buf = await r.arrayBuffer();
  const res = new Response(buf, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
  if (ctx && ctx.waitUntil) ctx.waitUntil(caches.default.put(key, res.clone())); else await caches.default.put(key, res.clone());
  return new Response(buf, { headers: { ...h, 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
}

// /ia-curva: ricostruzione fotorealistica di un punto della pista partendo dalla vista 3D e dalla foto satellitare vera del punto.
// La chiave sta SOLO nei segreti di Cloudflare (GEMINI_API_KEY oppure OPENAI_API_KEY), mai nella pagina. Massimo 15 immagini al giorno per indirizzo.
async function iaCurva(req, env, ctx) {
  // accetta anche il nome scritto con maiuscole/minuscole diverse o con spazi (GEMINI_API_KEY, gemini_api_key, "GEMINI API KEY"…)
  if (env) { const pick = re => { const k = Object.keys(env).find(n => re.test(n.trim())); return k ? String(env[k]).trim() : ''; };
    env = Object.assign({}, env, { GEMINI_API_KEY: env.GEMINI_API_KEY || pick(/^gemini[\s_-]*api[\s_-]*key$/i), OPENAI_API_KEY: env.OPENAI_API_KEY || pick(/^openai[\s_-]*api[\s_-]*key$/i) }); }
  const h = { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  // aprendo /ia-curva nel browser si vede se il sito trova la chiave (solo sì/no, mai la chiave)
  if (req.method === 'GET') return new Response(JSON.stringify({ ia_gratis_cloudflare: !!(env && env.AI), chiave_gemini_trovata: !!(env && env.GEMINI_API_KEY), chiave_openai_trovata: !!(env && env.OPENAI_API_KEY),
    altri_nomi_trovati: Object.keys(env || {}).filter(k => /gemini|openai|google|api/i.test(k) && !['GEMINI_API_KEY', 'OPENAI_API_KEY'].includes(k)) }, null, 1), { headers: h });
  if (req.method !== 'POST') return new Response('{"error":"metodo"}', { status: 405, headers: h });
  if (!env || !(env.AI || env.GEMINI_API_KEY || env.OPENAI_API_KEY)) return new Response('{"error":"non configurato"}', { status: 503, headers: h });
  const len = +(req.headers.get('content-length') || 0); if (len > 6e6) return new Response('{"error":"troppo grande"}', { status: 413, headers: h });
  const ip = req.headers.get('cf-connecting-ip') || 'x', day = new Date().toISOString().slice(0, 10), key = new Request('https://cache.trackcast/ia/' + day + '/' + ip);
  const hit = await caches.default.match(key); const used = hit ? +(await hit.text()) : 0;
  if (used >= 15) return new Response('{"error":"limite giornaliero"}', { status: 429, headers: h });
  let b; try { b = await req.json(); } catch (e) { return new Response('{"error":"json"}', { status: 400, headers: h }); }
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(b.img || ''); if (!m) return new Response('{"error":"immagine"}', { status: 400, headers: h });
  const clean = v => String(v || '').replace(/[^\p{L}\p{N} ,.'°-]/gu, '').slice(0, 120);
  const ma = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(b.aerial || ''); // foto satellitare vera della curva (vista dall'alto, senso di marcia verso l'alto)
  const refs = ma ? 'Image 1 is a 3D view of the real place built from satellite photos and terrain. Image 2 is the real top-down aerial photo of the same corner, with the driving direction pointing up. ' : 'The image is a 3D view of the real place built from satellite photos and terrain. ';
  const prompt = refs + `Create an ultra-realistic photograph taken at this go-kart circuit (${clean(b.track)}), camera low at driver eye level on the track looking along the driving direction into the ${clean(b.curve)}. ` +
    `Stay faithful to the reference images: same track width and corner shape, kerbs only where they are visible in the aerial photo (with their real colours), same run-off areas, grass, gravel, fences, tyre walls, trees, buildings and grandstands in the same positions. Do not invent elements that are not in the references. ` +
    `${clean(b.time)}, ${clean(b.sky)}, wind about ${+b.wind || 0} km/h. Real asphalt texture with rubber marks on the racing line, natural lighting and shadows, 35mm lens, high detail. No text, no logos, no people, no karts.`;
  const blob = mm => new Blob([Uint8Array.from(atob(mm[2]), c => c.charCodeAt(0))], { type: 'image/' + mm[1] });
  let out = null, err = '';
  // 1) Cloudflare Workers AI (gratis fino a 10.000 "neuroni" al giorno): FLUX.2 klein con la vista 3D come immagine di riferimento
  const m512 = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(b.img512 || '');
  if (env.AI && m512) {
    const flux = async two => {
      const fd = new FormData(); fd.append('prompt', two ? prompt : prompt.replace(/Image 2 is[^.]*\. /, '').replace('Image 1 is', 'The image is')); fd.append('width', '1024'); fd.append('height', '688'); fd.append('steps', '4');
      fd.append('input_image_0', blob(m512), 'vista.jpg');
      if (two) fd.append('input_image_1', blob(ma), 'foto-aerea.jpg');
      const fr = new Response(fd);
      return env.AI.run('@cf/black-forest-labs/flux-2-klein-9b', { multipart: { body: fr.body, contentType: fr.headers.get('content-type') } });
    };
    for (const two of ma ? [true, false] : [false]) { // con la foto aerea; se il modello la rifiuta, solo con la vista 3D
      try { const res = await flux(two); if (res && res.image) { out = res.image; break; } err = 'Workers AI: risposta vuota'; }
      catch (e) { err = 'Workers AI: ' + String(e && e.message || e); if (/neuron|quota|4006|limit/i.test(err)) break; }
    }
  }
  if (!out && env.GEMINI_API_KEY) { // Google Gemini (Nano Banana): immagine + testo in una sola richiesta
    const model = env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/' + m[1], data: m[2] } }].concat(ma ? [{ inline_data: { mime_type: 'image/' + ma[1], data: ma[2] } }] : []) }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } }) });
      const j = await r.json().catch(() => ({}));
      const part = ((((j.candidates || [])[0] || {}).content || {}).parts || []).find(p => (p.inline_data || p.inlineData) && (p.inline_data || p.inlineData).data);
      if (r.ok && part) out = (part.inline_data || part.inlineData).data; else err = ((j.error && j.error.message) || ('Gemini HTTP ' + r.status));
    } catch (e) { err = 'rete Gemini'; }
  }
  if (!out && !env.OPENAI_API_KEY) return new Response(JSON.stringify({ error: String(err || 'nessun servizio').slice(0, 200) }), { status: 502, headers: h });
  if (out) {
    const put = caches.default.put(key, new Response(String(used + 1), { headers: { 'Cache-Control': 'max-age=90000' } }));
    if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
    return new Response(JSON.stringify({ b64: out }), { headers: h });
  }
  const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  const fd = new FormData(); fd.append('model', 'gpt-image-1'); fd.append('prompt', prompt); fd.append('size', '1536x1024'); fd.append('quality', 'medium');
  fd.append('image[]', new Blob([bin], { type: 'image/' + m[1] }), 'vista.' + (m[1] === 'png' ? 'png' : 'jpg'));
  if (ma) fd.append('image[]', blob(ma), 'foto-aerea.jpg');
  let r; try { r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY }, body: fd }); }
  catch (e) { return new Response('{"error":"rete"}', { status: 502, headers: h }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.data || !j.data[0] || !j.data[0].b64_json) return new Response(JSON.stringify({ error: (j.error && j.error.message || ('HTTP ' + r.status)).slice(0, 200) }), { status: 502, headers: h });
  const put = caches.default.put(key, new Response(String(used + 1), { headers: { 'Cache-Control': 'max-age=90000' } }));
  if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
  return new Response(JSON.stringify({ b64: j.data[0].b64_json }), { headers: h });
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/dpc/') || u.pathname.startsWith('/dpcs3/')) return ponte(req, env, u);
    if (u.pathname === '/lt-check') return ltCheck(req, u);
    if (u.pathname === '/eu-kart') return euKart(req, u, ctx);
    if (u.pathname === '/rvtile') return rvTile(req, u, ctx);
    if (u.pathname === '/ia-curva') return iaCurva(req, env, ctx);
    if (u.pathname === '/ponte') return new Response('TrackCast Kart · ponte radar attivo', { headers: { 'Content-Type': 'text/plain; charset=utf-8', ...cors(req) } });
    const res = await env.ASSETS.fetch(req);
    // la pagina del sito non resta in memoria: ogni modifica pubblicata si vede subito
    if ((res.headers.get('Content-Type') || '').includes('text/html')) {
      const out = new Response(res.body, res);
      out.headers.set('Cache-Control', 'no-cache');
      return out;
    }
    return res;
  },
};
