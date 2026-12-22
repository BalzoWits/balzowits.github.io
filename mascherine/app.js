import * as G from './geometry.js?v=3';
import { to3MF, toSTL } from './export.js?v=3';

const $ = (id) => document.getElementById(id);
const FONTS = { 'Press Start': 'Pixel', Bebas: 'Bebas Neue', 'Black Ops': 'Black Ops One', Marker: 'Permanent Marker', Pacifico: 'Pacifico' };
const SHELLS = { Giallo: '#f0cf2c', Rosso: '#ef4b4f', Blu: '#3d55d6', Verde: '#7cc242', Viola: '#9a6fd0', Grigio: '#c9c7c1' };
const DARK_TEXT = '#1b1b1e';

// ---------- stato
// livelli: posizione e misure in frazioni dello schermo, così la grana si può cambiare quando si vuole
const fresh = () => ({ grid: '160x144', neg: false, layers: [], paint: null, kind: 'completa', rim: true, mode: 'filo', down: false, T: 2, depth: 0.6, pw: G.PLATE.w, ph: G.PLATE.h, ftext: '', ffont: 'Bebas', fsize: 7 });
let exploded = false, S = fresh(), sel = -1, tool = 'move', brush = 1, light = true, zoom = false, view = '2d', shell = 'Giallo';
const imgs = new Map(); // dataURL -> Image
const dims = () => S.grid.split('x').map(Number);
const smooth = () => S.grid === '640x576';

// annulla: istantanee prese a fine azione (il ritocco è copiato, le immagini sono stringhe condivise)
const snap = () => ({ ...S, layers: S.layers.map((l) => ({ ...l })), paint: S.paint && { ...S.paint, d: S.paint.d.slice() } });
let hist = [], future = [], last = snap();
function commit() { hist.push(last); if (hist.length > 60) hist.shift(); future = []; last = snap(); histButtons(); store(); }
function travel(from, to) {
  if (!from.length) return;
  to.push(last); last = from.pop(); S = last; last = snap();
  if (sel >= S.layers.length) sel = -1;
  syncForm(); histButtons(); update(); store();
}
function histButtons() { $('undo').disabled = !hist.length; $('redo').disabled = !future.length; }

const enc = (p) => { if (!p) return null; let o = '', i = 0; while (i < p.d.length) { let j = i; while (j < p.d.length && p.d[j] === p.d[i]) j++; o += (j - i).toString(36) + 'abc'[p.d[i]].toUpperCase(); i = j; } return { W: p.W, H: p.H, r: o }; };
const dec = (p) => {
  if (!p) return null;
  const [ok, W, H] = [/^([0-9a-z]+[ABC])*$/.test(p.r), p.W | 0, p.H | 0];
  if (!ok || W < 1 || H < 1 || W * H > 1e6) return null;
  const d = new Uint8Array(W * H); let i = 0;
  for (const m of p.r.matchAll(/([0-9a-z]+)([ABC])/g)) { const n = parseInt(m[1], 36); d.fill('ABC'.indexOf(m[2]), i, i + n); i += n; }
  return { W, H, d };
};
const toJSON = () => JSON.stringify({ app: 'mascherine', v: 1, ...S, paint: enc(S.paint) });
async function fromJSON(txt) {
  const o = JSON.parse(txt);
  if (o.app !== 'mascherine' || !Array.isArray(o.layers)) throw new Error('formato');
  const n = fresh(), num = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  if (['160x144', '80x72', '640x576'].includes(o.grid)) n.grid = o.grid;
  n.kind = o.kind === 'schermo' ? 'schermo' : 'completa'; n.rim = o.rim !== false; n.neg = !!o.neg; n.down = !!o.down; n.mode = o.mode === 'rilievo' ? 'rilievo' : 'filo';
  for (const id of ['T', 'depth', 'pw', 'ph', 'fsize']) n[id] = num(o[id], +$(id).min, +$(id).max, n[id]);
  n.ftext = String(o.ftext || '').slice(0, 28); if (FONTS[o.ffont]) n.ffont = o.ffont;
  n.paint = dec(o.paint);
  for (const l of o.layers.slice(0, 50)) {
    const b = { x: num(l.x, -2, 3, .5), y: num(l.y, -2, 3, .5), size: num(l.size, .01, 8, 1), inv: !!l.inv };
    if (l.type === 'img' && /^data:image\//.test(l.src)) n.layers.push({ type: 'img', name: String(l.name || 'Immagine'), src: l.src, ...b, thr: num(l.thr, 1, 255, 128), dither: !!l.dither });
    if (l.type === 'txt') n.layers.push({ type: 'txt', text: String(l.text || '').slice(0, 300), font: FONTS[l.font] ? l.font : 'Press Start', halo: num(l.halo, 0, 6, 0), ...b });
  }
  await Promise.all(n.layers.filter((l) => l.src).map((l) => loadImg(l.src)));
  return n;
}
let storeT;
function store() { clearTimeout(storeT); storeT = setTimeout(() => { try { localStorage.setItem('mascherine', toJSON()); } catch { /* pieno o bloccato: pazienza */ } }, 500); }

// ---------- dal progetto alla maschera
const work = document.createElement('canvas'), wg = work.getContext('2d', { willReadFrequently: true });
const meas = document.createElement('canvas').getContext('2d');
const fontPx = (l, H) => { const p = l.size * H; return l.font === 'Press Start' && !smooth() ? Math.max(8, Math.round(p / 8) * 8) : Math.max(4, p); };
function textBox(l, H) {
  const px = fontPx(l, H), lines = l.text.split('\n');
  meas.font = `${px}px "${l.font}"`;
  const lh = px * (l.font === 'Press Start' ? 1.25 : 1.15), m = lines.map((t) => meas.measureText(t));
  const L = m.map((q) => q.actualBoundingBoxLeft), ws = m.map((q, i) => Math.max(0, L[i] + q.actualBoundingBoxRight));
  const ys = m.flatMap((q, i) => (ws[i] ? [i * lh - q.actualBoundingBoxAscent, i * lh + q.actualBoundingBoxDescent] : []));
  const top = ys.length ? Math.min(...ys) : -px, h = ys.length ? Math.max(...ys) - top : px;
  return { px, lines, lh, L, ws, top, h };
}
// riquadro del livello in pixel della griglia
function box(l) {
  const [W, H] = dims();
  if (l.type === 'txt') { const b = textBox(l, H), w = Math.max(...b.ws, 4); return { x: l.x * W - w / 2, y: l.y * H - b.h / 2, w, h: b.h }; }
  const im = imgs.get(l.src), k = l.size * Math.min(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
  return { x: l.x * W - w / 2, y: l.y * H - h / 2, w, h };
}

function drawLayer(l, f, W, H) {
  work.width = W; work.height = H;
  const b = box(l);
  if (l.type === 'txt') {
    const t = textBox(l, H), crisp = !smooth();
    wg.font = `${t.px}px "${l.font}"`; wg.textBaseline = 'alphabetic'; wg.fillStyle = '#000'; wg.strokeStyle = '#000'; wg.lineJoin = 'round';
    const pass = (halo) => {
      wg.clearRect(0, 0, W, H);
      t.lines.forEach((s, i) => {
        let x = l.x * W - t.ws[i] / 2 + t.L[i], y = b.y - t.top + i * t.lh;
        if (crisp) { x = Math.round(x); y = Math.round(y); }
        if (halo) { wg.lineWidth = halo; wg.strokeText(s, x, y); }
        wg.fillText(s, x, y);
      });
      return wg.getImageData(0, 0, W, H).data;
    };
    if (l.halo) { const d = pass(l.halo * 2 * W / 160); for (let i = 0; i < f.length; i++) { const a = d[4 * i + 3]; f[i] = l.inv ? Math.max(f[i], a) : Math.min(f[i], 255 - a); } }
    const d = pass(0);
    for (let i = 0; i < f.length; i++) { const a = d[4 * i + 3]; f[i] = l.inv ? Math.min(f[i], 255 - a) : Math.max(f[i], a); }
    return;
  }
  const im = imgs.get(l.src);
  let src = im, w = im.width, h = im.height;
  // riduzioni forti a metà per volta, altrimenti il browser salta dei pixel
  while (w > b.w * 2.01 && h > b.h * 2.01) {
    const c = document.createElement('canvas'); c.width = Math.ceil(w / 2); c.height = Math.ceil(h / 2);
    c.getContext('2d').drawImage(src, 0, 0, w, h, 0, 0, c.width, c.height); src = c; w = c.width; h = c.height;
  }
  wg.imageSmoothingEnabled = b.w < im.width || smooth(); wg.imageSmoothingQuality = 'high';
  const x = smooth() ? b.x : Math.round(b.x), y = smooth() ? b.y : Math.round(b.y);
  wg.drawImage(src, 0, 0, w, h, x, y, Math.max(1, smooth() ? b.w : Math.round(b.w)), Math.max(1, smooth() ? b.h : Math.round(b.h)));
  const d = wg.getImageData(0, 0, W, H).data, n = W * H, g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = d[4 * i + 3] / 255; let L = lum(d, 4 * i); if (l.inv) L = 255 - L;
    g[i] = L * a + 255 * (1 - a);
  }
  if (l.dither && !smooth()) { // Atkinson: lascia respirare chiari e scuri, come le vecchie fotocamere a 2 colori
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!d[4 * i + 3]) continue;
      const o = g[i] < l.thr ? 0 : 255, e = (g[i] - o) / 8; g[i] = o;
      for (const [dx, dy] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) if (x + dx >= 0 && x + dx < W && y + dy < H) g[i + dy * W + dx] += e;
    }
  }
  for (let i = 0; i < n; i++) { const v = 128 + l.thr - g[i]; f[i] = Math.max(f[i], smooth() ? Math.max(0, Math.min(255, v)) : v > 128 ? 255 : 0); }
}
const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

