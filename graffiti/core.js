// Parte pura (anche in node): muri, ordine dei pezzi, filtri, distanze.
export const TIPI = { tag: 'Tag', throwup: 'Throw-up', pezzo: 'Pezzo', murale: 'Murale', stencil: 'Stencil o poster', sticker: 'Sticker', altro: 'Altro' };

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

export const piano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function passa(p, muro, f) {
  if (f.stato === 'visibili' && p.buff) return false;
  if (f.stato === 'spariti' && !p.buff) return false;
  if (f.tipo && p.tipo !== f.tipo) return false;
  if (f.anno && annoDi(p) !== +f.anno) return false;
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
  for (const w of tutti) for (const p of w.pezzi) for (const [k, cosa] of [['tag', 'Tag'], ['crew', 'Crew']]) {
    const t = piano(p[k]); if (!t || !(t.startsWith(q) || t.includes(' ' + q))) continue;
    const v = m.get(k + t); if (v) v.n++; else m.set(k + t, { nome: p[k], cosa, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome)).slice(0, quanti);
}
