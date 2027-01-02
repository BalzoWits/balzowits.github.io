// Interfaccia: barra di ricerca, pianta, pannello. Lo stato dell'app e' in "A"; ogni cambiamento richiama disegna().
import { Prova, Online, ultimaCasa, ultimoUtente } from './archivio.js';
import { Mappa } from './mappa.js';
import { TIPI, tipo, disegno } from './tipi.js';
import * as M from './modello.js';
import * as I from './interno.js';
import { modifichePiano } from './pianta.js';
import { casaDiEsempio } from './esempio.js';

const $ = s => document.querySelector(s);
const SOLO_PROVA = !!window.DOVESTA_PROVA; // versione dimostrativa senza accesso
const PIANTA = 'https://balzowits.github.io/pianta/';
const touch = matchMedia('(pointer: coarse)').matches;

/** Crea un elemento. Le stringhe diventano testo, mai HTML. */
function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list' && k !== 'form') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...figli.flat(9).filter(f => f != null && f !== false)); return e;
}
const ICONE = {
  cerca: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>', piu: '<path d="M12 5v14M5 12h14"/>', indietro: '<path d="m14.5 5-7 7 7 7"/>', avanti: '<path d="m9.5 5 7 7-7 7"/>', chiudi: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-6h4v6"/>', penna: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', cestino: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>', foto: '<path d="M4 8h4l1.5-2.5h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  sposta: '<path d="M4 12h15M13 6l6 6-6 6"/>', presta: '<path d="M8 12h12M15 7l5 5-5 5M4 5v14"/>', ruota: '<path d="M19 12a7 7 0 1 1-2.5-5.4M17 3v4h-4"/>', copia: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>', centra: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', meno: '<path d="M5 12h14"/>', fatto: '<path d="m5 12.5 4.5 4.5L19 7"/>',
};
const ico = n => { const s = el('span', { className: 'ico', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24">${ICONE[n]}</svg>`; return s; };
const bot = (testo, fn, { i, c = '', ...a } = {}) => el('button', { type: 'button', className: c, onclick: fn, ...a }, i && ico(i), testo);
const miniatura = (k, w, d) => { const s = el('span', { className: 'mini', 'aria-hidden': 'true' }), t = tipo(k); w ||= t.w; d ||= t.d; const m = Math.max(w, d) + 8; s.innerHTML = `<svg viewBox="${-m / 2} ${-m / 2} ${m} ${m}"><g class="mobile ${t.tinta}">${disegno(k, w, d)}</g></svg>`; return s; };
const quante = n => (n === 1 ? '1 cosa' : `${n} cose`);
const giorno = t => { const g = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return g <= 0 ? 'oggi' : g === 1 ? 'ieri' : g < 30 ? `${g} giorni fa` : new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }); };

const A = { arch: null, piano: null, vista: { t: 'casa' }, prima: [], testo: '', modifica: false, scelto: null };
const S = () => A.arch.stato;
const online = new Online();
const mappa = new Mappa($('#mappa'), { tocca: toccato, sposta: spostato });
window.__dovesta = { A, mappa };

// ---------- avvisi e finestre ----------
let timerAvviso, scaduto, attesa;
function avviso(testo, { annulla, poi, errore } = {}) {
  scaduto?.(); scaduto = poi; clearTimeout(timerAvviso);
  const b = $('#avviso'); b.className = errore ? 'errore' : '';
  b.replaceChildren(el('span', {}, testo), annulla ? bot('Annulla', () => { scaduto = null; b.hidden = true; annulla(); }) : '');
  b.hidden = false; timerAvviso = setTimeout(() => { b.hidden = true; scaduto?.(); scaduto = null; }, errore ? 9000 : 6000);
}
const guaio = e => { console.error(e); avviso(/permission[_ ]denied/i.test(e.message) ? 'Il database non ha dato il permesso: mancano le regole di Dove sta.' : e.message, { errore: true }); };
/** Applica modifiche; con un messaggio compare anche "Annulla". */
function fai(m, testo, opz = {}) { const inv = A.arch.modifica(m); if (testo) avviso(testo, { annulla: () => A.arch.modifica(inv), ...opz }); }

/** Finestra con campi: risolve con i valori, o null se si chiude. */
function chiedi(titolo, { testo, campi = [], ok = 'Salva', pericolo } = {}) {
  return new Promise(fine => {
    const d = el('dialog', {}), corpo = campi.map(c => el('label', {}, c.nome, el(c.righe ? 'textarea' : 'input', { name: c.k, value: c.v ?? '', placeholder: c.es || '', required: !!c.serve, rows: c.righe, maxLength: 500, autocomplete: 'off' })));
    const f = el('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); esito = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, v.trim()])); if (campi.some(c => c.serve && !esito[c.k])) { esito = null; return; } d.close(); } },
      el('h2', {}, titolo), testo && el('p', {}, testo), corpo, el('div', { className: 'righe-bot' }, bot('Lascia stare', () => d.close(), { c: 'piano' }), el('button', { className: pericolo ? 'pericolo' : 'primo' }, ok)));
    let esito = null; d.append(f); document.body.append(d); d.addEventListener('close', () => { d.remove(); fine(esito); }); d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.showModal(); d.querySelector('input,textarea')?.select();
  });
}

// ---------- navigazione ----------
function vai(v, { indietro = true } = {}) { clearTimeout(attesa); if (indietro) A.prima.push(A.vista); if (A.prima.length > 30) A.prima.shift(); A.vista = v; seguiPiano(); disegna(); if (v.t === 'scegli') mappa.adatta(true); $('#pannello').scrollTop = 0; }
function torna() { A.vista = A.prima.pop() || { t: 'casa' }; if (A.vista.t === 'casa') mappa.adatta(true); seguiPiano(); disegna(); }
function aCasa() { A.prima = []; A.vista = { t: 'casa' }; A.testo = $('#cerca').value = ''; mappa.adatta(true); disegna(); }
/** Mobile sulla pianta a cui si riferisce la vista di adesso. */
function inVista() {
  const v = A.vista, id = v.t === 'posto' ? v.id : v.t === 'cosa' ? S().oggetti?.[v.id]?.posto : v.t === 'scegli' ? v.dentro : ['sparito', 'interno', 'descrivi'].includes(v.t) ? v.id : null;
  return id ? M.catena(S(), id)[0] : null;
}
function seguiPiano() { const m = inVista(); if (!m) return; if (m.piano !== A.piano) { A.piano = m.piano; ridisegnaMappa(); } if (A.vista.t !== 'scegli') requestAnimationFrame(() => mappa.vaiA(m.id)); }

function toccato(t, id) {
  if (A.modifica) { A.scelto = t ? { t, id } : null; return disegna(); }
  if (A.vista.t === 'scegli') { if (t === 'posto' && !S().posti[id].sparito) { A.vista.dentro = id; A.vista.q = ''; disegna(); } return; }
  if (t === 'posto') return A.vista.t === 'posto' && A.vista.id === id ? aCasa() : vai({ t: 'posto', id });
  if (A.vista.t !== 'casa' || A.testo) aCasa();
}
function spostato(t, id, n) {
  const q = v => Math.round(v * 10) / 10;
  if (t === 'posto') return fai(Object.fromEntries(['x', 'y', 'w', 'd'].map(k => [`posti/${id}/${k}`, q(n[k])])));
  salvaStanze(l => l.map(s => (s.id === id ? rettangolo(s, n.x - n.w / 2, n.y - n.d / 2, n.w, n.d) : s)));
}
const rettangolo = (s, x, y, w, d) => ({ ...s, rett: [x, y, w, d].map(v => Math.round(v)), poly: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(p => p.map(v => Math.round(v))) });
function salvaStanze(f, testo) { const d = M.leggiDisegno(S().piani[A.piano]); fai({ [`piani/${A.piano}/disegno`]: JSON.stringify({ ...d, stanze: f(d.stanze) }) }, testo); }

// ---------- disegno ----------
let evid = [];
function ridisegnaMappa() {
  const m = inVista(), scelto = A.modifica ? A.scelto : null;
  evid = A.modifica ? [] : m ? [m.id] : A.testo && A.ris ? [...new Set([...A.ris.oggetti.slice(0, 12).map(o => M.catena(S(), o.posto)[0]?.id), ...(A.ris.oggetti.length ? [] : A.ris.posti.slice(0, 8).map(p => M.catena(S(), p.id)[0]?.id))].filter(Boolean))] : [];
  mappa.mostra(S(), A.piano, { conta: M.conteggi(S()), scelto, evidenza: evid, modifica: A.modifica });
}
function disegna() {
  if (!A.arch || A.tira) return; // mentre si tira una maniglia niente ridisegni
  const piani = M.pianiOrdinati(S());
  if (!S().piani?.[A.piano]) A.piano = piani[0]?.id || null;
  const v = A.vista; if ((['posto', 'interno'].includes(v.t) && !S().posti?.[v.id]) || (v.t === 'cosa' && !S().oggetti?.[v.id])) A.vista = { t: 'casa' };
  if (A.vista.t === 'posto' && M.eSparito(S(), A.vista.id)) A.vista = { t: 'sparito', id: M.catena(S(), A.vista.id)[0].id };
  if (A.vista.t === 'sparito' && !(S().posti?.[A.vista.id]?.sparito && M.quanteIn(S(), A.vista.id))) { A.vista = { t: 'casa' }; A.prima = []; }
  A.ris = A.testo ? M.cerca(S(), A.testo) : null;
  document.body.classList.toggle('modifica', A.modifica); document.body.classList.toggle('vuota', !piani.length);
  ridisegnaMappa();
  const qui = evid.length && id2piani(evid);
  $('#piani').replaceChildren(...(piani.length > 1 || A.modifica ? piani : []).map(p => bot(p.nome, () => { A.piano = p.id; A.scelto = null; if (A.vista.t !== 'scegli' && !A.testo && !A.modifica) A.vista = { t: 'casa' }; disegna(); }, { c: (p.id === A.piano ? 'attivo' : '') + (qui && qui.has(p.id) ? ' trovato' : ''), 'aria-pressed': String(p.id === A.piano) })));
  const fuoco = document.activeElement?.id, pos = document.activeElement?.selectionStart, val = document.activeElement?.value, p = $('#pannello'), scorri = p.scrollTop;
  p.replaceChildren(...[(!piani.length ? pVuota : A.modifica ? pModifica : A.testo && A.vista.t === 'casa' ? pRisultati : { casa: pCasa, posto: pPosto, cosa: pCosa, sparito: pSparito, interno: pInterno, precisa: pPrecisa, descrivi: pDescrivi, scegli: pScegli, impostazioni: pImpostazioni }[A.vista.t])()].flat(9).filter(Boolean));
  p.scrollTop = scorri;
  // chi sta scrivendo nel pannello non perde il segno quando arriva un aggiornamento
  if (fuoco && p.querySelector('#' + CSS.escape(fuoco))) { const e = p.querySelector('#' + CSS.escape(fuoco)); if (val) e.value = val; e.focus({ preventScroll: true }); try { e.setSelectionRange(pos, pos); } catch { /* campi senza cursore */ } }
  linea();
}
const id2piani = ids => new Set(ids.map(i => S().posti[i]?.piano));
function linea() {
  const t = { assente: 'Senza connessione: le modifiche partono appena torna', salvo: 'Salvo…', attesa: '', ok: '', prova: SOLO_PROVA ? '' : 'Casa di esempio: niente viene salvato' }[A.arch.linea];
  $('#linea').textContent = t || ''; $('#linea').hidden = !t;
}

const testata = (titolo, sotto, ...azioni) => el('header', { className: 'testata' }, bot('', torna, { i: 'indietro', c: 'icona', 'aria-label': 'Indietro' }), el('div', {}, el('h2', {}, titolo), sotto && el('p', {}, sotto)), azioni);
function rigaCosa(o, { via = true } = {}) {
  const p = M.percorso(S(), o.posto), q = o.qta > 1 ? ` × ${o.qta}` : '';
  return el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => vai({ t: 'cosa', id: o.id }) }, el('b', {}, o.nome, q && el('span', { className: 'qta' }, q)),
    o.prestito ? el('small', { className: 'prestato' }, `Prestato a ${o.prestito.a}`) : via && M.eSparito(S(), o.posto) ? el('small', { className: 'prestato' }, `Da riposizionare, era in ${p.slice(-2).join(' › ')}`) : via ? el('small', { className: p.length ? '' : 'prestato' }, p.length ? p.join(' › ') : 'Senza posto') : o.tag && el('small', {}, o.tag)));
}
const lista = (l, opz) => el('ul', { className: 'lista' }, l.map(o => rigaCosa(o, opz)));

