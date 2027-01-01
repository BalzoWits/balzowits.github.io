// Archivio delle foto della Mappa dei graffiti: Cloudflare Worker + bucket R2 (collegamento "FOTO").
//   GET /mini|foto|grande/<id>.jpg   tutti      GET /stato   spazio usato e limite
//   PUT /<id>      chiunque abbia un'identità Firebase, anche anonima: corpo = mini + foto + grande in fila, pesi nell'intestazione X-Pesi
//   DELETE /<id>   chi l'ha caricata o un amministratore
// Si incolla così com'è nell'editor di Cloudflare. Non contiene segreti.
const PROGETTO = 'DA-COMPILARE';                       // projectId di Firebase
const DB = 'https://DA-COMPILARE.firebasedatabase.app'; // databaseURL di Firebase
const ORIGINE = 'https://balzowits.github.io';
const LIMITE = 9.5e9;      // byte in tutto: sotto i 10 GB gratuiti di R2. Per avere più spazio si alza questo numero.
const AL_GIORNO = 100;     // pezzi al giorno per persona
const PER_RETE = 200;      // pezzi al giorno dalla stessa rete: le identità anonime si possono rifare, la rete no (sui telefoni è condivisa)
const BYTE_GIORNO = 1.5e9; // in tutto in un giorno: nessuno può riempire l'archivio in una volta
const MASSIMI = { mini: 1e5, foto: 1.5e6, grande: 8e6 };
const TIPI = Object.keys(MASSIMI), CONTO = '_conto.json';

