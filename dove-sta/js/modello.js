// Funzioni pure sui dati della casa: modifiche, percorso di un posto, ricerca. Nessun accesso a pagina o rete.
//
// stato = { info: { nome }, piani: { id: { nome, ordine, disegno, origine } },
//   posti:   { id: { nome, tipo, piano, x, y, w, d, rot, pianta, p0, sparito } | { nome, in: <posto>, ordine, t, col, alt, auto } },  (scomparti: vedi interno.js)
//   oggetti: { id: { nome, posto, qta, tag, note, foto, prestito: { a, quando }, storia: { <ora>: <percorso> }, agg } } }
// Le modifiche sono mappe "percorso/con/barre" -> valore (null = elimina), come gli update di Firebase.
import { pointInPoly } from './geom.js';

export const nuovoId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const clona = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
/** Applica le modifiche e restituisce quelle che le annullano. */
export function applica(stato, modifiche) {
  const inversa = {};
  for (const [via, val] of Object.entries(modifiche)) {
    const k = via.split('/'), fine = k.pop(); let o = stato; const catena = [];
    for (const s of k) { if (o[s] == null || typeof o[s] !== 'object') { if (val === null) { o = null; break; } o[s] = {}; } catena.push([o, s]); o = o[s]; }
    if (!o) continue;
    inversa[via] = o[fine] === undefined ? null : clona(o[fine]);
    if (val === null) { delete o[fine]; for (const [p, s] of catena.reverse()) if (!Object.keys(p[s]).length) delete p[s]; } else o[fine] = clona(val);
  }
  return inversa;
}

/** Catena dal mobile fino al posto indicato. */
export function catena(stato, id) {
  const r = [], visti = new Set();
  while (id && stato.posti?.[id] && !visti.has(id)) { visti.add(id); r.unshift({ id, ...stato.posti[id] }); id = stato.posti[id].in; }
  return r;
}
const memo = new Map();
export function leggiDisegno(piano) {
  const t = piano?.disegno; if (!t) return { stanze: [] };
  if (!memo.has(t)) { if (memo.size > 30) memo.clear(); try { memo.set(t, { stanze: [], ...JSON.parse(t) }); } catch { memo.set(t, { stanze: [] }); } }
  return memo.get(t);
}
export function stanzaDi(stato, mobile) {
  if (!mobile || mobile.x == null) return null;
  return leggiDisegno(stato.piani?.[mobile.piano]).stanze.find(s => pointInPoly(mobile, s.poly.map(p => ({ x: p[0], y: p[1] })))) || null;
}
/** ["Primo piano", "Studio", "Scrivania", "Cassetto 1"] */
export function percorso(stato, id, { piano = true } = {}) {
  const c = catena(stato, id); if (!c.length) return [];
  const st = stanzaDi(stato, c[0]);
  return [piano && stato.piani?.[c[0].piano]?.nome, st?.nome, ...c.map(p => p.nome)].filter(Boolean);
}
export const figli = (stato, id) => Object.entries(stato.posti || {}).filter(([, p]) => p.in === id).map(([k, p]) => ({ id: k, ...p })).sort((a, b) => (a.ordine || 0) - (b.ordine || 0));
export const cose = (stato, id) => Object.entries(stato.oggetti || {}).filter(([, o]) => (id ? o.posto === id : !stato.posti?.[o.posto])).map(([k, o]) => ({ id: k, ...o })).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
export function dentro(stato, id) { const r = [id]; for (let i = 0; i < r.length; i++) for (const f of figli(stato, r[i])) if (!r.includes(f.id)) r.push(f.id); return r; }
/** Quante cose ci sono in ogni mobile, comprese quelle nei cassetti. */
export function conteggi(stato) {
  const n = {};
  for (const o of Object.values(stato.oggetti || {})) { const c = catena(stato, o.posto)[0]; if (c) n[c.id] = (n[c.id] || 0) + 1; }
  return n;
}
export const pianiOrdinati = stato => Object.entries(stato.piani || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.ordine || 0) - (b.ordine || 0));