function pCasa() {
  const tutte = Object.entries(S().oggetti || {}).map(([id, o]) => ({ id, ...o })), senza = M.cose(S(), null), prestate = tutte.filter(o => o.prestito);
  const ultime = tutte.sort((a, b) => (b.agg || 0) - (a.agg || 0)).slice(0, 8);
  return [
    M.spariti(S()).map(p => el('button', { type: 'button', className: 'allarme', onclick: () => vai({ t: 'sparito', id: p.id }) }, el('b', {}, `«${p.nome}» non c’è più nella pianta`), el('span', {}, `${p.cose.length === 1 ? 'C’è 1 cosa' : `Ci sono ${p.cose.length} cose`} da riposizionare`))),
    ...[[I.daDescrivere(S()).length, n => (n === 1 ? 'Un mobile da descrivere' : `${n} mobili da descrivere`), 'Cassetti, ripiani, ante: un tocco ciascuno', () => vai({ t: 'descrivi', saltati: [], id: null })],
      [I.daPrecisare(S()).length, n => (n === 1 ? 'Una cosa da precisare' : `${n} cose da precisare`), 'Sai il mobile, manca lo scomparto', () => vai({ t: 'precisa' })]].filter(x => x[0]).map(([n, t, d, f]) => el('button', { type: 'button', className: 'compito', onclick: f }, el('b', {}, t(n)), el('span', {}, d), ico('avanti'))),
    campoNuova('Cosa stai mettendo via?', nome => { const id = aggiungi(nome, null); scegliPosto([id], `Dove metti «${nome}»?`, true); }),
    !tutte.length && el('p', { className: 'guida' }, 'Scrivi il nome di una cosa e scegli dove sta, oppure tocca un mobile sulla pianta per riempirlo.'),
    senza.length > 0 && el('section', {}, el('h3', {}, 'Da sistemare'), lista(senza)),
    prestate.length > 0 && el('section', {}, el('h3', {}, 'In prestito'), el('ul', { className: 'lista' }, prestate.map(o => el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => vai({ t: 'cosa', id: o.id }) }, el('b', {}, o.nome), el('small', {}, `A ${o.prestito.a}, da ${giorno(o.prestito.quando)}`)))))),
    ultime.length > 0 && el('section', {}, el('h3', {}, 'Ultime cose toccate'), lista(ultime)),
  ];
}
function campoNuova(es, fn) {
  return el('form', { className: 'nuova', onsubmit: e => { e.preventDefault(); const i = e.target.elements[0], v = i.value.trim(); if (!v) return; i.value = ''; fn(v); } },
    el('input', { id: 'nuova', placeholder: es, 'aria-label': es, maxLength: 120, autocomplete: 'off', enterkeyhint: 'done' }), el('button', { className: 'primo icona', 'aria-label': 'Aggiungi' }, ico('piu')));
}
function aggiungi(nome, posto) { const id = M.nuovoId('o'); fai({ [`oggetti/${id}`]: { nome, posto: posto || null, qta: 1, agg: Date.now() } }); return id; }

function pRisultati() {
  const { oggetti, posti } = A.ris;
  if (!oggetti.length && !posti.length) return [el('div', { className: 'niente' }, el('h2', {}, `«${A.testo}» non c’è ancora`), el('p', {}, 'Se ce l’hai in mano, segna adesso dove la metti.'), bot('Aggiungi e scegli dove', () => { const n = A.testo; A.testo = $('#cerca').value = ''; const id = aggiungi(n, null); scegliPosto([id], `Dove metti «${n}»?`, true); }, { c: 'primo', i: 'piu' }))];
  return [oggetti.length > 0 && lista(oggetti.slice(0, 60)), posti.length > 0 && el('section', {}, el('h3', {}, 'Mobili e contenitori'), el('ul', { className: 'lista' }, posti.slice(0, 12).map(rigaPosto)))];
}
const rigaPosto = p => el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => (A.vista.t === 'scegli' ? (I.interno(S(), p.id) || (!p.in && !p.intero) ? (A.vista.dentro = p.id, A.piano = M.catena(S(), p.id)[0].piano, disegna()) : A.vista.ok(p.id)) : vai({ t: 'posto', id: p.id })) }, el('b', {}, p.nome), el('small', {}, M.percorso(S(), p.id).slice(0, -1).join(' › '))));

