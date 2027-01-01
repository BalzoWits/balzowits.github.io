// Collage delle murate: foto ritagliate e raddrizzate sul momento, gli originali non cambiano.
// Un ritaglio è { x0, y0, x1, y1 (millesimi della foto), gradi }; si salva come 'x0,y0,x1,y1,gradi'.
import { bordi, sovrapposizione } from './core.js?v=13';

const prese = new Map();
/** Foto già decodificata. Con CORS, per poterne leggere i pixel; senza, si vede lo stesso ma niente ritaglio automatico. */
export function foto(url, tieni = true) {
  if (prese.has(url)) return prese.get(url);
  const prova = cors => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.src = url; return i.decode().then(() => i); };
  const p = prova(true).catch(() => prova(false));
  if (tieni) { prese.set(url, p); p.catch(() => prese.delete(url)); }
  return p;
}
const cornici = new Map();
/** Ritaglio automatico già trovato per la foto a questo indirizzo. */
export const cornice = url => cornici.get(url) || null;
/** Ritaglio che toglie una cornice a tinta unita; null se non c'è. */
export function automatico(i) {
  if (cornici.has(i.src)) return cornici.get(i.src);
  const k = Math.min(1, 400 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.round(i.naturalWidth * k), h = Math.round(i.naturalHeight * k);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(i, 0, 0, w, h);
  let r; try { r = bordi(x.getImageData(0, 0, w, h).data, w, h); } catch { r = null; }
  cornici.set(i.src, r); return r;
}
export const INTERA = { x0: 0, y0: 0, x1: 1000, y1: 1000, gradi: 0 };
/** Foto ritagliata su una tela larga o alta al massimo `max` punti. */
export function ritaglia(i, t, max = 1400, tela = document.createElement('canvas')) {
  t ||= automatico(i) || INTERA;
  const W = i.naturalWidth, H = i.naturalHeight, w = W * (t.x1 - t.x0) / 1000, h = H * (t.y1 - t.y0) / 1000, k = Math.min(1, max / Math.max(w, h));
  tela.width = Math.max(1, Math.round(w * k)); tela.height = Math.max(1, Math.round(h * k));
  const x = tela.getContext('2d');
  x.scale(k, k); x.translate(W / 2 - W * t.x0 / 1000, H / 2 - H * t.y0 / 1000); x.rotate(t.gradi * Math.PI / 180); x.drawImage(i, -W / 2, -H / 2);
  return tela;
}

/** Poche foto alla volta: una murata può averne decine e il telefono non le regge tutte insieme. */
let libere = 4; const attesa = [];
export async function inFila(fa) {
  if (libere) libere--; else await new Promise(ok => attesa.push(ok));
  try { return await fa(); } finally { const altra = attesa.shift(); if (altra) altra(); else libere++; }
}
const occhi = new WeakMap();
/** Disegna le tele `data-tela` dentro `dove` solo quando stanno per vedersi. `url` e `taglio` ricevono l'id del pezzo. */
export function riempi(dove, url, taglio, mano = () => null) {
  occhi.get(dove)?.disconnect();
  const tele = [...dove.querySelectorAll('[data-tela]')], tante = tele.length > 24;
  const occhio = new IntersectionObserver(v => v.filter(x => x.isIntersecting).forEach(({ target: c }) => {
    occhio.unobserve(c);
    inFila(async () => { if (c.isConnected) ritaglia(await foto(url(c.dataset.tela), !tante), taglio(c.dataset.tela), +c.dataset.max || (tante ? 600 : 900), c); c.dataset.pronta = '1'; }).then(() => c.closest('.fila') && accosta(c, url, taglio, mano), () => null);
  }), { rootMargin: '300px' });
  occhi.set(dove, occhio); tele.forEach(c => occhio.observe(c));
}

/* ---------- giunture: la parte in comune fra due foto vicine si vede una volta sola ---------- */
const capi = new Map(), trovate = new Map(), ALTA = 320;
/** Inizio e fine della foto ritagliata, in grigio e alti uguali: bastano per il confronto. */
function estremi(url, t) {
  const k = `${url}|${t ? Object.values(t).join() : ''}`;
  if (!capi.has(k)) capi.set(k, inFila(async () => {
    const r = ritaglia(await foto(url, prese.has(url)), t), w = Math.max(1, Math.round(r.width * ALTA / r.height)), l = Math.min(w, ALTA * 1.5);
    const x = Object.assign(document.createElement('canvas'), { width: w, height: ALTA }).getContext('2d', { willReadFrequently: true });
    x.drawImage(r, 0, 0, w, ALTA); r.width = r.height = 0;
    const grigio = da => { const p = x.getImageData(da, 0, l, ALTA).data, d = new Uint8Array(l * ALTA); for (let i = 0; i < d.length; i++) d[i] = p[4 * i] * .3 + p[4 * i + 1] * .59 + p[4 * i + 2] * .11; return { d, w: l, h: ALTA }; };
    return { inizio: grigio(0), fine: grigio(w - l) };
  }).catch(() => { capi.delete(k); return null; }));
  return capi.get(k);
}
/** Giuntura trovata da sola fra due foto: { s, dy } in millesimi dell'altezza, tutti zero se non hanno niente in comune. */
export function giuntura(urlA, tA, urlB, tB) {
  const k = [urlA, urlB, ...[tA, tB].map(t => t ? Object.values(t).join() : '')].join('|');
  if (!trovate.has(k)) trovate.set(k, Promise.all([estremi(urlA, tA), estremi(urlB, tB)]).then(async ([a, b]) => {
    if (!a || !b) { trovate.delete(k); return { s: 0, dy: 0 }; }
    await new Promise(ok => setTimeout(ok)); // un respiro fra un conto e l'altro: la pagina resta viva
    return sovrapposizione(a.fine, b.inizio) || { s: 0, dy: 0 };
  }));
  return trovate.get(k);
}
/** Sfuma l'inizio di una foto lungo la parte in comune. `quota` = parte in comune sulla larghezza della foto. */
export const sfuma = (el, quota) => { const m = quota > 0 ? `linear-gradient(to right,transparent ${(quota * 35).toFixed(2)}%,#000 ${(quota * 65).toFixed(2)}%)` : ''; el.style.maskImage = el.style.webkitMaskImage = m; };
/** Accosta una tela della striscia a quella prima. */
async function accosta(c, url, taglio, mano) {
  const el = c.parentElement.matches('.fila') ? c : c.parentElement, tela = e => e?.matches('canvas') ? e : e?.querySelector('canvas');
  const sistema = async (e, b) => {
    const a = tela(e.previousElementSibling); if (!a) { e.style.marginLeft = ''; return sfuma(b, 0); }
    const g = mano(b.dataset.tela, a.dataset.tela) || await giuntura(url(a.dataset.tela), taglio(a.dataset.tela), url(b.dataset.tela), taglio(b.dataset.tela));
    if (tela(e.previousElementSibling) !== a) return;
    e.style.marginLeft = `${-g.s / 1000 * b.clientHeight}px`; sfuma(b, g.s / 1000 * b.height / b.width);
  };
  await sistema(el, c);
}
/** Dopo un cambio d'ordine: rifà le giunture delle tele già disegnate. */
export const riaccosta = (fila, url, taglio, mano) => fila.querySelectorAll('[data-pronta]').forEach(c => accosta(c, url, taglio, mano));

/** Finestra per correggere le giunture a mano. `voci` = [{ url, taglio, nome }]; `k` = foto di destra da cui partire;
    `leggi(k)` = giuntura a mano o null; `scrivi(k, g)` la cambia subito (null = torna automatica). */
export async function aggiusta(d, voci, k, leggi, scrivi) {
  d.innerHTML = `<div class="capo"><h2 id="giTitolo"></h2><button type="button" data-chiudi aria-label="Chiudi">✕</button></div>
    <p>Trascina la foto di destra finché combacia con quella di sinistra.</p>
    <div class="unione"></div><p class="quale" role="status"></p>
    <div class="azioni frecce"><button type="button" data-m="-3,0" aria-label="Più a sinistra">←</button><button type="button" data-m="3,0" aria-label="Più a destra">→</button><button type="button" data-m="0,-3" aria-label="Più in alto">↑</button><button type="button" data-m="0,3" aria-label="Più in basso">↓</button></div>
    <div class="azioni"><button type="button" data-auto>In automatico</button><button type="button" data-zero>Non sovrapporre</button></div>
    <div class="azioni"><button type="button" data-v="-1">Precedente</button><button type="button" data-v="1">Successiva</button></div><button type="button" class="forte" data-fatto>Fatto</button>`;
  const u = d.querySelector('.unione'), quale = d.querySelector('.quale'); let g = { s: 0, dy: 0 }, a, b, giro = 0;
  const mostra = trasp => {
    const h = u.clientHeight, x = u.clientWidth * .55;
    Object.assign(a.style, { height: `${h}px`, left: `${x - h * a.width / a.height}px` }); Object.assign(b.style, { height: `${h}px`, left: `${x - g.s / 1000 * h}px`, top: `${g.dy / 1000 * h}px`, opacity: trasp ? .6 : 1 });
    sfuma(b, trasp ? 0 : g.s / 1000 * b.height / b.width);
  };
  const stato = mano => { quale.textContent = mano ? 'Corretta a mano.' : g.s ? 'Trovata in automatico.' : 'Nessuna parte in comune trovata.'; };
  const metti = (s, dy, trasp) => { const max = 950 * Math.min(a.width / a.height, b.width / b.height); g = { s: Math.round(Math.min(max, Math.max(0, s))), dy: Math.round(Math.min(300, Math.max(-300, dy))) }; scrivi(k, g); stato(true); mostra(trasp); };
  const vai = async n => {
    const io = ++giro; k = n; d.querySelector('h2').textContent = `Giuntura ${k} di ${voci.length - 1}`; quale.textContent = 'Carico…'; u.replaceChildren(); a = b = null;
    d.querySelector('[data-v="-1"]').disabled = k <= 1; d.querySelector('[data-v="1"]').disabled = k >= voci.length - 1;
    try {
      const [A, B] = [voci[k - 1], voci[k]], [i, j] = await Promise.all([foto(A.url, false), foto(B.url, false)]); const mano = leggi(k), v = mano || await giuntura(A.url, A.taglio, B.url, B.taglio);
      if (io !== giro) return;
      a = ritaglia(i, A.taglio); b = ritaglia(j, B.taglio); g = { s: v.s, dy: v.dy }; u.append(a, b); u.setAttribute('aria-label', `${A.nome} e ${B.nome}`); mostra(); stato(mano);
    } catch { if (io === giro) quale.textContent = 'Le foto non si caricano. Riprova tra poco.'; }
  };
  u.onpointerdown = e => {
    if (!b || e.button) return; e.preventDefault(); u.setPointerCapture(e.pointerId);
    const x = e.clientX, y = e.clientY, da = { ...g }, h = u.clientHeight; let mosso = false; mostra(true);
    u.onpointermove = m => { mosso = true; metti(da.s - (m.clientX - x) / h * 1000, da.dy + (m.clientY - y) / h * 1000, true); };
    u.onpointerup = u.onpointercancel = () => { u.onpointermove = u.onpointerup = u.onpointercancel = null; if (b) mostra(); if (!mosso) stato(leggi(k)); };
  };
  d.onclick = e => {
    const q = e.target.closest('button')?.dataset; if (!q) return;
    if ('fatto' in q) return d.close(); if (q.v) return vai(k + +q.v); if (!b) return;
    if (q.m) { const [x, y] = q.m.split(',').map(Number); metti(g.s - x, g.dy + y); }
    if ('zero' in q) metti(0, 0); if ('auto' in q) { scrivi(k, null); vai(k); }
  };
  d.showModal(); await vai(k);
  return new Promise(ok => { d.onclose = () => { giro++; u.replaceChildren(); ok(); }; });
}

const MANIGLIE = [['x0', 'y0', 'angolo in alto a sinistra'], ['', 'y0', 'bordo in alto'], ['x1', 'y0', 'angolo in alto a destra'], ['x1', '', 'bordo destro'], ['x1', 'y1', 'angolo in basso a destra'], ['', 'y1', 'bordo in basso'], ['x0', 'y1', 'angolo in basso a sinistra'], ['x0', '', 'bordo sinistro']];
/** Finestra di ritaglio. Restituisce il ritaglio scelto, o null se si annulla. */
export function ritocca(d, i, inizio, titolo) {
  const auto = automatico(i), t = { ...(inizio || auto || INTERA) }, lim = (v, a, b) => Math.min(b, Math.max(a, Math.round(v)));
  d.innerHTML = `<div class="capo"><h2 id="riTitolo"></h2><button type="button" data-chiudi aria-label="Chiudi senza ritagliare">✕</button></div>
    <p>Trascina i bordi: nel collage si vede solo la parte chiara. La foto originale non cambia.</p>
    <div class="banco"><canvas></canvas><div class="taglio">${MANIGLIE.map(([a, b, n], k) => `<button type="button" data-k="${k}" class="${a} ${b}" aria-label="Sposta ${n}"></button>`).join('')}</div></div>
    <label>Raddrizza <output></output><input type="range" min="-15" max="15" step="0.5"></label>
    <div class="azioni">${auto ? '<button type="button" data-auto>Togli la cornice</button>' : ''}<button type="button" data-tutta>Foto intera</button></div>
    <div class="azioni"><button type="button" data-chiudi2>Annulla</button><button type="button" data-ok class="forte">Usa questo ritaglio</button></div>`;
  d.querySelector('h2').textContent = titolo;
  const tela = d.querySelector('canvas'), q = d.querySelector('.taglio'), r = d.querySelector('input');
  const mostra = () => {
    Object.assign(q.style, { left: `${t.x0 / 10}%`, top: `${t.y0 / 10}%`, width: `${(t.x1 - t.x0) / 10}%`, height: `${(t.y1 - t.y0) / 10}%` });
    r.value = t.gradi; d.querySelector('output').textContent = `${t.gradi.toLocaleString('it-IT')}°`;
  };
  const gira = () => { ritaglia(i, { ...INTERA, gradi: t.gradi }, 900, tela); mostra(); };
  const muovi = (k, dx, dy, da) => {
    if (k === undefined) { const w = da.x1 - da.x0, h = da.y1 - da.y0; t.x0 = lim(da.x0 + dx, 0, 1000 - w); t.y0 = lim(da.y0 + dy, 0, 1000 - h); t.x1 = t.x0 + w; t.y1 = t.y0 + h; }
    else for (const [c, v] of [[MANIGLIE[k][0], dx], [MANIGLIE[k][1], dy]]) if (c) t[c] = c[1] === '0' ? lim(da[c] + v, 0, t[`${c[0]}1`] - 50) : lim(da[c] + v, t[`${c[0]}0`] + 50, 1000);
    mostra();
  };
  q.onpointerdown = e => {
    if (e.button) return; e.preventDefault(); q.setPointerCapture(e.pointerId);
    const k = e.target.dataset.k, da = { ...t }, b = tela.getBoundingClientRect(), { clientX: x, clientY: y } = e;
    q.onpointermove = v => muovi(k, (v.clientX - x) / b.width * 1000, (v.clientY - y) / b.height * 1000, da);
    q.onpointerup = q.onpointercancel = () => { q.onpointermove = null; };
  };
  q.onkeydown = e => { const v = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key]; if (v && e.target.dataset.k) { e.preventDefault(); muovi(e.target.dataset.k, ...v, { ...t }); } };
  r.oninput = () => { t.gradi = +r.value; gira(); };
  const cambia = v => { Object.assign(t, v); gira(); };
  return new Promise(ok => {
    let esito = null;
    d.onclick = e => {
      const b = e.target.closest('button')?.dataset; if (!b) return;
      if ('auto' in b) cambia(auto); if ('tutta' in b) cambia(INTERA);
      if ('ok' in b) { esito = { ...t }; d.close(); } if ('chiudi2' in b) d.close();
    };
    d.onclose = () => ok(esito);
    gira(); d.showModal();
  });
}