const CORS = { 'Access-Control-Allow-Origin': ORIGINE, 'Access-Control-Allow-Methods': 'GET,PUT,DELETE', 'Access-Control-Allow-Headers': 'Authorization,X-Pesi', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
const dico = (stato, o) => new Response(JSON.stringify(o), { status: stato, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
class No extends Error { constructor(stato, codice) { super(codice); this.stato = stato; } }

/* ---------- chi sei: firma del gettone di Firebase ---------- */
let chiavi = null, prese = 0;
const byte = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const leggi = s => JSON.parse(new TextDecoder().decode(byte(s)));
async function utente(req) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  try {
    const [a, b, c] = t.split('.'), testa = leggi(a), p = leggi(b), ora = Date.now() / 1000;
    if (testa.alg !== 'RS256') throw 0;
    if (!chiavi || Date.now() - prese > 36e5 || (!chiavi.some(k => k.kid === testa.kid) && Date.now() - prese > 6e4)) {
      chiavi = (await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()).keys; prese = Date.now();
    }
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const k = await crypto.subtle.importKey('jwk', chiavi.find(x => x.kid === testa.kid), alg, false, ['verify']);
    if (!await crypto.subtle.verify(alg, k, byte(c), new TextEncoder().encode(`${a}.${b}`))) throw 0;
    if (p.aud !== PROGETTO || p.iss !== `https://securetoken.google.com/${PROGETTO}` || p.exp < ora || p.iat > ora + 60 || !p.sub) throw 0;
    return { uid: p.sub, t };
  } catch { throw new No(401, 'accesso'); }
}

/* ---------- conto dello spazio: un file solo, aggiornato solo se nel frattempo non è cambiato ---------- */
async function conta(env, cambia) {
  for (let i = 0; i < 8; i++) {
    const o = await env.FOTO.get(CONTO), c = o ? await o.json() : { byte: 0 };
    const g = new Date().toISOString().slice(0, 10);
    if (c.giorno !== g) { c.giorno = g; c.oggi = {}; c.reti = {}; c.byteOggi = 0; }
    cambia(c);
    try { if (await env.FOTO.put(CONTO, JSON.stringify(c), { onlyIf: o ? { etagMatches: o.etag } : { etagDoesNotMatch: '*' } })) return; } catch { /* troppe scritture insieme */ }
    await new Promise(r => setTimeout(r, 150 + Math.random() * 500 * (i + 1)));
  }
  throw new No(503, 'occupato');
}

async function carica(req, env, id) {
  const { uid } = await utente(req);
  const pesi = (req.headers.get('X-Pesi') || '').split(',').map(Number), tot = pesi.reduce((a, b) => a + b, 0);
  if (pesi.length !== 3 || pesi.some((n, i) => !Number.isInteger(n) || n < 100 || n > MASSIMI[TIPI[i]])) throw new No(400, 'pesi');
  if (+req.headers.get('Content-Length') > tot) throw new No(400, 'pesi');
  const gia = await env.FOTO.head(`grande/${id}`);
  if (gia) { if (gia.customMetadata?.uid === uid) return dico(200, { ok: true }); throw new No(403, 'esiste'); } // secondo tentativo dopo un errore di rete
  const corpo = await req.arrayBuffer();
  if (corpo.byteLength !== tot) throw new No(400, 'pesi');
  let da = 0;
  const pezzi = pesi.map(n => { const b = new Uint8Array(corpo, da, n); da += n; if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new No(400, 'non-jpeg'); return b; });
  // della rete si tiene solo un'impronta, cancellata il giorno dopo
  const imp = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${PROGETTO}|${new Date().toISOString().slice(0, 10)}|${req.headers.get('CF-Connecting-IP')}`)));
  const rete = Array.from(imp.subarray(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  await conta(env, c => {
    if (c.byte + tot > LIMITE) throw new No(507, 'pieno');
    if ((c.oggi[uid] || 0) >= AL_GIORNO || (c.reti[rete] || 0) >= PER_RETE) throw new No(429, 'troppi');
    if (c.byteOggi + tot > BYTE_GIORNO) throw new No(429, 'giorno-pieno');
    c.byte += tot; c.byteOggi += tot; c.oggi[uid] = (c.oggi[uid] || 0) + 1; c.reti[rete] = (c.reti[rete] || 0) + 1;
  });
  try {
    // "grande" per ultima: se c'è lei, ci sono tutte
    for (let i = 0; i < 3; i++) await env.FOTO.put(`${TIPI[i]}/${id}`, pezzi[i], { httpMetadata: { contentType: 'image/jpeg' }, customMetadata: { uid } });
  } catch (e) {
    await env.FOTO.delete(TIPI.map(t => `${t}/${id}`)); await conta(env, c => { c.byte -= tot; });
    throw e;
  }
  return dico(200, { ok: true });
}

async function elimina(req, env, id) {
  const { uid, t } = await utente(req), ci = (await Promise.all(TIPI.map(x => env.FOTO.head(`${x}/${id}`)))).filter(Boolean);
  if (!ci.length) return dico(200, { ok: true });
  if (ci.some(o => o.customMetadata?.uid !== uid)) {
    const r = await fetch(`${DB}/graffiti/admin/${uid}.json?auth=${encodeURIComponent(t)}`);
    if (!r.ok || await r.json() !== true) throw new No(403, 'non-tua');
  }
  await env.FOTO.delete(ci.map(o => o.key));
  await conta(env, c => { c.byte = Math.max(0, c.byte - ci.reduce((s, o) => s + o.size, 0)); });
  return dico(200, { ok: true });
}

async function mostra(req, env, chiave) {
  const o = await env.FOTO.get(chiave, { onlyIf: req.headers });
  if (!o) throw new No(404, 'manca');
  const h = { ...CORS, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: o.httpEtag, 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  return o.body ? new Response(o.body, { headers: h }) : new Response(null, { status: 304, headers: h });
}

export default {
  async fetch(req, env) {
    try {
      const via = new URL(req.url).pathname, img = via.match(/^\/(mini|foto|grande)\/([A-Za-z0-9]{20})\.jpg$/), id = via.match(/^\/([A-Za-z0-9]{20})$/)?.[1];
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      if (req.method === 'GET' && img) return await mostra(req, env, `${img[1]}/${img[2]}`);
      if (req.method === 'GET' && via === '/stato') { const o = await env.FOTO.get(CONTO); return dico(200, { byte: o ? (await o.json()).byte : 0, limite: LIMITE }); }
      if (req.method === 'PUT' && id) return await carica(req, env, id);
      if (req.method === 'DELETE' && id) return await elimina(req, env, id);
      throw new No(404, 'manca');
    } catch (e) { return dico(e.stato || 500, { errore: e.stato ? e.message : 'guasto' }); }
  },
};