/** Il mobile aperto, visto di fronte: ogni scomparto e' un tasto. b = struttura (salvata o in bozza); fn(scomparto, colonna, riga). */
function fronte(id, b, fn, { scelto, bozza } = {}) {
  const p = S().posti[id], radice = M.catena(S(), id)[0], piu = b.col.length > 1;
  const casella = (x, [breve, intero], c, i) => {
    const tutte = x.id && S().posti[x.id] ? M.coseIn(S(), x.id) : [], es = tutte.slice(0, 3).map(o => o.nome).join(', ');
    return el('button', { type: 'button', className: `pz ${x.t}${scelto === x ? ' scelto' : ''}`, style: x.t === 's' || x.t === 'g' ? '' : `flex-grow:${x.alt}`, 'aria-label': intero + (tutte.length ? `, ${quante(tutte.length)}` : ''), 'aria-pressed': bozza ? String(scelto === x) : null, onclick: () => fn(x, c, i) },
      el('b', {}, breve), !piu && !bozza && el('span', {}, es || 'vuoto'), tutte.length > 0 && el('i', {}, String(tutte.length)));
  };
  const righe = Math.max(1, ...b.col.map(c => c.reduce((t, x) => t + Math.max(1, x.alt), 0))), h = Math.min(430, Math.max(righe * 46, p.in ? 0 : 300 * Math.min(1.4, (p.h || 90) / (p.w || 90))));
  return el('div', { className: `mobilone ${tipo(radice.tipo).tinta}` }, b.sopra && casella(b.sopra, ['Sopra', 'Sopra']),
    b.col.length > 0 && el('div', { className: 'cassa', style: `min-height:${Math.round(h)}px` }, b.col.map((c, k) => [bozza && k > 0 && maniglia(false, b.col[k - 1], c, q => q.lar || 1, (q, n) => { q.lar = n; }, p.w && (q => Math.round(p.w * (q.lar || 1) / b.col.reduce((t, z) => t + (z.lar || 1), 0)))),
      el('div', { className: 'colonna', style: `flex-grow:${c.lar || 1}` }, c.map((x, i) => [bozza && i > 0 && maniglia(true, c[i - 1], x, q => q.alt, (q, n) => { q.alt = n; }, p.h && (q => Math.round(p.h * q.alt / c.reduce((t, z) => t + z.alt, 0)))), casella(x, I.nomi(b, k, i), k, i)]))])), b.sotto && casella(b.sotto, ['Sotto', 'Sotto']));
}
/**
 * Maniglia fra due scomparti (riga) o due colonne: si trascina, o si usa con le frecce della tastiera. Mentre si tira cambiano solo
 * le proporzioni dei due vicini; i bordi si allineano a quelli delle altre colonne e a meta'. fine() ridisegna.
 */