/** Tutte le cose in un posto, comprese quelle nelle sue parti. */
export const coseIn = (stato, id) => dentro(stato, id).flatMap(p => cose(stato, p));
export const quanteIn = (stato, id) => coseIn(stato, id).length;
/** Il posto sta in un mobile che nella pianta non c'e' piu'? */
export const eSparito = (stato, id) => !!catena(stato, id)[0]?.sparito;
/** Mobili spariti dalla pianta che hanno ancora cose da riposizionare. */
export const spariti = stato => Object.entries(stato.posti || {}).filter(([, p]) => p.sparito).map(([id, p]) => ({ id, ...p, cose: coseIn(stato, id) })).filter(p => p.cose.length);
/** Toglie i mobili spariti che restano vuoti dopo aver portato via queste cose. */
export function svuotati(stato, ids) {
  const m = {};
  for (const p of spariti(stato)) if (p.cose.every(o => ids.includes(o.id))) for (const q of dentro(stato, p.id)) m[`posti/${q}`] = null;
  return m;
}
/** Porta tutto da un mobile sparito a un altro posto: i cassetti con lo stesso nome si uniscono, gli altri si spostano interi. */
export function trasloca(stato, da, a, ora = Date.now()) {
  const m = {}, arrivo = figli(stato, a); let ordine = arrivo.length;
  const porta = (o, posto) => Object.assign(m, sposta(stato, o.id, posto, ora));
  for (const o of cose(stato, da)) porta(o, a);
  for (const f of figli(stato, da)) {
    const uguale = arrivo.find(x => piatto(x.nome) === piatto(f.nome));
    if (uguale) { const giu = trasloca(stato, f.id, uguale.id, ora); Object.assign(m, giu); } else { m[`posti/${f.id}/in`] = a; m[`posti/${f.id}/ordine`] = ++ordine; }
  }
  m[`posti/${da}`] = null;
  return m;
}

/** Elimina un posto con le sue parti: le cose che conteneva restano, senza posto. */
export function eliminaPosto(stato, id) {
  const m = {}; const tutti = new Set(dentro(stato, id));
  for (const p of tutti) m[`posti/${p}`] = null;
  // un mobile di Pianta tolto qui non deve tornare al prossimo aggiornamento
  const t = stato.posti[id]; if (t?.pianta && !t.sparito) m[`piani/${t.piano}/tolti/${id}`] = true;
  for (const [k, o] of Object.entries(stato.oggetti || {})) if (tutti.has(o.posto)) m[`oggetti/${k}/posto`] = null;
  return m;
}
/** Sposta una cosa ricordando dove stava (ultime 8 volte). */
export function sposta(stato, id, posto, ora = Date.now()) {
  const o = stato.oggetti[id], m = { [`oggetti/${id}/posto`]: posto || null, [`oggetti/${id}/agg`]: ora };
  const da = percorso(stato, o.posto).join(' › ');
  if (da && o.posto !== posto) {
    m[`oggetti/${id}/storia/${ora}`] = da;
    for (const k of Object.keys(o.storia || {}).sort().slice(0, -7)) m[`oggetti/${id}/storia/${k}`] = null;
  }
  return m;
}

// ---------- ricerca ----------
export const piatto = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const parole = s => piatto(s).split(/[^a-z0-9]+/).filter(Boolean);
/** Al massimo un errore di battitura (una lettera in piu', in meno, diversa o due scambiate). */
export function quasi(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const A = a.slice(i), B = b.slice(i);
  return A.slice(1) === B.slice(1) || A === B.slice(1) || A.slice(1) === B || (A[0] === B[1] && A[1] === B[0] && A.slice(2) === B.slice(2));
}
// plurali: "chiavi" trova "chiave", "documento" trova "documenti"
const radice = p => (p.length > 4 ? p.replace(/[aeiou]$/, '') : p);
function voto(q, testo) {
  let m = 0;
  for (const p of parole(testo)) {
    if (p === q) m = Math.max(m, 10); else if (p.startsWith(q)) m = Math.max(m, 8); else if (p.startsWith(radice(q))) m = Math.max(m, 7);
    else if (q.length > 2 && p.includes(q)) m = Math.max(m, 5); else if (q.length > 4 && (quasi(q, p) || quasi(q, p.slice(0, q.length)))) m = Math.max(m, 3);
  }
  return m;
}
export function cerca(stato, testo) {
  const q = parole(testo); if (!q.length) return { oggetti: [], posti: [] };
  const valuta = campi => { let tot = 0; for (const p of q) { let b = 0; for (const [t, peso] of campi) b = Math.max(b, voto(p, t) * peso); if (!b) return 0; tot += b; } return tot + (piatto(campi[0][0]).startsWith(q[0]) ? 2 : voto(q[0], parole(campi[0][0])[0] || '') / 5); };
  const ordina = l => l.filter(x => x.voto).sort((a, b) => b.voto - a.voto || a.nome.localeCompare(b.nome, 'it'));
  return {
    oggetti: ordina(Object.entries(stato.oggetti || {}).map(([id, o]) => ({ id, ...o, voto: valuta([[o.nome, 1], [o.tag, .8], [o.note, .5], [percorso(stato, o.posto).join(' '), .3], [o.prestito?.a, .5]]) }))),
    posti: ordina(Object.entries(stato.posti || {}).filter(([id]) => !eSparito(stato, id)).map(([id, p]) => ({ id, ...p, voto: valuta([[p.nome, 1], [percorso(stato, id).join(' '), .4]]) }))),
  };
}
