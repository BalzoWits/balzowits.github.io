// La pianta: disegno SVG, spostamento e zoom con dito o mouse, scelta dei mobili e modifica (sposta, ridimensiona).
import { disegno, disegnoSfondo, tipo } from './tipi.js';
import { leggiDisegno } from './modello.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pts = p => p.map(q => q.join(',')).join(' ');
const centro = poly => {
  let a = 0, x = 0, y = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], f = p[0] * q[1] - q[0] * p[1]; a += f; x += (p[0] + q[0]) * f; y += (p[1] + q[1]) * f; });
  return a ? [x / 3 / a, y / 3 / a] : poly[0];
};
const fermo = matchMedia('(prefers-reduced-motion: reduce)');

export class Mappa {
  /** azioni: { tocca(tipo, id), sposta(tipo, id, valori) } */
  constructor(svg, azioni) {
    Object.assign(this, { svg, azioni, vista: null, piano: null, modifica: false, scelto: null, evidenza: new Set(), dita: new Map() });
    svg.addEventListener('pointerdown', e => this.giu(e)); svg.addEventListener('pointermove', e => this.muovi(e));
    for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, e => this.su(e));
    svg.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
    this.oss = new ResizeObserver(() => { const w = svg.clientWidth, h = svg.clientHeight; if (!w || !h) return; if (this.misura && this.vista && (w !== this.misura[0] || h !== this.misura[1])) this.rifai = true; this.misura = [w, h]; if (this.rifai) { this.rifai = false; this.mira ? this.vaiA(this.mira) : this.adatta(); } });
    this.oss.observe(svg);
  }

  // ---------- vista ----------
  // vista = centro (x, y) e u = centimetri per pixel
  applicaVista() {
    const { x, y, u } = this.vista, w = this.svg.clientWidth * u, h = this.svg.clientHeight * u;
    this.svg.setAttribute('viewBox', `${x - w / 2} ${y - h / 2} ${w} ${h}`); this.svg.style.setProperty('--u', u);
    this.svg.classList.toggle('lontano', u > 1.55); this.svg.classList.toggle('vicino', u < .8);
  }
  limiti() {
    const d = this.dis || { stanze: [] }, p = [...(d.muri || []).flat(), ...d.stanze.flatMap(s => s.poly)];
    for (const m of this.mobili || []) p.push([m.x - m.w / 2, m.y - m.d / 2], [m.x + m.w / 2, m.y + m.d / 2]);
    if (!p.length) return [-100, -100, 700, 500];
    const X = p.map(q => q[0]), Y = p.map(q => q[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  }
  adatta(anima) {
    const [a, b, c, d] = this.limiti(), W = this.svg.clientWidth || 400, H = this.svg.clientHeight || 400; this.mira = null;
    // in basso restano liberi i tasti dei piani
    const u = Math.max((c - a) / (W - 36), (d - b) / (H - 92), .3); this.uPiano = u;
    this.vai({ x: (a + c) / 2, y: (b + d) / 2 + 24 * u, u }, anima);
  }
  vaiA(id, anima = true) {
    const m = (this.mobili || []).find(q => q.id === id); if (!m) return; this.mira = id;
    this.vai({ x: m.x, y: m.y, u: Math.max(.5, Math.min(1, Math.max(m.w, m.d) / Math.min(this.svg.clientWidth, this.svg.clientHeight) * 2.6)) }, anima);
  }
  vai(v, anima) {
    cancelAnimationFrame(this.anim);
    if (!anima || !this.vista || fermo.matches) { this.vista = v; this.applicaVista(); return; }
    const da = { ...this.vista }, t0 = performance.now();
    const passo = t => { const k = Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; for (const c of ['x', 'y', 'u']) this.vista[c] = da[c] + (v[c] - da[c]) * e; this.applicaVista(); if (k < 1) this.anim = requestAnimationFrame(passo); };
    this.anim = requestAnimationFrame(passo);
  }
  punto(cx, cy) { const r = this.svg.getBoundingClientRect(), { x, y, u } = this.vista; return { x: x + (cx - r.left - r.width / 2) * u, y: y + (cy - r.top - r.height / 2) * u }; }
  zoom(k, cx, cy) {
    const r = this.svg.getBoundingClientRect(); cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
    cancelAnimationFrame(this.anim); const p = this.punto(cx, cy), u = Math.min(6, Math.max(.15, this.vista.u * k)), f = u / this.vista.u;
    this.vista = { x: p.x + (this.vista.x - p.x) * f, y: p.y + (this.vista.y - p.y) * f, u }; this.applicaVista();
  }

  // ---------- dita e mouse ----------
  giu(e) {
    if (e.button > 0) return; this.svg.setPointerCapture(e.pointerId); cancelAnimationFrame(this.anim);
    this.dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.dita.size > 1) { this.gesto = null; this.presa = null; this.disegna(); return; }
    const el = e.target.closest('[data-id]'), man = e.target.closest('[data-maniglia]');
    this.gesto = { x: e.clientX, y: e.clientY, mosso: false, cosa: el && { t: el.dataset.t, id: el.dataset.id } };
    const sel = this.scelto;
    if (this.modifica && sel && (man || (el && el.dataset.id === sel.id))) {
      const o = this.oggettoMappa(sel); if (o) this.presa = { tipo: man ? 'misura' : 'posto', o: { ...o }, da: this.punto(e.clientX, e.clientY), sel };
    }
  }
  oggettoMappa({ t, id }) {
    if (t === 'posto') return this.mobili.find(m => m.id === id);
    const s = this.dis.stanze.find(q => q.id === id); if (!s || !s.rett) return null;
    const [x, y, w, d] = s.rett; return { x: x + w / 2, y: y + d / 2, w, d, rot: 0 };
  }
  muovi(e) {
    const p = this.dita.get(e.pointerId); if (!p) return;
    const prima = { ...p }; p.x = e.clientX; p.y = e.clientY;
    if (this.dita.size === 2) {
      const [a, b] = [...this.dita.values()], altro = a === p ? b : a, L = (q, r) => Math.hypot(q.x - r.x, q.y - r.y) || 1;
      this.zoom(L(prima, altro) / L(p, altro), (p.x + altro.x) / 2, (p.y + altro.y) / 2);
      this.vista.x -= (p.x - prima.x) / 2 * this.vista.u; this.vista.y -= (p.y - prima.y) / 2 * this.vista.u; this.applicaVista(); return;
    }
    const g = this.gesto; if (!g) return;
    if (!g.mosso && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return; g.mosso = true;
    if (!this.presa) { this.mira = null; this.vista.x -= (p.x - prima.x) * this.vista.u; this.vista.y -= (p.y - prima.y) * this.vista.u; this.applicaVista(); return; }
    const q = this.punto(e.clientX, e.clientY), { o, da, tipo: t, sel } = this.presa, a = (o.rot || 0) * Math.PI / 180, r5 = v => Math.round(v / 5) * 5;
    let n;
    if (t === 'posto') n = this.aggancia({ ...o, x: o.x + q.x - da.x, y: o.y + q.y - da.y }, sel);
    else {
      // si tira l'angolo in basso a destra, quello opposto resta fermo
      const dx = q.x - da.x, dy = q.y - da.y, w = Math.max(10, r5(o.w + dx * Math.cos(a) + dy * Math.sin(a))), d = Math.max(10, r5(o.d - dx * Math.sin(a) + dy * Math.cos(a)));
      const lx = (w - o.w) / 2, ly = (d - o.d) / 2; n = { ...o, w, d, x: o.x + lx * Math.cos(a) - ly * Math.sin(a), y: o.y + lx * Math.sin(a) + ly * Math.cos(a) };
    }
    this.presa.n = n; this.bozza = { sel, n }; this.disegna();
  }
  /** Griglia di 5 cm, ma i lati vicini a un muro (o a un'altra stanza) ci si attaccano. */
  aggancia(o, sel) {
    const giro = Math.round((o.rot || 0) / 90) % 2 !== 0, mw = (giro ? o.d : o.w) / 2, md = (giro ? o.w : o.d) / 2;
    const P = this.dis.stanze.filter(s => s.id !== sel.id).flatMap(s => s.poly), toll = Math.min(18, 12 * this.vista.u);
    const lato = (c, m, linee) => { let b = null; for (const l of linee) for (const s of [-1, 1]) { const k = l - s * m, e = Math.abs(k - c); if (e < toll && (!b || e < b.e)) b = { k, e }; } return b ? b.k : Math.round((c - m) / 5) * 5 + m; };
    return { ...o, x: lato(o.x, mw, P.map(p => p[0])), y: lato(o.y, md, P.map(p => p[1])) };
  }
  su(e) {
    if (!this.dita.delete(e.pointerId)) return; const g = this.gesto, pr = this.presa; this.gesto = this.presa = this.bozza = null;
    if (e.type === 'pointercancel') return this.disegna();
    if (pr?.n) return this.azioni.sposta(pr.sel.t, pr.sel.id, pr.n);
    if (g && !g.mosso) { const c = g.cosa; this.azioni.tocca(c?.t || null, c?.id); }
  }

  // ---------- disegno ----------
  mostra(stato, idPiano, { conta = {}, scelto = null, evidenza = [], modifica = false, trovati = false } = {}) {
    const cambiato = this.piano !== idPiano; this.piano = idPiano; this.dis = leggiDisegno(stato.piani?.[idPiano]);
    this.mobili = Object.entries(stato.posti || {}).filter(([id, p]) => p.piano === idPiano && p.x != null && (!p.sparito || conta[id])).map(([id, p]) => ({ id, ...p })).sort((a, b) => !!b.sparito - !!a.sparito || !!tipo(a.tipo).alto - !!tipo(b.tipo).alto);
    Object.assign(this, { conta, scelto, evidenza: new Set(evidenza), modifica, trovati });
    if (cambiato || !this.vista) this.adatta(); this.disegna();
  }
  disegna() {
    const d = this.dis; if (!d) return; const boz = this.bozza;
    const stanze = d.stanze.map(s => (boz && boz.sel.id === s.id ? { ...s, poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [boz.n.x + a * boz.n.w / 2, boz.n.y + b * boz.n.d / 2]) } : s));
    const mobili = this.mobili.map(m => (boz && boz.sel.id === m.id ? { ...m, ...boz.n } : m)), acceso = this.evidenza.size > 0;
    const ombra = (d.muri || []).map(m => `<polygon points="${pts(m)}"/>`).join('') + stanze.map(s => `<polygon points="${pts(s.poly)}"/>`).join('');
    let o = `<g class="ombra" transform="translate(9 14)">${ombra}</g>`;
    for (const s of stanze) o += `<polygon class="stanza c${s.colore % 8}${d.muri ? '' : ' muro'}${this.scelto?.id === s.id ? ' presa' : ''}" points="${pts(s.poly)}" data-t="stanza" data-id="${esc(s.id)}"/>`;
    o += '<g class="arredi">' + (d.arredi || []).map(a => `<g transform="translate(${a.x} ${a.y}) rotate(${a.rot})">${disegnoSfondo(a.t, a.w, a.d)}</g>`).join('') + '</g>';
    if (d.muri) o += `<g class="muri">${d.muri.map(m => `<polygon points="${pts(m)}"/>`).join('')}</g>`;
    for (const a of d.aperture || []) {
      o += `<polygon class="${a.t === 'f' ? 'finestra' : 'soglia'}" points="${pts(a.q)}"/>`;
      for (const [cx, cy, px, py, ex, ey, r, v] of a.a || []) o += `<path class="anta" d="M${cx} ${cy}L${px} ${py}"/><path class="arco" d="M${px} ${py}A${r} ${r} 0 0 ${v} ${ex} ${ey}"/>`;
    }
    for (const s of stanze) { const [x, y] = this.postoNome(s, mobili); if (s.nome) o += `<g transform="translate(${x} ${y})"><text class="nome-stanza">${esc(s.nome)}</text></g>`; }
    for (const m of mobili) {
      const t = tipo(m.tipo), q = acceso ? (this.evidenza.has(m.id) ? ' acceso' : ' spento') : '', sel = this.scelto?.id === m.id ? ' preso' : '';
      o += `<g class="mobile ${t.tinta}${t.alto ? ' alto' : ''}${m.sparito ? ' sparito' : ''}${q}${sel}" transform="translate(${m.x} ${m.y}) rotate(${m.rot || 0})" data-t="posto" data-id="${esc(m.id)}" role="button" aria-label="${esc(m.nome)}"><rect class="tocco" x="${-m.w / 2 - 6}" y="${-m.d / 2 - 6}" width="${m.w + 12}" height="${m.d + 12}"/>${disegno(m.tipo, m.w, m.d)}${sel && this.modifica ? `<g data-maniglia="1" transform="translate(${m.w / 2} ${m.d / 2})"><circle class="maniglia-tocco" r="22"/><circle class="maniglia" r="8"/></g>` : ''}</g>`;
    }
    const sr = this.modifica && this.scelto?.t === 'stanza' && stanze.find(s => s.id === this.scelto.id);
    if (sr?.rett) o += `<g data-maniglia="1" transform="translate(${sr.poly[2]})"><circle class="maniglia-tocco" r="22"/><circle class="maniglia" r="8"/></g>`;
    for (const m of mobili) {
      const su = this.evidenza.has(m.id);
      if (su) o += `<g class="segna" transform="translate(${m.x} ${m.y})"><g><circle class="onda" r="14"/><path class="spillo" d="M0 0C-4-9-15-15-15-27a15 15 0 1 1 30 0C15-15 4-9 0 0Z"/><circle class="spillo-c" cy="-27" r="5.5"/></g></g>`;
      else if (this.conta[m.id] && !acceso && !this.modifica) o += `<g class="conta${m.sparito ? ' manca' : ''}" transform="translate(${m.x} ${m.y})"><g><circle r="10"/><text dy=".36em">${m.sparito ? '!' : this.conta[m.id]}</text></g></g>`;
    }
    this.svg.innerHTML = o;
  }
  /** Il punto della stanza piu' libero dai mobili, per scriverci il nome. */
  postoNome(s, mobili) {
    const c = centro(s.poly), X = s.poly.map(p => p[0]), Y = s.poly.map(p => p[1]), u = Math.min(2.3, Math.max(.9, this.uPiano || 1.3)), mw = s.nome.length * 4.2 * u, mh = 9 * u, a = Math.min(...X) + mw + 6, b = Math.max(...X) - mw - 6;
    const ing = [...mobili, ...(this.dis.arredi || [])].map(m => { const g = Math.round((m.rot || 0) / 90) % 2 !== 0; return [m.x, m.y, (g ? m.d : m.w) / 2, (g ? m.w : m.d) / 2]; });
    const dentro = (x, y) => { let i = false; for (let k = 0, j = s.poly.length - 1; k < s.poly.length; j = k++) { const [ax, ay] = s.poly[k], [bx, by] = s.poly[j]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) i = !i; } return i; };
    let best = c, v = Infinity;
    for (let i = 0; i <= 8; i++) for (let j = 1; j < 14; j++) {
      const x = a < b ? a + (b - a) * i / 8 : c[0], y = Math.min(...Y) + (Math.max(...Y) - Math.min(...Y)) * j / 14; if (!dentro(x, y)) continue;
      let costo = Math.hypot(x - c[0], y - c[1]) * .25; for (const [mx, my, w, h] of ing) { const ox = mw + w - Math.abs(x - mx), oy = mh + h - Math.abs(y - my); if (ox > 0 && oy > 0) costo += 60 + Math.min(ox, oy) * 8; }
      if (costo < v) { v = costo; best = [x, y]; }
    }
    return best;
  }
}