function maniglia(riga, a, b, leggi, scrivi, cm) {
  const e = el('div', { className: 'tira ' + (riga ? 'su-giu' : 'lati'), role: 'separator', tabIndex: 0, 'aria-orientation': riga ? 'horizontal' : 'vertical', 'aria-label': riga ? 'Trascina per cambiare le altezze' : 'Trascina per cambiare le larghezze' });
  e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${riga ? 'M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4' : 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4'}"/></svg>`;
  const lato = x => { const r = x.getBoundingClientRect(); return riga ? [r.top, r.height] : [r.left, r.width]; };
  const metti = (px, tot) => { const s = leggi(a) + leggi(b), k = px / tot; scrivi(a, s * k); scrivi(b, s * (1 - k)); for (const [x, n] of [[a, e.previousElementSibling], [b, e.nextElementSibling]]) n.style.flexGrow = leggi(x); };
  let g = null;
  e.onpointerdown = ev => {
    if (ev.button) return; ev.preventDefault(); e.setPointerCapture(ev.pointerId); const [p0, h0] = lato(e.previousElementSibling), [, h1] = lato(e.nextElementSibling), tot = h0 + h1;
    const altri = riga ? [...e.closest('.cassa').querySelectorAll('.tira.su-giu')].filter(x => x.parentNode !== e.parentNode).map(x => lato(x)[0] - p0 - 2) : [];
    g = { da: riga ? ev.clientY : ev.clientX, h0, tot, min: Math.min(riga ? 44 : 52, tot * .3), ferme: [tot / 2, ...altri] }; A.tira = true; e.classList.add('presa'); dice();
  };
  const dice = () => { const m = cm && [a, b].map(cm); e.dataset.cm = m ? (riga ? `${m[0]} / ${m[1]} cm` : `${m[0]} | ${m[1]} cm`) : ''; };
  e.onpointermove = ev => { if (!g) return; let px = g.h0 + (riga ? ev.clientY : ev.clientX) - g.da; const f = g.ferme.find(q => Math.abs(q - px) < 6); if (f != null) px = f; metti(Math.max(g.min, Math.min(g.tot - g.min, px)), g.tot); dice(); };
  e.onpointerup = e.onpointercancel = () => { if (!g) return; g = null; A.tira = false; disegna(); };
  e.onkeydown = ev => { const v = { ArrowUp: -8, ArrowLeft: -8, ArrowDown: 8, ArrowRight: 8 }[ev.key]; if (!v) return; ev.preventDefault(); const h0 = lato(e.previousElementSibling)[1], tot = h0 + lato(e.nextElementSibling)[1], min = Math.min(riga ? 44 : 52, tot * .3); metti(Math.max(min, Math.min(tot - min, h0 + v)), tot); };
  return e;
}
/** Disegnino di un modello, per sceglierlo con un tocco. */
function miniInterno(b) {
  const W = 20 + b.col.length * 20, H = 52, X = 3, l = b.col.length ? (W - 6) / b.col.length : 0, y0 = b.sopra ? 10 : 3, y1 = H - (b.sotto ? 10 : 3); let o = b.sopra ? `<path class="ss" d="M${X + 3} 5h${W - 12}"/>` : ''; if (b.sotto) o += `<path class="ss" d="M${X + 3} ${H - 4}h${W - 12}"/>`;
  o += `<rect class="cc" x="${X}" y="${y0}" width="${W - 6}" height="${y1 - y0}" rx="2"/>`;
  b.col.forEach((c, k) => { const tot = c.reduce((t, x) => t + x.alt, 0); let y = y0; c.forEach((x, i) => { const h = (y1 - y0) * x.alt / tot, x0 = X + k * l, cx = x0 + l / 2; if (x.t === 'c' || x.t === 'v') o += `<rect class="ff" x="${x0 + 1.5}" y="${y + 1.2}" width="${l - 3}" height="${h - 2.4}" rx="1"/><path class="ll" d="${x.t === 'c' ? `M${cx - 3} ${y + h / 2}h6` : `M${x0 + l - 5} ${y + h / 2 - 3}v6`}"/>`; if (x.t === 'a') o += `<path class="ll" d="M${x0 + 2} ${y + 4}h${l - 4}M${cx - 3} ${y + 4}v${h * .55}M${cx + 2} ${y + 4}v${h * .45}"/>`; if (i) o += `<path class="ll" d="M${x0} ${y}h${l}"/>`; y += h; }); if (k) o += `<path class="ll" d="M${X + k * l} ${y0}v${y1 - y0}"/>`; });
  const s = el('span', { className: 'mini', 'aria-hidden': 'true' }); s.innerHTML = `<svg class="interno" viewBox="0 0 ${W} ${H}" style="width:${W * 1.1}px">${o}</svg>`; return s;
}
const aParole = b => { const n = {}; for (const x of b.col.flat()) n[x.t] = (n[x.t] || 0) + 1; const P = { r: ['ripiano', 'ripiani'], c: ['cassetto', 'cassetti'], a: ['appendiabiti', 'appendiabiti'], v: ['sportello', 'sportelli'] }; return [...'arcv'].filter(t => n[t]).map(t => `${n[t]} ${P[t][n[t] > 1 ? 1 : 0]}`).concat(b.sopra ? 'sopra' : [], b.sotto ? 'sotto' : []).join(', '); };
/** Modelli pronti: un tocco e il mobile ha i suoi scomparti. poi() dopo la scelta. */
function scegliModello(id, poi) {
  const p = S().posti[id];
  return el('div', { className: 'modelli' }, I.modelli(p).map(t => { const b = I.daModello(t); return el('button', { type: 'button', onclick: () => { const r = I.salvaInterno(S(), id, b, () => M.nuovoId('p')); poi?.(); fai(r.modifiche, r.sciolte ? daPrec(r.sciolte) : `«${p.nome}»: ${aParole(b)}`); } }, miniInterno(b), aParole(b)); }),
    el('button', { type: 'button', onclick: () => apriEditor(id) }, ico('penna'), 'Lo disegno io'),
    !p.in && el('button', { type: 'button', onclick: () => { poi?.(); fai({ [`posti/${id}/intero`]: true }, `«${p.nome}» non è diviso`); } }, ico('meno'), 'Non è diviso'));
}
const daPrec = n => `Fatto. ${n === 1 ? '1 cosa è' : n + ' cose sono'} da precisare: lo scomparto di prima non c’è più`;
function apriEditor(id) { const b = structuredClone(I.interno(S(), id)) || I.daModello(I.modelli(S().posti[id])[0]); document.body.classList.add('alto'); vai({ t: 'interno', id, b, sel: b.col[0]?.[0] || b.sopra || b.sotto }); }
/** Editor dell'interno: si lavora su una bozza, che si salva tutta insieme. */
function pInterno() {
  const v = A.vista, { b, id } = v, p = S().posti[id], k = b.col.findIndex(c => c.includes(v.sel)), i = k < 0 ? -1 : b.col[k].indexOf(v.sel), x = v.sel;
  const fa = f => () => { f(); disegna(); }, pulito = o => ({ t: o.t, alt: o.alt });
  const togli = () => { if (k < 0) { if (b.sopra === x) b.sopra = null; else b.sotto = null; v.sel = b.col[0]?.[0] || b.sopra || b.sotto; return; } b.col[k].splice(i, 1); if (!b.col[k].length) b.col.splice(k, 1); v.sel = b.col[k]?.[Math.max(0, i - 1)] || b.col.at(-1)?.[0] || b.sopra || b.sotto || null; };
  const salva = () => { const r = I.salvaInterno(S(), id, b, () => M.nuovoId('p')); torna(); if (Object.keys(r.modifiche).length) fai(r.modifiche, r.sciolte ? daPrec(r.sciolte) : `Interno di «${p.nome}» salvato`); };
  return [
    el('div', { className: 'fissa' }, testata(`Dentro ${p.nome}`, 'Tira le freccette per le misure', bot('Salva', salva, { c: 'primo', i: 'fatto' }))),
    el('div', { className: 'modelli piccoli' }, I.modelli(p).map(t => { const n = I.daModello(t); return el('button', { type: 'button', 'aria-label': aParole(n), title: aParole(n), onclick: fa(() => { v.b = I.riusa(b, n); v.sel = v.b.col[0]?.[0] || v.b.sopra || v.b.sotto; }) }, miniInterno(n)); })),
    fronte(id, b, o => { v.sel = o; disegna(); }, { scelto: x, bozza: true }),
    x && k >= 0 && el('section', {}, el('h3', {}, I.nomi(b, k, i)[1]),
      el('div', { className: 'azioni scelta' }, [...'rcav'].map(t => bot(I.PEZZI[t].nome, fa(() => { x.t = t; x.alt = I.PEZZI[t].alt; if (!x.mio) x.nome = null; }), { c: x.t === t ? 'attivo' : '', 'aria-pressed': String(x.t === t) }))),
      el('div', { className: 'azioni' }, bot('Aggiungi sotto', fa(() => { const n = pulito(x); b.col[k].splice(i + 1, 0, n); v.sel = n; }), { i: 'piu' }), b.col[k].length > 1 && bot('Altezze uguali', fa(() => { for (const y of b.col[k]) y.alt = 1; })), i > 0 && bot('Su', fa(() => { b.col[k].splice(i, 1); b.col[k].splice(i - 1, 0, x); })), i < b.col[k].length - 1 && bot('Giù', fa(() => { b.col[k].splice(i, 1); b.col[k].splice(i + 1, 0, x); })), bot('Togli', fa(togli), { i: 'cestino' }))),
    x && k < 0 && el('div', { className: 'azioni' }, bot(`Togli «${x.t === 's' ? 'Sopra' : 'Sotto'}»`, fa(togli), { i: 'cestino' })),
    el('section', {}, el('h3', {}, 'Tutto il mobile'), el('div', { className: 'azioni' },
      b.col.length < 8 && bot('Aggiungi una colonna', fa(() => { const c = b.col[k < 0 ? b.col.length - 1 : k]?.map(pulito) || [{ t: 'r', alt: 1 }]; c.lar = b.col[k < 0 ? b.col.length - 1 : k]?.lar || 1; b.col.splice(k < 0 ? b.col.length : k + 1, 0, c); v.sel = c[0]; }), { i: 'piu' }),
      b.col.length > 1 && bot('Larghezze uguali', fa(() => { for (const c of b.col) c.lar = 1; })),
      b.col.length > 1 && k >= 0 && bot('Togli la colonna', fa(() => { b.col.splice(k, 1); v.sel = b.col[Math.max(0, k - 1)][0]; }), { i: 'cestino' }),
      !b.sopra && bot('Ci metto cose sopra', fa(() => { b.sopra = { t: 's' }; }), { i: 'piu' }), !b.sotto && bot('Ci metto cose sotto', fa(() => { b.sotto = { t: 'g' }; }), { i: 'piu' }))),
    x && el('label', {}, 'Nome dello scomparto, se vuoi dargliene uno tuo', el('input', { id: 'nome-pz', value: x.mio ? x.nome || '' : '', placeholder: k >= 0 ? I.nomi(b, k, i)[1] : x.t === 's' ? 'Sopra' : 'Sotto', maxLength: 60, autocomplete: 'off', onchange: e => { const n = e.target.value.trim(); x.nome = n || null; x.mio = !!n; disegna(); } }))];
}
/** Un mobile dopo l'altro: com'e' fatto? */
function pDescrivi() {
  const v = A.vista, tutti = I.daDescrivere(S()).filter(p => !v.saltati.includes(p.id)), ord = M.pianiOrdinati(S()).map(p => p.id);
  tutti.sort((a, b) => ord.indexOf(a.piano) - ord.indexOf(b.piano) || (M.stanzaDi(S(), a)?.nome || '').localeCompare(M.stanzaDi(S(), b)?.nome || '')); const p = tutti.find(q => q.id === v.id) || tutti[0];
  if (!p) return [testata('Finito', 'Ora ogni mobile ha i suoi scomparti'), bot('Torna alla casa', aCasa, { c: 'primo largo', i: 'fatto' })];
  const avanti = () => { v.id = null; };
  if (v.id !== p.id) { v.id = p.id; queueMicrotask(() => { if (A.vista === v) { seguiPiano(); ridisegnaMappa(); } }); }
  return [testata(p.nome, `${M.percorso(S(), p.id).slice(0, -1).join(' › ')}. ${tutti.length === 1 ? 'È l’ultimo' : `Ne mancano ${tutti.length}`}`, bot('Salta', () => { v.saltati.push(p.id); avanti(); disegna(); }, { c: 'piano' })), el('h3', {}, 'Com’è fatto dentro?'), scegliModello(p.id, avanti)];
}
function foto(via, id, chiave) {
  const box = el('div', { className: 'foto' });
  if (chiave) A.arch.leggiFoto(chiave).then(u => { if (u) box.append(el('img', { src: u, alt: 'Foto' }), bot('', () => { fai({ [`${via}/${id}/foto`]: null }, 'Foto tolta'); }, { i: 'cestino', c: 'icona', 'aria-label': 'Togli la foto' })); else box.append(el('p', {}, 'La foto si vede con la connessione.')); }, guaio);
  return box;
}
function prendiFoto(via, id) {
  const i = el('input', { type: 'file', accept: 'image/*' });
  i.onchange = async () => {
    try {
      const url = await riduci(i.files[0]), k = M.nuovoId('f'); await A.arch.salvaFoto(k, url); fai({ [`${via}/${id}/foto`]: k }, 'Foto salvata');
    } catch (e) { guaio(e); }
  };
  i.click();
}
/** Foto ridotta a 1000 px e sotto i 300 KB circa, perche' il database gratuito basti per molto tempo. */
async function riduci(file) {
  const src = URL.createObjectURL(file), im = new Image();
  try { im.src = src; await im.decode(); } catch { throw new Error('Non riesco a leggere questa immagine.'); } finally { setTimeout(() => URL.revokeObjectURL(src), 2000); }
  for (const lato of [1000, 800, 600]) for (const q of [.78, .6]) {
    const k = Math.min(1, lato / Math.max(im.naturalWidth, im.naturalHeight)), c = el('canvas', { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) });
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const u = c.toDataURL('image/jpeg', q); if (u.length < 300000) return u;
  }
  throw new Error('La foto è troppo pesante.');
}