let mask;
function render() {
  const [W, H] = dims(), f = new Uint8Array(W * H);
  for (const l of S.layers) drawLayer(l, f, W, H);
  if (S.neg) for (let i = 0; i < f.length; i++) f[i] = 255 - f[i];
  const p = S.paint;
  if (p) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = p.d[(y * p.H / H | 0) * p.W + (x * p.W / W | 0)]; if (v) f[y * W + x] = v === 1 ? 255 : 0;
  }
  if (!smooth()) for (let i = 0; i < f.length; i++) f[i] = f[i] >= 128 ? 255 : 0;
  mask = { f, W, H, smooth: smooth() };
}

// ---------- disegno a schermo
const cv = $('cv'), cg = cv.getContext('2d'), scr = document.createElement('canvas'), sg = scr.getContext('2d');
let R = { k: 1, x: 0, y: 0, w: 1, h: 1 }; // schermo dentro il canvas, in pixel del dispositivo
function draw() {
  const dpr = devicePixelRatio || 1, cw = Math.round(cv.clientWidth * dpr), ch = Math.round(cv.clientHeight * dpr);
  if (!cw || !ch) return;
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  cg.clearRect(0, 0, cw, ch);
  const fw = zoom ? G.WIN.w + 2 : 123, fh = zoom ? G.WIN.h + 2 : 110.5, k = Math.min(cw / fw, ch / fh);
  const X = (x) => cw / 2 + x * k, Y = (y) => ch / 2 - (y - (zoom ? G.WIN.cy : 0)) * k;
  R = { k, x: X(G.WIN.x0), y: Y(G.WIN.y1), w: G.WIN.w * k, h: G.WIN.h * k };
  if (!zoom) {
    cg.beginPath(); G.OUTLINE.forEach(([x, y], i) => (i ? cg.lineTo(X(x), Y(y)) : cg.moveTo(X(x), Y(y)))); cg.closePath();
    cg.fillStyle = '#17181c'; cg.fill();
    if (S.ftext) {
      const px = frameFontPx(k); cg.font = `${px}px "${S.ffont}"`; cg.fillStyle = '#e9e7e0'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
      cg.fillText(S.ftext, X(0), Y(G.TEXT_AREA.cy)); cg.textAlign = 'start';
    }
  } else { cg.fillStyle = '#17181c'; cg.fillRect(R.x - k, R.y - k, R.w + 2 * k, R.h + 2 * k); }
  const { f, W, H } = mask, im = sg.createImageData(W, H);
  scr.width = W; scr.height = H;
  for (let i = 0; i < f.length; i++) { im.data[4 * i] = 20; im.data[4 * i + 1] = 19; im.data[4 * i + 2] = 22; im.data[4 * i + 3] = mask.smooth ? Math.max(0, Math.min(255, (f[i] - 112) * 8)) : f[i]; }
  sg.putImageData(im, 0, 0);
  if (light) {
    const g = cg.createRadialGradient(R.x + R.w / 2, R.y + R.h / 2, 0, R.x + R.w / 2, R.y + R.h / 2, R.w * .7);
    g.addColorStop(0, '#fffbe9'); g.addColorStop(.5, '#ffe9ae'); g.addColorStop(1, '#f6c560'); cg.fillStyle = g;
  } else cg.fillStyle = '#e4e3dd';
  cg.fillRect(R.x, R.y, R.w, R.h);
  cg.imageSmoothingEnabled = mask.smooth; cg.save(); cg.beginPath(); cg.rect(R.x, R.y, R.w, R.h); cg.clip(); const o = mask.smooth ? 1.5 : 0; cg.drawImage(scr, R.x - o, R.y - o, R.w + 2 * o, R.h + 2 * o); cg.restore();
  if (guides.length) {
    cg.save(); cg.strokeStyle = '#00b3ff'; cg.lineWidth = 1.5 * dpr; cg.beginPath();
    for (const [ax, t] of guides) { if (ax === 'x') { const x = R.x + t * R.w; cg.moveTo(x, R.y - 14 * dpr); cg.lineTo(x, R.y + R.h + 14 * dpr); } else { const y = R.y + t * R.h; cg.moveTo(R.x - 14 * dpr, y); cg.lineTo(R.x + R.w + 14 * dpr, y); } }
    cg.stroke(); cg.restore();
  }
  const l = S.layers[sel];
  if (l && tool === 'move') {
    const b = box(l), s = R.w / W, t = R.h / H;
    cg.save(); cg.beginPath(); cg.rect(0, 0, cw, ch); cg.lineWidth = 2 * dpr; cg.setLineDash([6 * dpr, 4 * dpr]);
    cg.strokeStyle = '#ff4f7b'; cg.strokeRect(R.x + b.x * s, R.y + b.y * t, b.w * s, b.h * t); cg.setLineDash([]);
    const h = handle(b); cg.fillStyle = '#ff4f7b'; cg.beginPath(); cg.arc(h.x, h.y, 8 * dpr, 0, 7); cg.fill(); cg.restore();
  }
}
// maniglia per ridimensionare: angolo in basso a destra, tenuta dentro il canvas
function handle(b) { const [W, H] = dims(), m = 10 * (devicePixelRatio || 1); return { x: Math.min(cv.width - m, Math.max(m, R.x + (b.x + b.w) * R.w / W)), y: Math.min(cv.height - m, Math.max(m, R.y + (b.y + b.h) * R.h / H)) }; }

