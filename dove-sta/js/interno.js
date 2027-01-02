// Com'e' fatto dentro un mobile: colonne affiancate, ognuna con scomparti dall'alto in basso. Funzioni pure.
//
// Ogni scomparto e' un posto con { in, t, col, lar, ordine, alt, auto, nome }, alt e lar = altezza e larghezza della colonna in proporzione;
// t = r ripiano, c cassetto, a appendiabiti, v sportello;
// s = sopra il mobile, g = sotto. "auto" dice che il nome lo decide la posizione; se l'utente lo cambia resta il suo.
// Le scatole (posti senza t) non fanno parte della struttura. Vale anche dentro uno scomparto: uno sportello puo' avere ripiani.
import { figli, coseIn, dentro } from './modello.js';

export const PEZZI = { r: { nome: 'Ripiano', alt: 1 }, c: { nome: 'Cassetto', alt: .8 }, a: { nome: 'Appeso', alt: 2.6 }, v: { nome: 'Sportello', alt: 2 }, s: { nome: 'Sopra', alt: 1 }, g: { nome: 'Sotto', alt: 1 } };
/** "^ r a | c c c": ^ sopra, _ sotto, | nuova colonna, numero dopo la lettera = altezza. */
export function daModello(testo) {
  const b = { sopra: null, sotto: null, col: [[]] };
  for (const p of testo.split(/\s+/)) {
    if (p === '^') b.sopra = { t: 's' }; else if (p === '_') b.sotto = { t: 'g' }; else if (p === '|') b.col.push([]);
    else if (p) b.col.at(-1).push({ t: p[0], alt: +p.slice(1) || PEZZI[p[0]].alt });
  }
  b.col = b.col.filter(c => c.length); return b;
}
const MODELLI = {
  cassettiera: ['c c c', 'c c c c', 'c c c c c', 'c c c | c c c', 'c c c c | c c c c', '^ c c c'],
  comodino: ['^ c', '^ c c', '^ c c c', '^ c r', '^ r c', '^ v'],
  libreria: ['r r r r', 'r r r r r', 'r r r r | r r r r', 'r r r r | r r r r | r r r r', 'r r r v | r r r v', 'r r | r r'],
  scaffale: ['r r r', 'r r r r', 'r r r r r', 'r r r r | r r r r', '^ r r r r'],
  banco: ['^ _', '^ c c', '^ c c c _', '^ c | c | c', '^ c c c | v'],
  scrivania: ['^ c', '^ c c c', '^ c | c', '^ c c c | c c c', '^ c | c | c', '^ _'],
  archivio: ['c c', 'c c c', 'c c c c', 'c c c | c c c'],
  credenza: ['v | v', 'v | v | v', 'c v | c v', 'c v | c v | c v', 'c c c | v | v', '^ v | v'],
  base: ['c c c', 'c v', 'v', 'r r', 'v | v', 'c c c | v'],
  pensile: ['r', 'r r', 'r r r', 'r r | r r', 'v | v'],
  frigo: ['r r r c', 'r r r r c c', 'r r r c v', 'r r r c c c c'],
  lavello: ['v', 'v | v', 'c v', 'c c'],
  fornelli: ['c', 'v c', 'v'],
  lavabo: ['c', 'c c', 'v', 'v | v', 'c | c', '^ c c'],
  lavatrice: ['^', '^ c', 'v'],
  mobiletv: ['v | v', 'v | v | v', 'c | c | c', 'r v | r v', '^ c | c'],
  mensola: ['r', 'r r', 'r r r', 'r | r'],
  letto: ['_', 'c | c', 'c c | c c', 'v'],
  divano: ['_', 'v'],
  tavolo: ['^', '^ c', '^ c | c', '^ r'],
  scatola: ['r r', 'r | r', 'r | r | r'],
  altro: ['r r', 'r r r', 'c c', 'c c c', 'v', 'v | v'],
  dentro: ['r r', 'r r r', 'r r r r', 'c c', 'r | r', 'a r'],
};
/** Modelli pronti per un mobile. L'armadio parte dalle sue ante: due ante fanno di solito un vano. */
export function modelli(p) {
  if (p.in) return MODELLI.dentro;
  if (p.tipo !== 'armadio') return MODELLI[p.tipo] || MODELLI.altro;
  const n = Math.max(1, Math.min(6, Math.round((p.ante || p.w / 50) / 2))), rip = k => Array(k).fill(n > 1 ? 'r r r r r' : 'r r r r').join(' | '), ast = (k, c) => Array(k).fill(c).join(' | ');
  const l = n === 1 ? ['r a r', 'r a c c', 'r r r r', 'r a | r r r r', 'a', '^ r a r'] : [`${ast(n - 1, 'r a r')} | ${rip(1)}`, `${ast(n - 1, 'r a c c')} | ${rip(1)}`, ast(n, 'r a r'), ast(n, 'r a c c'), rip(n), ast(n, 'a')];
  return [...new Set(l)];
}