function pPosto() {
  const id = A.vista.id, p = S().posti[id], b = I.interno(S(), id), scat = I.scatole(S(), id), cose = M.cose(S(), id), radice = M.catena(S(), id)[0];
  return [
    testata(p.nome, M.percorso(S(), id).slice(0, -1).join(' › '), bot('', () => prendiFoto('posti', id), { i: 'foto', c: 'icona', 'aria-label': 'Fotografa il contenuto' })),
    p.foto && foto('posti', id, p.foto),
    b ? fronte(id, b, x => vai({ t: 'posto', id: x.id })) : !p.in && !p.intero && el('section', {}, el('h3', {}, 'Com’è fatto dentro?'), scegliModello(id)),
    campoNuova(`Aggiungi in ${p.nome.toLowerCase()}`, nome => { if (!b) return aggiungi(nome, id); const o = aggiungi(nome, null); scegliPosto([o], `Dove metti «${nome}»?`, true, null, id); }),
    scat.length > 0 && el('section', {}, el('h3', {}, 'Scatole'), el('ul', { className: 'lista' }, scat.map(f => el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => vai({ t: 'posto', id: f.id }) }, el('b', {}, f.nome), el('small', {}, M.coseIn(S(), f.id).slice(0, 4).map(o => o.nome).join(', ') || 'vuota')))))),
    cose.length > 0 ? (b && !p.in ? el('section', {}, el('h3', {}, 'Da precisare'), el('ul', { className: 'lista' }, cose.map(o => el('li', {}, rigaPrecisa(o))))) : lista(cose, { via: false })) : !b && !scat.length && (p.in || p.intero) && el('p', { className: 'guida' }, 'Qui non hai ancora segnato niente.'),
    el('div', { className: 'azioni' },
      (b || p.intero || p.in) && bot(b ? 'Cambia l’interno' : 'Dividi all’interno', () => apriEditor(id), { i: 'penna' }),
      bot('Aggiungi una scatola', () => nuovaScatola(id), { i: 'piu' }),
      bot('Rinomina', async () => { const r = await chiedi('Rinomina', { campi: [{ k: 'n', nome: 'Nome', v: p.nome, serve: true }] }); if (r) fai({ [`posti/${id}/nome`]: r.n, ...(p.auto ? { [`posti/${id}/auto`]: null } : {}) }); }, { i: 'penna' }),
      p.in && !I.eParte(p) && bot('Sposta', () => scegliPosto(null, `Dove sposti «${p.nome}»?`, false, n => { if (n && M.dentro(S(), id).includes(n)) return avviso('Non può stare dentro se stesso.', { errore: true }); fai({ [`posti/${id}/in`]: n, [`posti/${id}/ordine`]: M.figli(S(), n).length + 1 }, `«${p.nome}» spostato con tutto il contenuto`); }), { i: 'sposta' }),
      p.in && !I.eParte(p) && bot('Elimina', () => { const su = p.in, n = M.dentro(S(), id).reduce((t, q) => t + M.cose(S(), q).length, 0); A.vista = { t: 'posto', id: su }; fai(M.eliminaPosto(S(), id), n ? `Eliminato. ${quante(n)} da sistemare` : `«${p.nome}» eliminato`); }, { i: 'cestino' }),
      !p.in && bot('Sposta sulla pianta', () => { A.modifica = true; A.scelto = { t: 'posto', id: radice.id }; disegna(); }, { i: 'sposta' })),
  ];
}
async function nuovaScatola(id) {
  const n = I.scatole(S(), id).length, r = await chiedi('Aggiungi una scatola', { testo: 'Scatole, cestini, valigette: se poi la sposti, il contenuto la segue.', ok: 'Aggiungi', campi: [{ k: 'n', nome: 'Come si chiama', v: 'Scatola' + (n ? ' ' + (n + 1) : ''), serve: true }] });
  if (r) fai({ [`posti/${M.nuovoId('p')}`]: { nome: r.n, tipo: 'scatola', in: id, ordine: 1000 + n } });
}

function pCosa() {
  const id = A.vista.id, o = S().oggetti[id], via = M.percorso(S(), o.posto), storia = Object.entries(o.storia || {}).sort((a, b) => b[0] - a[0]);
  const campo = (k, nome, es, righe) => el('label', {}, nome, el(righe ? 'textarea' : 'input', { id: 'c-' + k, value: o[k] ?? '', placeholder: es, rows: righe, maxLength: 1000, autocomplete: 'off', inputMode: k === 'qta' ? 'numeric' : 'text', onchange: e => { let v = e.target.value.trim(); if (k === 'qta') v = Math.max(1, parseInt(v) || 1); if (k === 'nome' && !v) { e.target.value = o.nome; return; } fai({ [`oggetti/${id}/${k}`]: v || null, [`oggetti/${id}/agg`]: Date.now() }); } }));
  return [
    testata(o.nome, o.agg && `Aggiornato ${giorno(o.agg)}`, bot('', () => prendiFoto('oggetti', id), { i: 'foto', c: 'icona', 'aria-label': 'Aggiungi una foto' })),
    o.foto && foto('oggetti', id, o.foto),
    !o.prestito && M.eSparito(S(), o.posto) ? el('div', { className: 'dove fuori' }, el('p', {}, `Era in ${via.slice(1).join(' › ')}`), el('strong', {}, 'Da riposizionare'), el('small', {}, 'Questo mobile non c’è più nella pianta'))
      : o.prestito ? el('div', { className: 'dove fuori' }, el('p', {}, 'Ce l’ha'), el('strong', {}, o.prestito.a), el('small', {}, `da ${giorno(o.prestito.quando)}`), bot('È tornato', () => fai({ [`oggetti/${id}/prestito`]: null, [`oggetti/${id}/agg`]: Date.now() }, 'Bentornato'), { c: 'primo', i: 'fatto' }))
      : via.length ? el('div', { className: 'dove' }, el('p', {}, via.slice(0, -1).join(' › ')), el('strong', {}, via.at(-1))) : el('div', { className: 'dove fuori' }, el('strong', {}, 'Senza posto')),
    el('div', { className: 'azioni' },
      bot(o.posto && via.length ? 'Sposta' : 'Scegli dove', () => scegliPosto([id], `Dove metti «${o.nome}»?`), { i: 'sposta', c: via.length ? '' : 'primo' }),
      !o.prestito && bot('Presta', async () => { const r = await chiedi(`Presta «${o.nome}»`, { campi: [{ k: 'a', nome: 'A chi', serve: true }], ok: 'Presta' }); if (r) fai({ [`oggetti/${id}/prestito`]: { a: r.a, quando: Date.now() }, [`oggetti/${id}/agg`]: Date.now() }, `Prestato a ${r.a}`); }, { i: 'presta' }),
      bot('Elimina', () => { A.vista = A.prima.pop() || { t: 'casa' }; fai({ [`oggetti/${id}`]: null, ...M.svuotati(S(), [id]) }, `«${o.nome}» eliminato`); }, { i: 'cestino' })),
    el('div', { className: 'campi' }, campo('nome', 'Nome', ''), campo('qta', 'Quantità', '1'), campo('tag', 'Altri nomi ed etichette', 'attrezzi, garanzia, bosch'), campo('note', 'Note', '', 2)),
    storia.length > 0 && el('section', {}, el('h3', {}, 'Dove stava prima'), el('ul', { className: 'storia' }, storia.map(([t, d]) => el('li', {}, d, el('small', {}, giorno(+t)))))),
  ];
}

// ---------- scelta del posto ----------
function scegliPosto(ids, titolo, nuova, fn, dentro = null) {
  const ok = posto => {
    A.vista = A.prima.pop() || { t: 'casa' };
    if (fn) fn(posto); else { const m = {}; for (const i of ids) Object.assign(m, M.sposta(S(), i, posto)); Object.assign(m, M.svuotati(S(), ids)); fai(m, posto ? 'In ' + M.percorso(S(), posto, { piano: false }).slice(-2).join(' › ') : null); }
    if (A.vista.t === 'casa') mappa.adatta(true); else seguiPiano(); disegna();
  };
  vai({ t: 'scegli', titolo, ok, nuova, q: '', dentro });
}
function pScegli() {
  const v = A.vista, d = v.dentro && S().posti[v.dentro] ? v.dentro : null, b = d && I.interno(S(), d), scat = d ? I.scatole(S(), d) : [], m = d && S().posti[d];
  const entra = f => { if (M.figli(S(), f).length) { v.dentro = f; disegna(); } else v.ok(f); }, chiede = d && !b && !m.in && !m.intero;
  const trovati = v.q ? M.cerca(S(), v.q).posti.slice(0, 30) : [], recenti = [...new Set(Object.values(S().oggetti || {}).filter(o => o.posto && S().posti?.[o.posto] && !M.eSparito(S(), o.posto)).sort((a, b) => (b.agg || 0) - (a.agg || 0)).map(o => o.posto))].slice(0, 5).map(id => ({ id, ...S().posti[id] }));
  return [
    testata(v.titolo, d ? null : 'Tocca un mobile sulla pianta, oppure cercalo qui'),
    d ? el('div', { className: 'dentro' }, b && fronte(d, b, x => entra(x.id)), chiede && el('section', {}, el('h3', {}, `Com’è fatto ${m.nome}?`), el('p', { className: 'guida' }, 'Te lo chiedo una volta sola, poi scegli lo scomparto.'), scegliModello(d)),
      scat.map(f => bot(f.nome, () => entra(f.id), { c: 'largo', i: 'avanti' })), !b && !chiede && bot(`Metti in ${m.nome}`, () => v.ok(d), { c: 'primo largo' }), bot('Un altro mobile', () => { v.dentro = null; disegna(); }, { c: 'piano largo' }))
      : [el('input', { id: 'filtro', className: 'filtro', placeholder: 'Scaffale, secondo cassetto…', 'aria-label': 'Cerca un mobile', value: v.q, autocomplete: 'off', oninput: e => { v.q = e.target.value; disegna(); } }),
        v.q ? el('ul', { className: 'lista' }, trovati.map(rigaPosto)) : recenti.length > 0 && el('section', {}, el('h3', {}, 'Usati da poco'), el('ul', { className: 'lista' }, recenti.map(rigaPosto))),
        v.nuova && bot('Decido dopo', torna, { c: 'piano largo' })],
  ];
}