let raf = 0, warnT, buildT;
function update() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(); if (view === '2d') draw(); clearTimeout(warnT); warnT = setTimeout(warnings, 250); if (view === '3d') { clearTimeout(buildT); buildT = setTimeout(show3d, 300); } });
}
function warnings() {
  const { f, W, H } = mask, out = [];
  if (!f.some((v) => v >= 128)) { $('warn').replaceChildren(); return; }
  if (!mask.smooth && W === 160) { const n = G.lonely(f, W, H); if (n > 40) out.push(`Ci sono ${n} pixel isolati da 0,48 mm: con l'ugello da 0,4 alcuni possono saltare. Prova la grana 80×72 oppure l'ugello da 0,2.`); }
  if (mask.smooth && G.thinShare(f, W, H, 1) > 0.04) out.push('Alcuni tratti neri sono più sottili di 0,4 mm e lo slicer potrebbe saltarli.');
  $('warn').replaceChildren(...out.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
}

// ---------- aggancio (calamita): bordi e centro dello schermo e degli altri livelli
let snapOn = true, guides = [];
const SNAP = 7; // distanza in pixel dello schermo
function targets(skip) {
  const [W, H] = dims(), X = [0, .5, 1], Y = [0, .5, 1];
  S.layers.forEach((o, i) => { if (i === skip) return; const b = box(o); X.push(b.x / W, o.x, (b.x + b.w) / W); Y.push(b.y / H, o.y, (b.y + b.h) / H); });
  return { X, Y };
}
// sposta: per ogni asse sceglie la coppia (lato o centro del livello, linea) più vicina
function snapMove(l, free) {
  guides = []; if (!snapOn || free) return;
  const [W, H] = dims(), b = box(l), T = targets(sel), d = devicePixelRatio || 1;
  for (const [ax, half, list, len] of [['x', b.w / W / 2, T.X, R.w], ['y', b.h / H / 2, T.Y, R.h]]) {
    let best = SNAP * d / len, to = null;
    // il centro prima dei lati, lo schermo prima degli altri livelli: a parità vince il primo
    for (const o of [0, -half, half]) for (const t of list) { const e = Math.abs(l[ax] + o - t); if (e < best - 1e-6) { best = e; to = t - o; } }
    if (to === null) continue;
    l[ax] = to;
    for (const t of new Set(list)) if ([0, -half, half].some((o) => Math.abs(to + o - t) < 1e-4)) guides.push([ax, t]);
  }
}
// ridimensiona (dal centro): i lati si fermano su bordi dello schermo e lati degli altri
function snapSize(l, free) {
  guides = []; if (!snapOn || free || (l.type === 'txt' && !smooth())) return;
  const [W, H] = dims(), b = box(l), T = targets(sel), d = devicePixelRatio || 1; let best = SNAP * d, k = 1;
  for (const [c, half, list, len] of [[l.x, b.w / W / 2, T.X, R.w], [l.y, b.h / H / 2, T.Y, R.h]]) for (const t of list) {
    const want = Math.abs(t - c), e = Math.abs(want - half) * len; if (want > .01 && e < best) { best = e; k = want / half; }
  }
  if (k === 1) return;
  l.size *= k; const n = box(l);
  for (const [ax, c, half, list] of [['x', l.x, n.w / W / 2, T.X], ['y', l.y, n.h / H / 2, T.Y]]) for (const t of new Set(list)) if (Math.abs(Math.abs(t - c) - half) < 1e-3) guides.push([ax, t]);
}

// ---------- puntatore
const pts = new Map(); let act = null;
const pos = (e) => { const r = cv.getBoundingClientRect(), d = cv.width / r.width; return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d }; };
const cell = (p) => { const [W, H] = dims(); return [Math.floor((p.x - R.x) / R.w * W), Math.floor((p.y - R.y) / R.h * H)]; };
function paintLayer() {
  const [W, H] = dims(), p = S.paint;
  if (p && p.W === W && p.H === H) return p;
  const d = new Uint8Array(W * H);
  if (p) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = p.d[(y * p.H / H | 0) * p.W + (x * p.W / W | 0)];
  return (S.paint = { W, H, d });
}
function dab(p, cx, cy, v) {
  const s = smooth() ? brush * 4 : brush, a = Math.floor((s - 1) / 2), r2 = s * s / 4, c = (s - 1) / 2;
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    if (s > 3 && (i - c) ** 2 + (j - c) ** 2 > r2) continue;
    const x = cx - a + i, y = cy - a + j; if (x >= 0 && y >= 0 && x < p.W && y < p.H) p.d[y * p.W + x] = v;
  }
}
function stroke(p, [x0, y0], [x1, y1], v) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) dab(p, Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), v); }
function flood([x, y]) {
  const { f, W, H } = mask; if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const on = f[y * W + x] >= 128, p = paintLayer(), v = on ? 2 : 1, seen = new Uint8Array(W * H), st = [y * W + x]; seen[st[0]] = 1;
  while (st.length) {
    const i = st.pop(), a = i % W; p.d[i] = v;
    for (const j of [a ? i - 1 : -1, a < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j] && (f[j] >= 128) === on) { seen[j] = 1; st.push(j); }
  }
  return true;
}
cv.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  cv.setPointerCapture(e.pointerId); const p = pos(e); pts.set(e.pointerId, p);
  if (pts.size === 2 && tool === 'move' && S.layers[sel]) { const [a, b] = [...pts.values()]; act = { t: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), s: S.layers[sel].size }; return; }
  if (pts.size > 1) return;
  if (tool === 'move') {
    const [W, H] = dims(), dpr = devicePixelRatio || 1; let l = S.layers[sel];
    if (l) { const h = handle(box(l)); if (Math.hypot(h.x - p.x, h.y - p.y) < 20 * dpr) { const c = { x: R.x + l.x * R.w, y: R.y + l.y * R.h }; act = { t: 'size', c, d: Math.max(8, Math.hypot(p.x - c.x, p.y - c.y)), s: l.size }; return; } }
    const x = (p.x - R.x) / R.w * W, y = (p.y - R.y) / R.h * H;
    let i = S.layers.length - 1; for (; i >= 0; i--) { const b = box(S.layers[i]); if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) break; }
    if (i !== sel) { sel = i; lists(); }
    l = S.layers[sel]; if (l) act = { t: 'move', p, x: l.x, y: l.y };
    draw(); return;
  }
  const c = cell(p);
  if (tool === 'fill') { if (flood(c)) { lists(); update(); commit(); } return; }
  const pl = paintLayer(), v = tool === 'erase' ? 2 : 1;
  act = { t: tool, a: c, last: c, v, base: tool === 'line' ? pl.d.slice() : null };
  stroke(pl, c, c, v); update();
});
cv.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId)) return;
  const p = pos(e); pts.set(e.pointerId, p); if (!act) return;
  const l = S.layers[sel], [W, H] = dims();
  act.moved = true;
  if (act.t === 'move') { l.x = Math.round((act.x + (p.x - act.p.x) / R.w) * W) / W; l.y = Math.round((act.y + (p.y - act.p.y) / R.h) * H) / H; clampLayer(l); snapMove(l, e.altKey); }
  else if (act.t === 'size') { l.size = act.s * Math.hypot(p.x - act.c.x, p.y - act.c.y) / act.d; clampLayer(l); snapSize(l, e.altKey); syncSize(); }
  else if (act.t === 'pinch') { const [a, b] = [...pts.values()]; if (!b) return; l.size = act.s * Math.hypot(a.x - b.x, a.y - b.y) / act.d; clampLayer(l); syncSize(); }
  else if (act.t === 'line') { const pl = paintLayer(); pl.d.set(act.base); stroke(pl, act.a, cell(p), act.v); }
  else { for (const q of e.getCoalescedEvents?.() ?? [e]) { const c = cell(pos(q)); stroke(paintLayer(), act.last, c, act.v); act.last = c; } }
  update();
});
const up = (e) => { if (!pts.delete(e.pointerId) || !act) return; const a = act; if (guides.length) { guides = []; update(); } if (pts.size && a.t === 'pinch') { act = { t: 'none', moved: true }; return; } act = null; if (a.v) lists(); if (a.moved || a.v) commit(); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
let wheelT;
cv.addEventListener('wheel', (e) => { const l = S.layers[sel]; if (!l || tool !== 'move') return; e.preventDefault(); l.size *= Math.exp(-e.deltaY * 0.0012); clampLayer(l); syncSize(); update(); clearTimeout(wheelT); wheelT = setTimeout(commit, 400); }, { passive: false });
function clampLayer(l) { l.x = Math.max(-.5, Math.min(1.5, l.x)); l.y = Math.max(-.5, Math.min(1.5, l.y)); l.size = Math.max(.03, Math.min(l.type === 'txt' ? 1.2 : 6, l.size)); }

// ---------- livelli
const loadImg = (src) => imgs.get(src) || new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => { if (!i.width) return no(new Error('vuota')); imgs.set(src, i); ok(i); };
  i.onerror = () => no(new Error('immagine')); i.src = src;
});
async function addImage(blob, name = 'Immagine') {
  try {
    let src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    let im = await loadImg(src);
    // ridotta a 1200 px al massimo: così il progetto resta leggero; l'SVG diventa immagine
    const svg = /svg/.test(blob.type), k = svg ? 1200 / Math.max(im.width, im.height) : Math.min(1, 1200 / Math.max(im.width, im.height));
    if (k !== 1 || svg) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); imgs.delete(src); src = c.toDataURL('image/png'); im = await loadImg(src); }
    const a = analyse(im);
    S.layers.push({ type: 'img', name, src, x: .5, y: .5, size: 1, ...a, dither: false }); sel = S.layers.length - 1;
    setTool('move'); lists(); update(); commit();
  } catch { toast('Non riesco ad aprire questa immagine. Prova con un PNG o un JPG.'); }
}
// soglia automatica (Otsu); un disegno chiaro su trasparente va invertito, altrimenti sparisce
function analyse(im) {
  const c = document.createElement('canvas'), k = Math.min(1, 300 / Math.max(im.width, im.height)); c.width = Math.max(1, im.width * k); c.height = Math.max(1, im.height * k);
  const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data, h = new Float64Array(256); let n = 0, sum = 0, clear = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) { clear++; continue; } const L = Math.round(lum(d, i)); h[L]++; n++; sum += L; }
  if (!n) return { thr: 128, inv: false };
  const alpha = clear > .02 * (n + clear), inv = alpha && sum / n > 190;
  if (alpha) { const only = h.filter((v) => v > n * .02).length < 3; if (only) return { thr: inv ? 128 : Math.min(250, sum / n + 40), inv }; }
  let sB = 0, wB = 0, best = -1, a = 128, b = 128;
  for (let t = 0; t < 256; t++) { wB += h[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * h[t]; const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2; if (v > best * 1.000001) { best = v; a = b = t; } else if (v >= best * .999999) b = t; }
  const thr = Math.round((a + b) / 2) + 1; return { thr: inv ? 256 - thr : thr, inv };
}
function lists() {
  $('layers').replaceChildren(...S.layers.map((l, i) => {
    const li = document.createElement('li'); if (i === sel) li.className = 'sel';
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'nm', textContent: l.type === 'txt' ? l.text.replace(/\n/g, ' ') || 'Testo vuoto' : l.name });
    b.onclick = () => { sel = i; setTool('move'); lists(); draw(); };
    const x = Object.assign(document.createElement('button'), { type: 'button', className: 'x', textContent: 'Togli' }); x.setAttribute('aria-label', `Togli ${b.textContent}`);
    x.onclick = () => removeLayer(i);
    li.append(b, x); return li;
  }).reverse());
  if (S.paint && S.paint.d.some((v) => v)) {
    const li = document.createElement('li'), x = Object.assign(document.createElement('button'), { type: 'button', className: 'x', textContent: 'Togli' });
    x.onclick = () => { S.paint = null; lists(); update(); commit(); };
    li.append(Object.assign(document.createElement('span'), { className: 'nm', style: 'padding:6px 12px', textContent: 'Ritocchi a mano' }), x); $('layers').prepend(li);
  }
  props();
}
function removeLayer(i) { S.layers.splice(i, 1); sel = -1; lists(); update(); commit(); }
function field(label, input, wrap = 'label') { const l = document.createElement(wrap); if (input.type === 'checkbox') { l.className = 'chk'; l.append(input, ' ' + label); } else l.append(label, input); return l; }
const mk = (tag, o) => Object.assign(document.createElement(tag), o);
let sizeInput;
function syncSize() { if (sizeInput && S.layers[sel]) sizeInput.value = Math.log(S.layers[sel].size); }
function props() {
  const P = $('props'), l = S.layers[sel]; P.hidden = !l; P.replaceChildren(); if (!l) return;
  const live = (el, fn) => { el.addEventListener('input', () => { fn(el); update(); }); el.addEventListener('change', commit); return el; };
  if (l.type === 'txt') {
    const t = live(mk('textarea', { rows: 2, value: l.text, maxLength: 300 }), (e) => { l.text = e.value; const n = $('layers').querySelector('.sel .nm'); if (n) n.textContent = l.text.replace(/\n/g, ' ') || 'Testo vuoto'; });
    const s = mk('select', {}); for (const [k, v] of Object.entries(FONTS)) s.append(new Option(v, k, false, k === l.font)); live(s, (e) => { l.font = e.value; });
    P.append(field('Testo', t), field('Carattere', s));
  }
  sizeInput = live(mk('input', { type: 'range', min: Math.log(l.type === 'txt' ? .03 : .1), max: Math.log(l.type === 'txt' ? 1.2 : 6), step: .01, value: Math.log(l.size) }), (e) => { l.size = Math.exp(e.value); });
  P.append(field('Grandezza', sizeInput));
  const al = mk('div', { className: 'align' });
  const put = (ax, side) => () => { const [W, H] = dims(), b = box(l), half = (ax === 'x' ? b.w / W : b.h / H) / 2; l[ax] = side === 0 ? .5 : side < 0 ? half : 1 - half; update(); commit(); };
  for (const [n, ax, side] of [['Sinistra', 'x', -1], ['Centro', 'x', 0], ['Destra', 'x', 1], ['Alto', 'y', -1], ['Metà', 'y', 0], ['Basso', 'y', 1]]) al.append(mk('button', { type: 'button', textContent: n, onclick: put(ax, side) }));
  P.append(field('Allinea allo schermo', al, 'div'));
  if (l.type === 'txt') P.append(field('Bordo di stacco', live(mk('input', { type: 'range', min: 0, max: 6, step: 1, value: l.halo }), (e) => { l.halo = +e.value; })), field('Scritta chiara', live(mk('input', { type: 'checkbox', checked: l.inv }), (e) => { l.inv = e.checked; })));
  else {
    P.append(field('Quanto nero', live(mk('input', { type: 'range', min: 1, max: 255, value: l.thr }), (e) => { l.thr = +e.value; })), field('Inverti chiari e scuri', live(mk('input', { type: 'checkbox', checked: l.inv }), (e) => { l.inv = e.checked; })));
    if (!smooth()) P.append(field('Retino per le foto', live(mk('input', { type: 'checkbox', checked: l.dither }), (e) => { l.dither = e.checked; })));
    const im = imgs.get(l.src), [W, H] = dims(), box2 = mk('div', { className: 'two' });
    const go = (s) => () => { l.x = l.y = .5; l.size = s; syncSize(); update(); commit(); };
    const fit = mk('button', { type: 'button', textContent: 'Adatta' }), cover = mk('button', { type: 'button', textContent: 'Riempi tutto' });
    fit.onclick = go(1); cover.onclick = go(Math.max(W / im.width, H / im.height) / Math.min(W / im.width, H / im.height)); box2.append(fit, cover); P.append(box2);
  }
}

