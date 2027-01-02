// Da un progetto di Pianta a un piano di Dove sta: muri, stanze e aperture diventano un disegno leggero,
// i mobili che possono contenere cose diventano "posti".
import * as G from './geom.js';
import { DA_PIANTA, SFONDO, tipo } from './tipi.js';
import { figli, quanteIn } from './modello.js';

const r1 = v => Math.round(v * 10) / 10;
const punti = poly => poly.map(p => [r1(p.x), r1(p.y)]);

/** Restituisce { disegno, mobili: [{ chiave, nome, tipo, x, y, w, d, rot }] }. */
export function converti(doc) {
  if (!doc || !Array.isArray(doc.walls) || !Array.isArray(doc.nodes)) throw new Error('Non è un progetto di Pianta');
  doc = { openings: [], rooms: [], items: [], ...doc };
  const ang = G.wallCorners(doc);
  const veri = doc.walls.filter(w => !w.virtual);
  const muri = veri.map(w => punti(G.wallPolygon(ang.get(w.id))));
  const stanze = G.matchRooms(doc, G.findRooms(doc, ang)).map((f, i) => ({
    id: f.label ? f.label.id : 's' + i, nome: (f.label && f.label.name) || '', poly: punti(f.inner), colore: i % 8,
  }));
  const aperture = [];
  for (const w of veri) {
    const c = ang.get(w.id);
    for (const { o, s0, s1 } of G.wallOpenings(doc, w)) {
      const W = (s, q) => { const p = G.toWorld(c, s, q); return [r1(p.x), r1(p.y)]; };
      const a = { t: /window|french/.test(o.type) ? 'f' : 'p', q: [W(s0, c.h), W(s1, c.h), W(s1, -c.h), W(s0, -c.h)] };
      if (o.type === 'door' || o.type === 'door2') {
        const v = o.swing === 'R' ? -1 : 1;
        const ante = o.type === 'door2' ? [[s0, 1, (s1 - s0) / 2], [s1, -1, (s1 - s0) / 2]] : [o.hinge === 'b' ? [s1, -1, s1 - s0] : [s0, 1, s1 - s0]];
        // ogni anta: cardine, punta aperta, fine dell'arco, raggio, verso dell'arco SVG
        a.a = ante.map(([s, k, l]) => [...W(s, v * c.h), ...W(s, v * (c.h + l)), ...W(s + k * l, v * c.h), r1(l), v * k > 0 ? 0 : 1]);
      }
      aperture.push(a);
    }
  }
  const arredi = [], mobili = [], conta = {};
  for (const it of doc.items) {
    const base = { x: r1(it.x), y: r1(it.y), w: r1(it.w), d: r1(it.d), rot: Math.round(it.rot || 0) };
    const t = DA_PIANTA[it.kind];
    if (t) { conta[t] = (conta[t] || 0) + 1; mobili.push({ chiave: it.id, tipo: t, nome: it.name || tipo(t).nome + (conta[t] > 1 ? ' ' + conta[t] : ''), ...base }); }
    if (t && it.h) mobili.at(-1).h = r1(it.h);
    if (t && it.doors) mobili.at(-1).ante = it.doors;
    if (!t && SFONDO[it.kind]) arredi.push({ t: SFONDO[it.kind], ...base });
  }
  arredi.sort((a, b) => (b.t === 'tappeto') - (a.t === 'tappeto'));
  return { disegno: { stanze, muri, aperture, arredi }, mobili };
}

/**
 * Modifiche per creare o aggiornare un piano. All'aggiornamento un mobile resta lo stesso posto (stesso id), quindi il
 * contenuto non si perde. Vince Pianta solo su cio' che in Pianta e' cambiato dall'ultima volta ("p0", "n0"): quello che e' stato
 * spostato o rinominato qui resta. Un mobile sparito da Pianta si toglie se e' vuoto; altrimenti prende "sparito" e
 * l'app chiede di riposizionare le cose. Se ricompare (un annulla in Pianta) torna come prima.
 */
export function modifichePiano(stato, idPiano, doc, { nome, ordine, origine }, ora = Date.now()) {
  const { disegno, mobili } = converti(doc);
  const vecchio = stato.piani?.[idPiano], m = {};
  for (const s of disegno.stanze) s.n0 = s.nome;
  if (vecchio) {
    const prima = JSON.parse(vecchio.disegno || '{}').stanze || [];
    for (const s of disegno.stanze) {
      const [x, y] = [s.poly.reduce((t, p) => t + p[0], 0) / s.poly.length, s.poly.reduce((t, p) => t + p[1], 0) / s.poly.length];
      const v = prima.find(q => q.id === s.id && s.nome) || prima.find(q => G.pointInPoly({ x, y }, q.poly.map(p => ({ x: p[0], y: p[1] }))));
      if (v) { s.colore = v.colore; if (!s.nome || v.n0 === s.nome) s.nome = v.nome; }
    }
    m[`piani/${idPiano}/disegno`] = JSON.stringify(disegno);
    m[`piani/${idPiano}/origine`] = origine;
  } else m[`piani/${idPiano}`] = { nome, ordine, origine, disegno: JSON.stringify(disegno) };
  const nuovi = new Set();
  for (const { chiave, ...mob } of mobili) {
    const id = `${idPiano}_${chiave}`, p0 = [mob.x, mob.y, mob.w, mob.d, mob.rot].join(), gia = stato.posti?.[id]; nuovi.add(id);
    if (gia) {
      if (gia.p0 !== p0) { for (const k of ['x', 'y', 'w', 'd', 'rot']) m[`posti/${id}/${k}`] = mob[k]; m[`posti/${id}/p0`] = p0; }
      for (const k of ['h', 'ante']) if (mob[k] && gia[k] !== mob[k]) m[`posti/${id}/${k}`] = mob[k];
      if (gia.sparito) m[`posti/${id}/sparito`] = null;
    } else if (!vecchio?.tolti?.[id]) m[`posti/${id}`] = { ...mob, piano: idPiano, pianta: true, p0 };
  }
  const spariti = [];
  for (const [id, p] of Object.entries(stato.posti || {})) {
    if (p.piano !== idPiano || !p.pianta || nuovi.has(id)) continue;
    const cose = quanteIn(stato, id);
    if (!cose && !figli(stato, id).length) m[`posti/${id}`] = null;
    else if (!p.sparito) { m[`posti/${id}/sparito`] = ora; if (cose) spariti.push(id); }
  }
  return { modifiche: m, spariti, mobili: mobili.length, stanze: disegno.stanze.length };
}