// ---------- modifica della pianta ----------
function pModifica() {
  const sc = A.scelto, d = M.leggiDisegno(S().piani[A.piano]), piano = S().piani[A.piano], importato = !!d.muri;
  const fine = el('header', { className: 'testata' }, el('div', {}, el('h2', {}, 'Modifica la pianta'), el('p', {}, sc ? 'Trascina per spostare, tira il pallino per ridimensionare' : 'Tocca un mobile o una stanza per cambiarli')), bot('Fine', () => { A.modifica = false; A.scelto = null; disegna(); }, { c: 'primo', i: 'fatto' }));
  const num = (nome, v, fn) => el('label', {}, nome, el('input', { type: 'number', inputMode: 'numeric', value: Math.round(v), min: 10, max: 3000, onchange: e => { const n = Math.min(3000, Math.max(10, +e.target.value || v)); fn(n); } }));
  if (sc?.t === 'posto' && S().posti?.[sc.id]) {
    const p = S().posti[sc.id], u = (k, v) => fai({ [`posti/${sc.id}/${k}`]: v });
    return [fine, el('div', { className: 'campi' },
      el('label', {}, 'Nome', el('input', { value: p.nome, maxLength: 80, onchange: e => e.target.value.trim() && u('nome', e.target.value.trim()) })),
      el('label', {}, 'Tipo', el('select', { onchange: e => u('tipo', e.target.value) }, Object.entries(TIPI).map(([k, t]) => el('option', { value: k, selected: k === p.tipo }, t.nome)))),
      num('Larghezza (cm)', p.w, v => u('w', v)), num('Profondità (cm)', p.d, v => u('d', v))),
    el('div', { className: 'azioni' }, bot('Ruota', () => u('rot', ((p.rot || 0) + 90) % 360), { i: 'ruota' }),
      bot('Duplica', () => { const id = M.nuovoId('p'), { foto: _, pianta: __, ...q } = p; A.scelto = { t: 'posto', id }; fai({ [`posti/${id}`]: { ...q, nome: p.nome + ' 2', x: p.x + 25, y: p.y + 25 } }); }, { i: 'copia' }),
      bot('Elimina', () => { const n = M.dentro(S(), sc.id).reduce((t, q) => t + M.cose(S(), q).length, 0); A.scelto = null; fai(M.eliminaPosto(S(), sc.id), n ? `«${p.nome}» eliminato. ${quante(n)} da sistemare` : `«${p.nome}» eliminato`); }, { i: 'cestino' }))];
  }
  const st = sc?.t === 'stanza' && d.stanze.find(s => s.id === sc.id);
  if (st) {
    const cambia = f => salvaStanze(l => l.map(s => (s.id === st.id ? f(s) : s)));
    return [fine, el('div', { className: 'campi' }, el('label', {}, 'Nome della stanza', el('input', { value: st.nome, maxLength: 60, onchange: e => cambia(s => ({ ...s, nome: e.target.value.trim() })) })),
      st.rett && [num('Larghezza (cm)', st.rett[2], v => cambia(s => rettangolo(s, s.rett[0], s.rett[1], v, s.rett[3]))), num('Lunghezza (cm)', st.rett[3], v => cambia(s => rettangolo(s, s.rett[0], s.rett[1], s.rett[2], v)))]),
    el('div', { className: 'colori' }, [0, 1, 2, 3, 4, 5, 6, 7].map(c => bot('', () => cambia(s => ({ ...s, colore: c })), { c: `c${c}${st.colore === c ? ' attivo' : ''}`, 'aria-label': `Colore ${c + 1}` }))),
    st.rett ? el('div', { className: 'azioni' }, bot('Elimina la stanza', () => { A.scelto = null; salvaStanze(l => l.filter(s => s.id !== st.id), 'Stanza eliminata, i mobili restano'); }, { i: 'cestino' })) : el('p', { className: 'guida' }, 'Muri e misure di questo piano si cambiano in Pianta; poi qui si aggiornano da soli.')];
  }
  return [fine,
    el('section', {}, el('h3', {}, 'Aggiungi un mobile'), el('div', { className: 'catalogo' }, Object.entries(TIPI).map(([k, t]) => el('button', { type: 'button', onclick: () => nuovoMobile(k) }, miniatura(k), t.nome)))),
    el('section', {}, el('h3', {}, piano.nome), el('div', { className: 'azioni' },
      !importato && bot('Aggiungi una stanza', nuovaStanza, { i: 'piu' }),
      bot('Rinomina il piano', async () => { const r = await chiedi('Nome del piano', { campi: [{ k: 'n', nome: 'Nome', v: piano.nome, serve: true }] }); if (r) fai({ [`piani/${A.piano}/nome`]: r.n }); }, { i: 'penna' }),
      importato && !A.arch.prova && (piano.origine ? bot('Aggiorna da Pianta', () => importa(A.piano, piano.origine.progetto), { i: 'ruota' }) : bot('Collega a Pianta', () => scegliProgetto(A.piano), { i: 'ruota' })),
      bot('Elimina il piano', eliminaPiano, { i: 'cestino' }))),
    el('section', {}, el('h3', {}, 'Aggiungi un piano'), nuoviPiani())];
}
function nuovoMobile(k) {
  const t = TIPI[k], id = M.nuovoId('p'), { x, y } = mappa.vista, n = Object.values(S().posti || {}).filter(p => p.tipo === k).length;
  A.scelto = { t: 'posto', id }; fai({ [`posti/${id}`]: { nome: t.nome + (n ? ' ' + (n + 1) : ''), tipo: k, piano: A.piano, x: Math.round(x / 5) * 5, y: Math.round(y / 5) * 5, w: t.w, d: t.d, rot: 0 } });
}
async function nuovaStanza() {
  const r = await chiedi('Nuova stanza', { testo: 'Misura da muro a muro. Poi la trascini al suo posto: si attacca da sola alle altre.', ok: 'Aggiungi', campi: [{ k: 'n', nome: 'Nome', es: 'Cucina', serve: true }, { k: 'w', nome: 'Larghezza (cm)', v: 400 }, { k: 'd', nome: 'Lunghezza (cm)', v: 300 }] });
  if (!r) return; const q = v => Math.min(3000, Math.max(50, parseInt(v) || 300)), l = M.leggiDisegno(S().piani[A.piano]).stanze, x = l.length ? Math.max(...l.flatMap(s => s.poly.map(p => p[0]))) : 0, y = l.length ? Math.min(...l.flatMap(s => s.poly.map(p => p[1]))) : 0, id = M.nuovoId('s');
  A.scelto = { t: 'stanza', id }; salvaStanze(s => [...s, rettangolo({ id, nome: r.n, colore: s.length % 8 }, x, y, q(r.w), q(r.d))]); mappa.adatta(true);
}
async function eliminaPiano() {
  const id = A.piano, p = S().piani[id], mob = Object.entries(S().posti || {}).filter(([, q]) => q.piano === id), m = { [`piani/${id}`]: null }; for (const [k] of mob) Object.assign(m, M.eliminaPosto(S(), k));
  for (const k of Object.keys(m)) if (k.startsWith(`piani/${id}/`)) delete m[k];
  A.scelto = null; fai(m, `«${p.nome}» eliminato, le cose sono da sistemare`);
}
const ordineNuovo = () => Math.max(-1, ...M.pianiOrdinati(S()).map(p => p.ordine || 0)) + 1;
const nomePiano = () => ['Piano terra', 'Primo piano', 'Secondo piano'][Object.keys(S().piani || {}).length] || 'Nuovo piano';
function nuoviPiani() {
  return el('div', { className: 'vie' },
    !A.arch.prova && el('button', { type: 'button', onclick: () => scegliProgetto(null) }, el('b', {}, 'Prendila da Pianta'), el('span', {}, 'Muri, misure e mobili del progetto che hai già disegnato o ricalcato')),
    el('button', { type: 'button', onclick: async () => { const r = await chiedi('Nuovo piano', { campi: [{ k: 'n', nome: 'Nome', v: nomePiano(), serve: true }], ok: 'Crea' }); if (!r) return; const id = M.nuovoId('q'); A.piano = id; A.modifica = true; fai({ [`piani/${id}`]: { nome: r.n, ordine: ordineNuovo(), disegno: '{"stanze":[]}' } }); nuovaStanza(); } }, el('b', {}, 'Disegna le stanze qui'), el('span', {}, 'Rettangoli con due misure ciascuno: bastano un metro e dieci minuti')),
    el('button', { type: 'button', onclick: () => { const i = el('input', { type: 'file', accept: '.json,application/json' }); i.onchange = async () => { try { await importaDoc(null, JSON.parse(await i.files[0].text()), null); } catch (e) { guaio(new Error('Questo file non è un progetto di Pianta.')); } }; i.click(); } }, el('b', {}, 'Apri un file .pianta.json'), el('span', {}, 'Esportato da Pianta con File › Esporta il progetto')));
}
async function scegliProgetto(idPiano) {
  try {
    const l = await A.arch.progettiPianta(), d = el('dialog', {}); const chiudi = () => d.close();
    d.append(el('h2', {}, 'I tuoi progetti in Pianta'), l.length ? el('ul', { className: 'lista' }, l.map(p => el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => { chiudi(); importa(idPiano, p.id); } }, el('b', {}, p.nome), el('small', {}, p.agg ? `Modificato ${giorno(p.agg)}` : ''))))) : el('p', {}, 'Non ce n’è nessuno online con questo account. Disegna la casa in Pianta, un progetto per piano, entrando con lo stesso account Google.'), el('div', { className: 'righe-bot' }, el('a', { href: PIANTA, target: '_blank', rel: 'noopener' }, 'Apri Pianta'), bot('Chiudi', chiudi, { c: 'piano' })));
    document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal();
  } catch (e) { guaio(e); }
}
async function importa(idPiano, progetto) { try { const { doc, rev } = await A.arch.progettoPianta(progetto); await importaDoc(idPiano, doc, { progetto, rev }); } catch (e) { guaio(e); } }
async function importaDoc(idPiano, doc, origine) {
  let nome; if (!idPiano) { const r = await chiedi('Che piano è?', { campi: [{ k: 'n', nome: 'Nome', v: nomePiano(), serve: true }], ok: 'Importa' }); if (!r) return; nome = r.n; }
  const id = idPiano || M.nuovoId('q'), r = modifichePiano(S(), id, doc, { nome, ordine: ordineNuovo(), origine }); A.piano = id;
  avvisaSpariti(r.spariti, r.modifiche) || fai(r.modifiche, `${r.stanze === 1 ? '1 stanza' : r.stanze + ' stanze'} e ${r.mobili === 1 ? '1 mobile' : r.mobili + ' mobili'}`); mappa.adatta();
}
/** Applica un aggiornamento che ha fatto sparire mobili pieni e chiede di riposizionare le cose. */
function avvisaSpariti(ids, modifiche) {
  if (!ids.length) return false;
  fai(modifiche); const l = M.spariti(S()).filter(p => ids.includes(p.id)), n = l.reduce((t, p) => t + p.cose.length, 0);
  if (!l.length || document.querySelector('dialog[open]')) return true; // resta comunque l'avviso in cima al pannello
  const d = el('dialog', { className: 'mancano' }, el('h2', {}, l.length === 1 ? `«${l[0].nome}» non c’è più` : `${l.length} mobili non ci sono più`),
    el('p', {}, `La pianta è cambiata e ${n === 1 ? '1 cosa è rimasta' : n + ' cose sono rimaste'} senza un mobile. Dove ${n === 1 ? 'la metti' : 'le metti'}?`),
    el('ul', {}, l.map(p => el('li', {}, l.length > 1 && el('b', {}, p.nome + ': '), p.cose.slice(0, 6).map(o => o.nome).join(', ') + (p.cose.length > 6 ? ` e altre ${p.cose.length - 6}` : '')))),
    el('div', { className: 'righe-bot' }, bot('Più tardi', () => d.close(), { c: 'piano' }), bot('Riposiziona', () => { d.close(); A.modifica = false; A.testo = $('#cerca').value = ''; A.prima = []; A.vista = { t: 'casa' }; vai({ t: 'sparito', id: l[0].id }); }, { c: 'primo' })));
  $('#avviso').hidden = true; document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal(); d.querySelector('.primo').focus(); return true;
}
function pPrecisa() {
  const l = I.daPrecisare(S()); if (!l.length) return [testata('Tutto preciso', 'Ogni cosa ha il suo scomparto'), bot('Torna alla casa', aCasa, { c: 'primo largo', i: 'fatto' })];
  return [testata('Da precisare', 'In quale cassetto o ripiano stanno?'), el('ul', { className: 'lista' }, l.map(o => el('li', {}, rigaPrecisa(o))))];
}
const rigaPrecisa = o => el('button', { type: 'button', className: 'cosa', onclick: () => scegliPosto([o.id], `Dov’è «${o.nome}»?`, false, null, o.posto) }, el('b', {}, o.nome), el('small', { className: 'prestato' }, `In ${S().posti[o.posto].nome}, scegli dove`));
function pSparito() {
  const id = A.vista.id, p = S().posti[id], tutte = M.coseIn(S(), id), via = M.percorso(S(), id).slice(0, -1).join(' › ');
  return [testata(p.nome, via && `Era in ${via}`),
    el('div', { className: 'dove fuori' }, el('strong', {}, 'Non c’è più nella pianta'), el('p', {}, tutte.length === 1 ? 'Scegli dove sta adesso quello che conteneva.' : `Scegli dove stanno adesso le ${tutte.length} cose che conteneva, insieme o una per una.`)),
    el('div', { className: 'azioni' },
      bot('Sposta tutto in un mobile', () => scegliPosto(null, `Dove va tutto il contenuto di «${p.nome}»?`, false, a => fai(M.trasloca(S(), id, a), `Tutto spostato in ${S().posti[a].nome}`)), { i: 'sposta', c: 'primo' }),
      bot('È ancora lì, tienilo', () => fai({ [`posti/${id}/sparito`]: null, [`posti/${id}/pianta`]: null }, `«${p.nome}» resta sulla pianta`), { i: 'fatto' })),
    el('section', {}, el('h3', {}, 'Una per una'), el('ul', { className: 'lista' }, tutte.map(o => { const q = M.percorso(S(), o.posto).slice(-1)[0]; return el('li', {}, el('button', { type: 'button', className: 'cosa', onclick: () => scegliPosto([o.id], `Dove metti «${o.nome}»?`) }, el('b', {}, o.nome), el('small', {}, o.posto === id ? 'Scegli dove' : `Era in ${q}. Scegli dove`))); })))];
}
/** Pianta ha salvato una versione piu' nuova di un nostro piano? Si aggiorna da solo, dopo un attimo di calma. */
let calma, inCorso = false;
function seguiPianta() {
  clearTimeout(calma); if (A.arch !== online || !online.pianta || !online.fresca || !online.connesso) return;
  const vecchi = () => Object.entries(S().piani || {}).filter(([, p]) => p.origine && (online.pianta?.[p.origine.progetto]?.rev || 0) > (p.origine.rev || 0));
  if (!vecchi().length) return;
  calma = setTimeout(async () => {
    if (inCorso || mappa.presa) return seguiPianta(); inCorso = true; const casa = online.casa;
    try {
      for (const [id, { origine: o }] of vecchi()) {
        const { doc, rev } = await online.progettoPianta(o.progetto, online.pianta[o.progetto].rev); if (online.casa !== casa || !S().piani?.[id]) break;
        const r = modifichePiano(S(), id, doc, { origine: { progetto: o.progetto, rev: Math.max(rev, online.pianta[o.progetto].rev) } });
        avvisaSpariti(r.spariti, r.modifiche) || (fai(r.modifiche), avviso(`«${S().piani[id].nome}» aggiornato da Pianta`));
      }
    } catch (e) { guaio(e); } finally { inCorso = false; }
  }, 1500);
}
function pVuota() {
  if (!A.arch.prova && !A.arch.caricata) return [el('p', { className: 'guida' }, 'Carico la tua casa…')];
  return [el('div', { className: 'niente' }, el('h2', {}, 'Com’è fatta la tua casa?'), el('p', {}, 'Aggiungi un piano alla volta. Si può sempre correggere dopo.')), nuoviPiani(), bot('Impostazioni della casa', () => menu(), { c: 'piano largo' })];
}