// ---------- esempi (disegni originali)
const PIX = {
  gatto: ['..#.......#.........', '.###.....###........', '.####...####........', '.###########........', '#############.......', '##..#####..##.......', '##..#####..##.......', '#############.....##', '######.######......#', '.####.#.####.......#', '..#########........#', '..##########......##', '.#############...##.', '.################...', '.###############....', '.##.###########.....', '.##.##.######.......', '.##.##..#####.......', '.##.##.######.......', '.######.######......'],
  razzo: ['.......##.......', '......####......', '.....######.....', '.....######.....', '....###..###....', '....##....##....', '....##....##....', '....###..###....', '....########....', '....########....', '...##########...', '..############..', '.##.########.##.', '##..########..##', '#....######....#', '.....######.....', '......#..#......', '.....#.##.#.....', '......#..#......', '.......##.......'],
};
async function sprite(rows, k) { const c = mk('canvas', { width: rows[0].length * k, height: rows.length * k }), g = c.getContext('2d'); rows.forEach((r, y) => [...r].forEach((q, x) => q === '#' && g.fillRect(x * k, y * k, k, k))); const src = c.toDataURL(); await loadImg(src); return src; }
const txt = (text, y, size, font = 'Press Start') => ({ type: 'txt', text, font, size, halo: 0, inv: false, x: .5, y });
async function example(n) {
  const L = [], pic = (name, src, y, size) => L.push({ type: 'img', name, src, x: .5, y, size, thr: 128, inv: false, dither: false });
  if (n === 'monti') {
    const c = mk('canvas', { width: 160, height: 144 }), g = c.getContext('2d'), peak = (x, cx, top, k) => top + Math.abs(x - cx) * k + (Math.floor(x / 3) * 7 % 3);
    for (let x = 0; x < 160; x++) {
      const a = peak(x, 104, 44, .95), b = peak(x, 46, 66, .8), t = Math.round(Math.min(a, b, 108)), [cx, top] = a < b ? [104, 44] : [46, 66];
      g.fillRect(x, t, 1, 112 - t);
      const snow = top + 20 + [0, 3, 6, 8, 6, 3][Math.floor(x / 2) % 6] - t - 2; // cima innevata, col profilo nero
      if (Math.abs(x - cx) < 24 && snow > 0) g.clearRect(x, t + 2, 1, snow);
    }
    for (let y = 114; y < 144; y += 5) g.fillRect((y * 37) % 60, y, 60 + (y * 13) % 50, 2);
    for (let y = -14; y < 15; y++) for (let x = -14; x < 15; x++) if (x * x + y * y < 190 && (x + 6) ** 2 + (y + 3) ** 2 > 150) g.fillRect(34 + x, 26 + y, 1, 1);
    for (const [x, y] of [[70, 14], [96, 24], [138, 12], [120, 34], [146, 44], [12, 52]]) { g.fillRect(x - 2, y, 5, 1); g.fillRect(x, y - 2, 1, 5); }
    const src = c.toDataURL(); await loadImg(src); pic('Monti', src, .5, 1);
  } else {
    pic(n === 'gatto' ? 'Gatto' : 'Razzo', await sprite(PIX[n], 4), .53, 80 / 144);
    L.push(txt(n === 'gatto' ? 'MIAO' : 'DECOLLO', .14, 16 / 144), txt('PREMI START', .92, 8 / 144));
  }
  S.layers = L; S.paint = null; S.neg = false; S.grid = '160x144'; sel = -1; syncForm(); update(); commit();
}