const VECCHI = { cassetto: 'c', cassettone: 'c', ripiano: 'r', anta: 'v' };
const tipoDi = p => p.t || VECCHI[p.tipo] || (p.tipo && !/^scatol/.test(p.tipo) ? 'r' : null);
export const eParte = p => !!tipoDi(p);
export const scatole = (stato, id) => figli(stato, id).filter(p => !eParte(p));
/** La struttura di un posto, o null se non e' ancora descritta. */
export function interno(stato, id) {
  const parti = figli(stato, id).filter(eParte); if (!parti.length) return null;
  const b = { sopra: null, sotto: null, col: [] }, col = new Map();
  parti.forEach((p, i) => {
    const t = tipoDi(p), c = { id: p.id, t, alt: p.alt || PEZZI[t].alt, nome: p.nome, mio: !(p.auto || (!p.t && /^(ripiano|cassetto|cassettone|anta) \d+$/i.test(p.nome))) };
    if (t === 's') b.sopra = c; else if (t === 'g') b.sotto = c;
    else { const k = p.col ?? (!p.t && t === 'v' ? i : 0); if (!col.has(k)) col.set(k, Object.assign([], { lar: p.lar || 1 })); col.get(k).push(c); }
  });
  b.col = [...col].sort((x, y) => x[0] - y[0]).map(x => x[1]); return b;
}
const lato = (i, n) => (n === 1 ? '' : n === 2 ? [' a sinistra', ' a destra'][i] : n === 3 ? [' a sinistra', ' al centro', ' a destra'][i] : `, colonna ${i + 1}`);
/** Nome breve (nella colonna) e intero di uno scomparto. */
export function nomi(b, c, i) {
  const x = b.col[c][i]; if (x.mio && x.nome) return [x.nome, x.nome];
  const uguali = b.col[c].filter(y => y.t === x.t), breve = PEZZI[x.t].nome + (uguali.length > 1 ? ' ' + (uguali.indexOf(x) + 1) : ''); return [breve, breve + lato(c, b.col.length)];
}
/** Passa a un altro modello riusando gli scomparti che ci sono gia': prima stessa posizione, poi stesso tipo. Il contenuto li segue. */
export function riusa(vecchia, nuova) {
  if (!vecchia) return nuova;
  const presi = new Set(), prendi = (n, v) => { if (v && !n.id && v.t === n.t && !presi.has(v)) { presi.add(v); Object.assign(n, { id: v.id, nome: v.nome, mio: v.mio }); } };
  nuova.col.forEach((c, k) => { for (const t of 'rcav') { const v = (vecchia.col[k] || []).filter(x => x.t === t); c.filter(x => x.t === t).forEach((x, i) => prendi(x, v[i])); } });
  for (const n of nuova.col.flat()) prendi(n, vecchia.col.flat().find(v => v.t === n.t && !presi.has(v)));
  for (const k of ['sopra', 'sotto']) if (nuova[k]) prendi(nuova[k], vecchia[k]); else nuova[k] = vecchia[k];
  return nuova;
}
/** Modifiche per salvare la struttura. Le cose in uno scomparto tolto restano nel mobile, da precisare. */
export function salvaInterno(stato, id, b, nuovoId) {
  const m = {}, tenuti = new Set(), finale = {}; let sciolte = 0, ordine = 0;
  const metti = (x, nome, col, lar = 1) => {
    const d = { nome, t: x.t, col, alt: Math.round(x.alt * 100) / 100 || 1, ordine: ++ordine, auto: !x.mio || null, lar: Math.round(lar * 100) === 100 ? null : Math.round(lar * 100) / 100 }, k = x.id || nuovoId(); tenuti.add(k);
    if (!x.id) { for (const c of ['auto', 'lar']) if (d[c] === null) delete d[c]; m[`posti/${k}`] = { ...d, in: id }; } else for (const [c, v] of Object.entries(d)) if ((stato.posti[k]?.[c] ?? null) !== v) m[`posti/${k}/${c}`] = v;
  };
  if (b.sopra) metti({ alt: 1, ...b.sopra }, b.sopra.mio ? b.sopra.nome : 'Sopra', -1);
  b.col.forEach((c, k) => c.forEach((x, i) => metti(x, nomi(b, k, i)[1], k, c.lar)));
  if (b.sotto) metti({ alt: 1, ...b.sotto }, b.sotto.mio ? b.sotto.nome : 'Sotto', 99);
  for (const p of figli(stato, id)) {
    if (!eParte(p) || tenuti.has(p.id)) continue;
    const via = new Set(dentro(stato, p.id)), salve = new Set();
    for (const q of via) if (q !== p.id && !eParte(stato.posti[q]) && !salve.has(stato.posti[q].in)) { for (const z of dentro(stato, q)) salve.add(z); m[`posti/${q}/in`] = id; }
    for (const q of via) if (!salve.has(q)) m[`posti/${q}`] = null;
    for (const o of coseIn(stato, p.id)) if (!salve.has(o.posto)) { m[`oggetti/${o.id}/posto`] = id; sciolte++; }
  }
  if (stato.posti[id].intero && (b.col.length || b.sopra || b.sotto)) m[`posti/${id}/intero`] = null;
  return { modifiche: m, sciolte };
}
/** Mobili importati o aggiunti di cui non si sa ancora com'e' fatto l'interno. */
export const daDescrivere = stato => Object.entries(stato.posti || {}).filter(([id, p]) => !p.in && p.x != null && !p.sparito && !p.intero && !interno(stato, id)).map(([id, p]) => ({ id, ...p }));
/** Cose messe genericamente in un mobile che invece ha scomparti. */
export const daPrecisare = stato => Object.entries(stato.oggetti || {}).filter(([, o]) => stato.posti?.[o.posto] && !stato.posti[o.posto].in && !stato.posti[o.posto].sparito && interno(stato, o.posto)).map(([id, o]) => ({ id, ...o }));
