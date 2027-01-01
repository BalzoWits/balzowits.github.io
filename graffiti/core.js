// Parte pura (anche in node): muri, ordine dei pezzi, filtri, distanze.
export const TIPI = { pezzo: 'Pezzo', throwup: 'Throw-up', tag: 'Tag', murale: 'Murale', stencil: 'Stencil o poster', sticker: 'Sticker', altro: 'Altro' };

export function distanza(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}
export const metri = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} km`;

/** Anno in cui è stato fatto il pezzo; se non si sa, quello della foto. */
export const annoDi = p => p.anno || new Date(p.scattata).getFullYear();

/** { id: pezzo } -> muri. I pezzi di un muro vanno dal più recente al più vecchio; la posizione è quella del primo caricato. */
export function muri(dati) {
  const m = new Map();
  for (const [id, p] of Object.entries(dati || {})) {
    if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number') continue;
    if (!m.has(p.muro)) m.set(p.muro, { id: p.muro, pezzi: [] });
    m.get(p.muro).pezzi.push({ ...p, id });
  }
  for (const w of m.values()) {
    const capo = w.pezzi.reduce((a, b) => b.creato < a.creato ? b : a);
    Object.assign(w, { capo, lat: capo.lat, lng: capo.lng, via: capo.via || '', citta: capo.citta || '' });
    w.pezzi.sort((a, b) => annoDi(b) - annoDi(a) || b.scattata - a.scattata || b.creato - a.creato);
  }
  return [...m.values()];
}

/** Crew di un pezzo, una o più: si separano con lo spazio; se c'è una virgola valgono le virgole (per i nomi con spazi, «I Neri, WKS»). */
export function crewDi(testo) {
  const t = String(testo ?? ''), visti = new Set();
  return (t.includes(',') ? t.split(',') : t.split(/\s+/)).map(x => x.trim().replace(/\s+/g, ' ')).filter(x => x && !visti.has(piano(x)) && visti.add(piano(x)));
}
/** Come si salva: «WKS, TKA»; un nome solo ma con spazi tiene la virgola in fondo, così resta intero. */
export const crewTesto = testo => { const v = crewDi(testo); return v.length === 1 && v[0].includes(' ') ? `${v[0]},` : v.join(', '); };
/** Come si mostra nel campo mentre si scrive: con gli spazi, o con le virgole se un nome contiene spazi. */
export const crewCampo = testo => { const v = crewDi(testo); return v.some(x => x.includes(' ')) ? crewTesto(testo) : v.join(' '); };
/** Tutte le crew sulla mappa, una volta sola ciascuna. */
export function tutteLeCrew(tutti) {
  const m = new Map();
  for (const w of tutti) for (const p of w.pezzi) for (const c of crewDi(p.crew)) if (!m.has(piano(c))) m.set(piano(c), c);
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}

export const piano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function passa(p, muro, f) {
  if (f.stato === 'visibili' && p.buff) return false;
  if (f.stato === 'spariti' && !p.buff) return false;
  if (f.tipo && p.tipo !== f.tipo) return false;
  if (f.anno && annoDi(p) !== +f.anno) return false;
  if (f.crew && !crewDi(p.crew).some(x => piano(x) === piano(f.crew))) return false;
  if (f.miei && p.uid !== f.miei) return false;
  const q = piano(f.testo);
  if (!q) return true;
  const t = piano([p.tag, p.crew, p.note, p.firma, TIPI[p.tipo], p.anno, muro.via, muro.citta].filter(Boolean).join(' '));
  return q.split(/\s+/).every(x => t.includes(x));
}

/** Muri con almeno un pezzo che passa i filtri; `mostra` = pezzo da usare come copertina. */
export function filtra(tutti, f) {
  return tutti.map(w => {
    const buoni = w.pezzi.filter(p => passa(p, w, f));
    return buoni.length ? { ...w, buoni, mostra: buoni.find(p => !p.buff) || buoni[0] } : null;
  }).filter(Boolean);
}

/** Ritaglio salvato 'x0,y0,x1,y1,gradi' (millesimi) -> oggetto, o null se non è valido. */
export function daTesto(s) {
  const [x0, y0, x1, y1, gradi = 0] = String(s).split(',').map(Number);
  return [x0, y0, x1, y1, gradi].every(Number.isFinite) && x0 >= 0 && y0 >= 0 && x1 <= 1000 && y1 <= 1000 && x1 - x0 >= 20 && y1 - y0 >= 20 && Math.abs(gradi) <= 45 ? { x0, y0, x1, y1, gradi } : null;
}
export const inTesto = t => [t.x0, t.y0, t.x1, t.y1, t.gradi].join();
/** Cornice a tinta unita attorno a un'immagine (RGBA): ritaglio senza cornice, o null. Si toglie solo se due lati opposti hanno
    lo stesso colore, così un cielo uniforme non viene scambiato per cornice. */
export function bordi(d, w, h) {
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  const px = (x, y) => (y * w + x) * 4;
  const cerca = (n, punto, da, a) => {
    const base = i => { const v = [0, 0, 0]; for (let j = da; j < a; j++) { const p = punto(i, j); for (let k = 0; k < 3; k++) v[k] += d[p + k] / (a - da); } return v; };
    const simile = (i, c) => { let no = 0; for (let j = da; j < a; j++) { const p = punto(i, j); if (Math.max(Math.abs(d[p] - c[0]), Math.abs(d[p + 1] - c[1]), Math.abs(d[p + 2] - c[2])) > 16) no++; } return no <= (a - da) * .02; };
    const c = base(0), f = base(n - 1);
    if (c.some((v, k) => Math.abs(v - f[k]) > 12)) return [0, n];
    let p = 0, u = n; while (p < n && simile(p, c)) p++; while (u > p && simile(u - 1, f)) u--;
    return p && u < n && u - p >= n * .08 ? [p + 1, u - 1] : [0, n]; // un punto in più: il bordo è sfumato
  };
  [y0, y1] = cerca(h, (i, j) => px(j, i), x0, x1); [x0, x1] = cerca(w, (i, j) => px(i, j), y0, y1);
  if (x1 - x0 === w && y1 - y0 === h) return null;
  return { x0: Math.round(x0 / w * 1000), y0: Math.round(y0 / h * 1000), x1: Math.round(x1 / w * 1000), y1: Math.round(y1 / h * 1000), gradi: 0 };
}
/** Murate: pezzi affiancati, in ordine da sinistra. { id: { pezzi: 'id,id', uid, il } } -> [{ id, uid, pezzi: [id] }].
    Un pezzo sta in una murata sola (la prima creata); i pezzi eliminati si saltano, e sotto i due non è più una murata. */
export function murate(dati, pezzi) {
  const presi = new Set();
  return Object.entries(dati || {}).sort((a, b) => a[1].il - b[1].il).map(([id, m]) => {
    const v = [...new Set(String(m.pezzi).split(','))].filter(p => pezzi[p] && !presi.has(p));
    if (v.length < 2) return null;
    v.forEach(p => presi.add(p)); return { id, uid: m.uid, il: m.il, pezzi: v, tagli: Object.fromEntries(Object.entries(m.tagli || {}).map(([k, t]) => [k, daTesto(t)]).filter(([k, t]) => t && v.includes(k))) };
  }).filter(Boolean);
}

export const vicini = (tutti, punto, raggio = 30) =>
  tutti.map(w => ({ ...w, dist: distanza(w, punto) })).filter(w => w.dist <= raggio).sort((a, b) => a.dist - b.dist);

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const nuovoId = () => Date.now().toString(36).padStart(9, '0') + Array.from(crypto.getRandomValues(new Uint8Array(11)), b => ABC[b % 62]).join('');

/* ---------- località: trovate anche se scritte male («santi ilaria e denza» = Sant'Ilario d'Enza) ---------- */
const stretto = s => piano(s).replace(/[^a-z0-9]/g, '');
/** Errori di battitura fra q e l'inizio di n (o n intero), fermandosi oltre `max`. */
function errori(q, n, max, inizio) {
  let r = Array.from({ length: n.length + 1 }, (_, i) => i);
  for (let i = 1; i <= q.length; i++) {
    const s = [i];
    for (let j = 1; j <= n.length; j++) s[j] = Math.min(r[j] + 1, s[j - 1] + 1, r[j - 1] + (q[i - 1] !== n[j - 1]));
    if (Math.min(...s) > max) return Infinity;
    r = s;
  }
  return inizio ? Math.min(...r) : r[n.length];
}
/** elenco = [[nome, lat, lng], …] dal più popoloso. Restituisce { nome, lat, lng, err }: err 0 = inizia proprio così. */
export function trovaLuoghi(elenco, testo, quanti = 4) {
  const q = stretto(testo); if (q.length < 3) return [];
  const v = [], max = q.length < 5 ? 0 : Math.min(3, Math.floor(q.length / 5));
  elenco.forEach(([nome, lat, lng], i) => {
    const n = stretto(nome), err = n.startsWith(q) ? 0 : max ? Math.min(errori(q, n, max, false), errori(q, n, max, true) + .5) : Infinity;
    if (err <= max) v.push({ nome, lat, lng, err, i, esatto: n === q });
  });
  return v.sort((a, b) => b.esatto - a.esatto || a.err - b.err || a.i - b.i).slice(0, quanti);
}

/** Tag e crew già sulla mappa con una parola che inizia come il testo: [{ nome, cosa, n }], dai più frequenti. */
export function trovaFirme(tutti, testo, quanti = 4) {
  const q = piano(testo), m = new Map(); if (!q) return [];
  for (const w of tutti) for (const p of w.pezzi) for (const [v, cosa] of [[p.tag, 'Tag'], ...crewDi(p.crew).map(x => [x, 'Crew'])]) {
    const t = piano(v); if (!t || !(t.startsWith(q) || t.includes(' ' + q))) continue;
    const gia = m.get(cosa + t); if (gia) gia.n++; else m.set(cosa + t, { nome: v, cosa, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome)).slice(0, quanti);
}