// ---------- calcolo 3D e download
let worker, jobs = new Map(), jid = 0;
function run(kind, m, text, opts) {
  if (!worker) {
    worker = new Worker('./worker.js?v=3', { type: 'module' });
    worker.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); busy(); data.error ? j.no(new Error(data.error)) : j.ok(data.out); };
    worker.onerror = () => { for (const j of jobs.values()) j.no(new Error('worker')); jobs.clear(); worker = null; busy(); };
  }
  return new Promise((ok, no) => { const id = ++jid; jobs.set(id, { ok, no }); busy(); worker.postMessage({ id, kind, mask: m, text, opts }); });
}
function busy() { $('busy').hidden = !jobs.size; }
const plateOpts = () => ({ w: S.pw, h: S.ph, T: S.T, depth: Math.min(S.depth, S.T - .4), mode: rimOn() ? 'filo' : S.mode, faceDown: rimOn() || (S.down && S.mode === 'filo'), rim: rimOn() });
const rimOn = () => S.kind === 'schermo' && S.rim; // il bordo obbliga a stampare col davanti sul piatto: così non servono supporti
const plate = (o = {}) => run('plate', mask, null, { ...plateOpts(), ...o });
// scritta della cornice, 10 pixel per mm
function frameFontPx(k, c = cg) { let px = S.fsize * k * (S.ffont === 'Pacifico' ? 1 : 1.3); c.font = `${px}px "${S.ffont}"`; const w = c.measureText(S.ftext).width, max = G.TEXT_AREA.w * k * .98; return w > max ? px * max / w : px; }
function frameMask() {
  if (!S.ftext.trim()) return null;
  const W = G.TEXT_AREA.w * 10, H = G.TEXT_AREA.h * 10, c = mk('canvas', { width: W, height: H }), g = c.getContext('2d'), px = frameFontPx(10, g);
  g.font = `${px}px "${S.ffont}"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.ftext, W / 2, H / 2);
  const d = g.getImageData(0, 0, W, H).data, f = new Uint8Array(W * H); for (let i = 0; i < f.length; i++) f[i] = d[4 * i + 3];
  return { f, W, H, smooth: true };
}
function save(data, name, type = 'application/octet-stream') { const a = mk('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
const guard = (fn) => async () => { try { render(); await fn(); } catch (e) { console.error(e); toast('Il calcolo del modello non è riuscito. Riprova o semplifica il disegno.'); } };
const SET = { layer_height: '0.2', wall_loops: '2', sparse_infill_density: '100%', enable_support: '0' };
const empty = () => { if (mask.f.some((v) => v >= 128)) return false; toast('Lo schermo è vuoto: aggiungi un disegno o una scritta.'); return true; };
const parts = async () => {
  if (S.kind === 'schermo') { const { white, black } = await plate(); return [['Bianco', white, 1], ['Nero', black, 2]]; }
  const r = await run('mask', mask, frameMask(), plateOpts()); return [['Cornice', r.body, 2], ['Schermo', r.white, 1], ['Disegno', r.black, 2], ['Scritta', r.text, 1]];
};
// unisce i pezzi dello stesso colore in un solo STL
function join(ms) {
  const V = [], T = []; let o = 0;
  for (const m of ms) { for (let i = 0; i < m.vertProperties.length; i += m.numProp) V.push(m.vertProperties[i], m.vertProperties[i + 1], m.vertProperties[i + 2]); for (const t of m.triVerts) T.push(t + o); o = V.length / 3; }
  return { vertProperties: V, triVerts: T, numProp: 3 };
}
$('dlPlate').onclick = guard(async () => {
  if (empty()) return;
  const full = S.kind === 'completa', name = full ? 'Mascherina' : 'Schermo';
  // completa: 7 layer pieni sotto bastano a rendere pieno lo schermo senza riempire tutta la cornice
  const settings = full ? { layer_height: '0.2', wall_loops: '2', bottom_shell_layers: '7', top_shell_layers: '5', enable_support: '0' } : SET;
  const p = (await parts()).filter((q) => q[1]).map(([name, mesh, extruder]) => ({ name, mesh, extruder }));
  save(to3MF([{ name, parts: p, settings }], { title: `${name} per lampada` }), `${name.toLowerCase()}.3mf`, 'model/3mf');
});
const stl = (e, n) => guard(async () => { if (!empty()) save(toSTL(join((await parts()).filter((q) => q[1] && q[2] === e).map((q) => q[1]))), `${S.kind === 'completa' ? 'mascherina' : 'schermo'}-${n}.stl`); });
$('stlW').onclick = stl(1, 'bianco'); $('stlB').onclick = stl(2, 'nero');
$('dlFrame').onclick = guard(async () => {
  const { body, text } = await run('frame', null, frameMask()), p = [{ name: 'Cornice', mesh: body, extruder: 2 }]; if (text) p.push({ name: 'Scritta', mesh: text, extruder: 1 });
  save(to3MF([{ name: 'Cornice', parts: p, settings: { layer_height: '0.2', enable_support: '0' } }], { title: 'Cornice per lampada' }), 'cornice.3mf', 'model/3mf');
});

let T3 = null, seq = 0;
async function init3d() {
  const THREE = await import('three'), { OrbitControls } = await import('./lib/OrbitControls.js');
  const buf = await (await fetch('lampada.bin?v=3')).arrayBuffer();
  const el = $('three'), r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.domElement.style.cssText = 'width:100%;height:100%;display:block'; el.append(r.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 10, 4000);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 2.2), sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-80, 120, 200); scene.add(hemi, sun);
  const mesh = (m, color, glow) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.vertProperties, m.numProp)); g.setIndex(new THREE.BufferAttribute(m.triVerts, 1));
    const q = g.toNonIndexed(); q.computeVertexNormals(); g.dispose();
    const o = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ color, roughness: .6, emissive: glow ? 0xffca66 : 0, emissiveIntensity: 0 }));
    o.material.name = glow ? 'luce' : ''; return o;
  };
  // lampada.bin: numero di pezzi, poi vertici e triangoli di ognuno (scocca, retro, tasti)
  const n = new Uint32Array(buf, 0, 1)[0], cnt = new Uint32Array(buf, 4, 2 * n), lamp = []; let at = 4 + 8 * n;
  // la mascherina ha l'origine al centro del suo appoggio: la lampada si sposta di conseguenza
  for (let i = 0; i < n; i++) {
    const v = new Float32Array(buf, at, cnt[2 * i] * 3); at += v.byteLength; const t = new Uint32Array(buf, at, cnt[2 * i + 1] * 3); at += t.byteLength;
    const o = mesh({ vertProperties: v, triVerts: t, numProp: 3 }, i === 2 ? 0x77787e : 0xffffff); o.position.set(-G.SEAT.x, -G.SEAT.y, -G.SEAT.z); lamp.push(o); scene.add(o);
  }
  const magnets = new THREE.Group(), cyl = new THREE.CylinderGeometry(4, 4, 2, 40).rotateX(Math.PI / 2), steel = new THREE.MeshStandardMaterial({ color: 0xd5d8de, roughness: .35, emissive: 0x777a80, emissiveIntensity: .5 });
  for (const [x, y] of G.FRAME.magnets) { const o = new THREE.Mesh(cyl, steel); o.position.set(x, y, 0); magnets.add(o); }
  const group = new THREE.Group(); scene.add(group, magnets);
  const ctl = new OrbitControls(cam, r.domElement);
  const paint = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); r.render(scene, cam); };
  let done = false;
  const fit = () => { // inquadra tutta la lampada solo la prima volta, poi comanda l'utente
    if (done) return; const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; done = true;
    const d = Math.max(290, 215 * h / w) / 2 / Math.tan(15 * Math.PI / 180);
    ctl.target.set(0, -G.SEAT.y, 0); cam.position.set(.38, -.42, .82).normalize().multiplyScalar(d).add(ctl.target); ctl.update(); paint();
  };
  ctl.addEventListener('change', paint);
  return { THREE, group, magnets, lamp, hemi, sun, mesh, paint, fit };
}
async function show3d() {
  const n = ++seq;
  try {
    T3 ||= await init3d();
    const full = S.kind === 'completa';
    let r;
    if (full) r = await run('mask', mask, frameMask(), plateOpts());
    else { const [p, f] = await Promise.all([plate({ faceDown: false }), run('frame', null, frameMask())]); r = { ...p, ...f }; }
    if (n !== seq) return;
    const { group, mesh } = T3; for (const c of [...group.children]) { c.geometry.dispose(); c.material.dispose(); group.remove(c); }
    const py = full ? 0 : G.WIN.cy, fz = full ? 0 : S.T;
    const add = (m, color, y, z, layer, glow) => { if (m) { const o = mesh(m, color, glow); if (m === r.body) o.material.name = 'cornice'; o.position.set(0, y, z); o.userData = { z, layer }; group.add(o); } };
    add(r.white, 0xf4f2ea, py, 0, 1, true); add(r.black, 0x141418, py, 0, 1);
    add(r.body, 0x24252b, 0, fz, 2); add(r.text, 0xeeeeea, 0, fz, 2);
    pose(); T3.fit();
  } catch (e) { console.error(e); if (n === seq) toast("L'anteprima 3D non è disponibile su questo dispositivo. Il download funziona lo stesso."); }
}
// montata o smontata, accesa o spenta: solo spostamenti e materiali, niente ricalcolo
function pose() {
  if (!T3) return;
  const { group, magnets, lamp, hemi, sun } = T3, full = S.kind === 'completa';
  for (const o of group.children) { o.position.z = o.userData.z + (exploded ? (full || o.userData.layer === 1 ? 32 : 58) : 0); if (o.material.name === 'luce') o.material.emissiveIntensity = light ? .75 : 0; }
  // smontata: cornice traslucida, coi magneti visibili dentro le loro sedi
  for (const o of group.children) if (o.material.name === 'cornice') { o.material.transparent = exploded; o.material.opacity = exploded ? .5 : 1; o.material.depthWrite = !exploded; o.material.needsUpdate = true; }
  magnets.visible = exploded; magnets.position.z = G.FRAME.magnetZ + 1.05 + (full ? 32 : 58 + S.T);
  lamp[0].material.color.set(SHELLS[shell]); lamp[1].material.color.set(SHELLS[shell]);
  for (const o of lamp.slice(0, 2)) { o.material.emissive.set(SHELLS[shell]); o.material.emissiveIntensity = light ? .28 : 0; }
  hemi.intensity = light ? .7 : 2.2; sun.intensity = light ? .8 : 2.2;
  $('three').classList.toggle('night', light);
  T3.paint();
}

// ---------- comandi
function setTool(t) { tool = t; document.querySelector(`input[name=tool][value=${t}]`).checked = true; $('brushBox').hidden = t === 'move' || t === 'fill'; cv.style.cursor = t === 'move' ? 'move' : 'crosshair'; if (mask && view === '2d') draw(); }
function printForm() {
  const solo = S.kind === 'schermo';
  $('kindHint').textContent = solo ? 'Per la cornice che hai già: lo schermo va tra la cornice e la lampada. Il bordo sul retro entra nella finestra e lo tiene centrato; si stampa col davanti sul piatto.' : 'Un pezzo unico: cornice, 4 sedi per i magneti e schermo già centrato. Per cambiare grafica stacchi tutta la mascherina.';
  $('rimBox').hidden = $('pwBox').hidden = $('phBox').hidden = !solo; $('magHint').hidden = solo;
  $('modeBox').hidden = solo && S.rim; $('downBox').hidden = !solo || S.rim || S.mode !== 'filo';
}
function syncForm() {
  for (const id of ['grid', 'T', 'depth', 'pw', 'ph', 'ftext', 'ffont', 'fsize']) $(id).value = S[id];
  $('neg').checked = S.neg; $('down').checked = S.down; $('rim').checked = S.rim; document.querySelector(`input[name=mode][value=${S.mode}]`).checked = true; document.querySelector(`input[name=kind][value=${S.kind}]`).checked = true; printForm();
  lists();
}
document.querySelectorAll('input[name=tool]').forEach((r) => { r.onchange = () => setTool(r.value); });
document.querySelectorAll('input[name=view]').forEach((r) => { r.onchange = () => { view = r.value; cv.hidden = view === '3d'; $('three').hidden = view !== '3d'; $('tools').hidden = $('zoom').hidden = view === '3d'; $('open3d').hidden = view !== '3d'; if (view === '3d') show3d(); else draw(); }; });
document.querySelectorAll('input[name=mode]').forEach((r) => { r.onchange = () => { S.mode = r.value; printForm(); update(); commit(); }; });
document.querySelectorAll('input[name=kind]').forEach((r) => { r.onchange = () => { S.kind = r.value; printForm(); update(); commit(); }; });
$('rim').onchange = () => { S.rim = $('rim').checked; printForm(); update(); commit(); };
$('open3d').onclick = () => { exploded = !exploded; $('open3d').setAttribute('aria-pressed', exploded); pose(); };
for (const id of ['T', 'depth', 'pw', 'ph', 'fsize']) $(id).onchange = () => { const e = $(id), v = parseFloat(e.value); S[id] = Number.isFinite(v) ? Math.min(+e.max, Math.max(+e.min, v)) : fresh()[id]; e.value = S[id]; update(); commit(); };
$('ftext').oninput = () => { S.ftext = $('ftext').value; update(); }; $('ftext').onchange = commit;
$('ffont').onchange = () => { S.ffont = $('ffont').value; update(); commit(); };
$('grid').onchange = () => { S.grid = $('grid').value; lists(); update(); commit(); };
$('neg').onchange = () => { S.neg = $('neg').checked; update(); commit(); };
$('down').onchange = () => { S.down = $('down').checked; commit(); };
$('brush').oninput = () => { brush = +$('brush').value; $('brushOut').value = brush; };
$('light').onclick = () => { light = !light; $('light').setAttribute('aria-pressed', light); view === '3d' ? pose() : draw(); };
$('zoom').onclick = () => { zoom = !zoom; $('zoom').setAttribute('aria-pressed', zoom); draw(); };
$('snap').onclick = () => { snapOn = !snapOn; $('snap').setAttribute('aria-pressed', snapOn); };
$('undo').onclick = () => travel(hist, future); $('redo').onclick = () => travel(future, hist);
$('addImg').onclick = () => $('file').click();
$('file').onchange = () => { const f = $('file').files[0]; if (f) addImage(f, f.name); $('file').value = ''; };
$('addTxt').onclick = () => { S.layers.push({ ...txt('CIAO', .5, 16 / 144, smooth() ? 'Bebas' : 'Press Start'), halo: 3 }); sel = S.layers.length - 1; setTool('move'); lists(); update(); commit(); const t = $('props').querySelector('textarea'); t.focus(); t.select(); };
$('clear').onclick = () => { S.layers = []; S.paint = null; S.neg = false; sel = -1; syncForm(); update(); commit(); toast('Svuotato. Con Annulla torna tutto.'); };
document.querySelectorAll('[data-ex]').forEach((b) => { b.onclick = () => example(b.dataset.ex); });
$('save').onclick = () => save(toJSON(), 'mascherina.json', 'application/json');
$('open').onclick = () => $('pfile').click();
$('pfile').onchange = async () => { const f = $('pfile').files[0]; $('pfile').value = ''; if (!f) return; try { S = await fromJSON(await f.text()); sel = -1; syncForm(); update(); commit(); } catch { toast('Questo file non è un progetto salvato da qui.'); } };
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) addImage(f, f.name); });
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((q) => /^image\//.test(q.type)); if (f) { e.preventDefault(); addImage(f, 'Incollata'); } });
let keyT;
addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !['radio', 'checkbox'].includes(e.target.type), k = e.key.toLowerCase();
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); (k === 'y' || e.shiftKey ? $('redo') : $('undo')).click(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = { v: 'move', b: 'pen', e: 'erase', l: 'line', g: 'fill' }[k]; if (t) { setTool(t); return; }
  const l = S.layers[sel]; if (!l || e.target.type === 'radio') return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); removeLayer(sel); return; }
  const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (d) { e.preventDefault(); const [W, H] = dims(); l.x += d[0] / W; l.y += d[1] / H; clampLayer(l); update(); clearTimeout(keyT); keyT = setTimeout(commit, 400); }
});
let toastT; function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, 5000); }

function setShell(n) {
  shell = SHELLS[n] ? n : 'Giallo'; const st = document.documentElement.style; st.setProperty('--shell', SHELLS[shell]); st.setProperty('--on-shell', shell === 'Blu' ? '#ffffff' : DARK_TEXT);
  document.querySelectorAll('.shells button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.n === shell));
  if (view === '3d') pose();
  try { localStorage.setItem('mascherine-lampada', shell); } catch { /* storage bloccato */ }
}
for (const n in SHELLS) { const b = mk('button', { type: 'button', title: n, onclick: () => setShell(n) }); b.dataset.n = n; b.style.background = SHELLS[n]; b.setAttribute('aria-label', `Lampada: ${n.toLowerCase()}`); document.querySelector('.shells').append(b); }
for (const [k, v] of Object.entries(FONTS)) $('ffont').append(new Option(v, k));

let old = null, sh = null; try { old = localStorage.getItem('mascherine'); sh = localStorage.getItem('mascherine-lampada'); } catch { /* storage bloccato */ }
setShell(sh); setTool('move');
await Promise.all(Object.keys(FONTS).map((f) => document.fonts.load(`16px "${f}"`).catch(() => {})));
if (old) try { S = await fromJSON(old); } catch { old = null; }
if (!old) { await example('gatto'); hist = []; }
last = snap(); syncForm(); histButtons(); render(); draw(); warnings();
new ResizeObserver(() => { if (view === '3d') T3?.paint(); else draw(); }).observe($('view'));