// ---------- casa, persone, account ----------
function menu() { A.modifica = false; if (!M.pianiOrdinati(S()).length) return finestraCasa(); if (A.vista.t === 'impostazioni') return torna(); vai({ t: 'impostazioni' }); }
function finestraCasa() { const d = el('dialog', {}, parteCasa(() => d.close()), el('div', { className: 'righe-bot' }, bot('Chiudi', () => d.close(), { c: 'piano' }))); document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal(); }
function pImpostazioni() {
  return [testata(S().info?.nome || 'Casa', `${quante(Object.keys(S().oggetti || {}).length)} in ${(n => (n === 1 ? '1 mobile' : n + ' mobili'))(Object.values(S().posti || {}).filter(p => !p.in && !p.sparito).length)}`),
    el('div', { className: 'azioni' }, bot('Modifica la pianta', () => { A.vista = { t: 'casa' }; A.modifica = true; disegna(); }, { i: 'penna', c: 'primo' }), bot('Rinomina la casa', async () => { const r = await chiedi('Nome della casa', { campi: [{ k: 'n', nome: 'Nome', v: S().info?.nome, serve: true }] }); if (r) { fai({ 'info/nome': r.n }); if (!A.arch.prova) online.D.set(online.rif(`users/${online.utente.uid}/dovesta/case/${online.casa}`), r.n).catch(guaio); } }, { i: 'penna' })),
    parteCasa(() => {})];
}
function parteCasa(chiudi) {
  if (A.arch.prova) return el('section', {}, el('h3', {}, 'Questa è una prova'), el('p', { className: 'guida' }, 'Le cose e le stanze sono inventate e quello che cambi si perde alla chiusura.'), !SOLO_PROVA && bot('Torna all’ingresso', () => location.reload(), { c: 'primo' }));
  const io = online.utente?.uid, mm = online.membri || {}, capo = mm[io]?.ruolo === 'proprietario', conf = async (t, testo, ok, fn) => { if (await chiedi(t, { testo, ok, pericolo: true })) { chiudi(); try { await fn(); } catch (e) { guaio(e); } } };
  const link = el('div', {});
  return [
    el('section', {}, el('h3', {}, 'Chi la usa'), el('ul', { className: 'persone' }, Object.entries(mm).map(([u, p]) => el('li', {}, el('b', {}, p.nome), el('small', {}, p.ruolo === 'proprietario' ? 'proprietario' : 'vede e modifica tutto'), capo && u !== io && bot('Togli', () => conf(`Togliere ${p.nome}?`, 'Non vedrà più questa casa. Le cose che ha segnato restano.', 'Togli', () => online.togliMembro(u)), { c: 'piano' })))),
      capo && bot('Invita qualcuno', async () => { try { const u = await online.creaInvito(); link.replaceChildren(el('p', { className: 'guida' }, 'Manda questo link alla persona: entra col suo account Google. Vale 7 giorni, per chiunque lo riceva.'), el('input', { readOnly: true, value: u, 'aria-label': 'Link di invito', onfocus: e => e.target.select() }), el('div', { className: 'azioni' }, bot('Copia il link', async () => { await navigator.clipboard.writeText(u).then(() => avviso('Link copiato'), () => avviso('Seleziona il link e copialo a mano')); }, { i: 'copia' }), bot('Annulla l’invito', async () => { await online.annullaInvito().catch(guaio); link.replaceChildren(); avviso('Invito annullato'); }, { i: 'chiudi' }))); } catch (e) { guaio(e); } }, { i: 'piu' }), link),
    el('section', {}, el('h3', {}, 'Le tue case'), el('div', { className: 'azioni' }, (A.case || []).filter(c => c.id !== online.casa).map(c => bot(c.nome, () => { chiudi(); apriCasa(c.id); }, { i: 'menu' })), bot('Nuova casa', () => { chiudi(); nuovaCasa(); }, { i: 'piu' }))),
    el('section', {}, el('h3', {}, 'Dati e account'), el('div', { className: 'azioni' },
      bot('Scarica una copia', () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S(), null, 1)], { type: 'application/json' })), download: `dove-sta-${new Date().toLocaleDateString('sv')}.json` }); a.click(); }, { i: 'copia' }),
      bot('Esci', () => (online.coda.length ? conf('Uscire adesso?', 'Ci sono modifiche non ancora salvate online: uscendo si perdono.', 'Esci', () => online.esci()) : online.esci().catch(guaio)), { i: 'presta' }),
      capo ? bot('Elimina la casa', () => conf(`Eliminare «${S().info?.nome}»?`, 'Pianta, mobili, cose e foto spariscono per tutti. Non si può annullare.', 'Elimina tutto', async () => { await online.eliminaCasa(); await entrato(online.utente); }), { i: 'cestino' })
        : mm[io] && bot('Lascia la casa', () => conf('Lasciare questa casa?', 'Per rientrare servirà un nuovo invito.', 'Lascia', async () => { const c = online.casa; for (const f of online.stop) f(); online.stop = []; await online.togliMembro(io); if (online.casa === c) online.chiudi(); await entrato(online.utente); }), { i: 'cestino' })))];
}
async function nuovaCasa() {
  const r = await chiedi('Come si chiama la casa?', { campi: [{ k: 'n', nome: 'Nome', v: 'Casa mia', serve: true }], ok: 'Crea' });
  if (!r) return false; try { const id = await online.creaCasa(r.n); A.case = await online.elencoCase(); apriCasa(id); return true; } catch (e) { guaio(e); return false; }
}
function apriCasa(id) { Object.assign(A, { arch: online, piano: null, vista: { t: 'casa' }, prima: [], modifica: false, scelto: null }); mappa.piano = null; mostraApp(); online.apri(id); }
function mostraApp() { $('#ingresso').hidden = true; $('#app').hidden = false; }
function mostraIngresso(testo) { $('#app').hidden = true; $('#ingresso').hidden = false; $('#stato-ingresso').textContent = testo || ''; }

online.cambio = solo => { if (A.arch !== online) return; if (solo === 'linea') linea(); else if (online.casa && solo !== 'pianta') disegna(); seguiPianta(); };
online.errore = (t, testo) => { avviso(testo, { errore: true }); if (t === 'accesso') { const c = online.casa; online.chiudi(); online.dimentica(c).then(() => entrato(online.utente)).catch(guaio); } };

async function entrato(u) {
  if (!u) { if (A.arch?.prova) return; A.arch = null; mostraIngresso(); $('#entra').disabled = false; return; }
  const inv = sessionStorage.getItem('dovesta.invito');
  try {
    // la copia salvata nel browser puo' essere gia' sullo schermo: in quel caso basta agganciarla al database
    if (!inv && online.casa && !online.stop.length) { online.segui(); A.case = await online.elencoCase(); if (A.case.some(c => c.id === online.casa)) return; }
    else if (!online.casa) mostraIngresso('Apro la tua casa…');
    let vai = null;
    if (inv) { sessionStorage.removeItem('dovesta.invito'); try { vai = await online.accettaInvito(inv); } catch (e) { guaio(e); } }
    A.case = await online.elencoCase(); vai ||= (A.case.find(c => c.id === ultimaCasa()) || A.case[0])?.id;
    if (vai) return apriCasa(vai);
    mostraIngresso(''); $('#entra').textContent = 'Crea la tua casa'; $('#entra').disabled = false; $('#entra').onclick = nuovaCasa; await nuovaCasa();
  } catch (e) { if (!online.casa) mostraIngresso(''); guaio(e); }
}
function prova() { A.arch = new Prova(casaDiEsempio()); A.arch.cambio = () => disegna(); mostraApp(); disegna(); }

// ---------- avvio ----------
$('#cerca').addEventListener('input', e => { clearTimeout(attesa); attesa = setTimeout(() => { A.testo = e.target.value.trim(); if (A.vista.t !== 'casa') { A.vista = { t: 'casa' }; A.prima = []; } disegna(); const p = evid.length && id2piani(evid); if (p && !p.has(A.piano)) { A.piano = [...p][0]; disegna(); } if (A.testo) mappa.adatta(true); }, 90); });
$('#cerca').addEventListener('keydown', e => { if (e.key === 'Escape') { aCasa(); e.target.blur(); } if (e.key === 'Enter') { clearTimeout(attesa); A.testo = e.target.value.trim(); disegna(); const o = A.ris?.oggetti[0]; if (o) { vai({ t: 'cosa', id: o.id }); e.target.blur(); } } });
$('#menu').append(ico('menu')); $('#menu').onclick = menu; $('.ricerca').prepend(ico('cerca'));
$('#zoom').append(...[['piu', 'Ingrandisci', () => mappa.zoom(.7)], ['meno', 'Rimpicciolisci', () => mappa.zoom(1.43)], ['centra', 'Mostra tutto il piano', () => mappa.adatta(true)]].map(([i, t, f]) => bot('', f, { i, c: 'icona', 'aria-label': t })));
$('#maniglia').onclick = () => document.body.classList.toggle('alto');
addEventListener('keydown', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open]') || !A.arch) return; if (e.key === '/') { e.preventDefault(); $('#cerca').focus(); } if (e.key === 'Escape') { if (A.modifica) { A.scelto ? A.scelto = null : A.modifica = false; disegna(); } else if (A.vista.t !== 'casa') torna(); } });
if (SOLO_PROVA) prova();
else {
  const i = /^#invito=(.+)$/.exec(location.hash); if (i) { sessionStorage.setItem('dovesta.invito', i[1]); history.replaceState(null, '', location.pathname + location.search); }
  $('#prova').onclick = prova;
  $('#entra').onclick = () => online.entra().catch(guaio);
  if (ultimoUtente() && ultimaCasa() && !i) { online.utente = ultimoUtente(); A.arch = online; mostraApp(); online.apri(ultimaCasa()); } else if (i) mostraIngresso('Sei stato invitato in una casa: entra con Google per aprirla.');
  online.avvia(u => { if (A.arch?.prova) return; if (!u && online.casa) online.chiudi(); entrato(u); }).catch(e => { if (!online.casa) { mostraIngresso('Senza connessione non si può entrare. Riprova tra poco.'); } console.error(e); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}
