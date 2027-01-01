// Riconosce il contorno di un vaso in una foto o in uno schizzo su carta. Funzioni pure (ImageData o simile).

function grayOf({ data, width: w, height: h }) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = .299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2];
  return g;
}

function boxMean(g, w, h, r) {
  const s = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, a = 0; x < w; x++) { a += g[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + a; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    out[y * w + x] = (s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}

// Il foglio, quando attorno si vede il tavolo scuro: 1 dentro il foglio. null se la foto è tutta carta.
function paperMask(g, w, h) {
  const b = boxMean(g, w, h, 4), t = otsu(b), m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = b[i] > t ? 1 : 0;
  const { lab, list } = components(m, w, h);
  if (!list.length) return null;
  const c = list.reduce((a, q) => q.n > a.n ? q : a);
  if (c.n < w * h * .2) return null;
  // riempie i buchi lasciati dal disegno: dentro se sta fra i bordi sia in orizzontale sia in verticale
  const x0 = new Int32Array(h).fill(w), x1 = new Int32Array(h).fill(-1), y0 = new Int32Array(w).fill(h), y1 = new Int32Array(w).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lab[y * w + x] === c.id) { if (x < x0[y]) x0[y] = x; x1[y] = x; if (y < y0[x]) y0[x] = y; y1[x] = y; }
  const out = new Uint8Array(w * h);
  let n = 0, si = 0, so = 0, outside = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x >= x0[y] && x <= x1[y] && y >= y0[x] && y <= y1[x]) { out[i] = 1; n++; si += b[i]; } else { outside++; so += b[i]; }
  }
  // un'ombra sul foglio non è il tavolo: fuori deve essere molto più scuro
  if (outside < w * h * .04 || so / outside > si / n * .62 || n < (c.x1 - c.x0) * (c.y1 - c.y0) * .75) return null;
  const e = boxMean(out, w, h, Math.max(4, Math.round(Math.max(w, h) * .012)));
  for (let i = 0; i < out.length; i++) out[i] = e[i] > .999 ? 1 : 0;
  return out;
}

// tratto scuro rispetto alla carta attorno: regge ombre, luce non uniforme e quadretti
function inkMask(img, sens, paper) {
  const { width: w, height: h } = img, n = w * h, g0 = grayOf(img), g = boxMean(g0, w, h, 1), r = Math.round(Math.max(w, h) / 24);
  let m;
  if (paper) {
    const a = boxMean(g.map((v, i) => paper[i] ? v : 0), w, h, r), k = boxMean(paper, w, h, r);
    m = a.map((v, i) => k[i] > 1e-6 ? v / k[i] : 0);
  } else m = boxMean(g, w, h, r);
  const c = new Float32Array(n), hist = new Float64Array(256);
  let tot = 0;
  for (let i = 0; i < n; i++) if (!paper || paper[i]) { c[i] = Math.max(0, m[i] - g[i]); hist[Math.min(255, c[i] | 0)]++; tot++; }
  let peak = 255, acc = 0; while (peak > 0 && (acc += hist[peak]) < tot * .004) peak--;
  // soglia legata al tratto più scuro: i quadretti stampati restano sotto
  const k = Math.max(34 - sens * .28, peak * (.58 - sens * .005)), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = c[i] > k ? 1 : 0;
  // toglie le righe sottili (quadretti), ma solo se il disegno è fatto con un tratto più spesso
  const er = boxMean(out, w, h, 1), core = new Uint8Array(n);
  let a0 = 0, a1 = 0;
  for (let i = 0; i < n; i++) core[i] = er[i] > .999 ? 1 : 0;
  const open = dilate(core, w, h, 1);
  for (let i = 0; i < n; i++) { a0 += out[i]; open[i] &= out[i]; a1 += open[i]; }
  return a1 > a0 * .55 ? open : out;
}

// pixel diversi dallo sfondo, stimato dal bordo della foto con una sfumatura lineare
function objectMask(img, sens) {
  const { data, width: w, height: h } = img, n = w * h, d = new Float32Array(n), e = Math.max(2, Math.round(Math.min(w, h) * .025));
  const border = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (x < e || x >= w - e || y < e || y >= h - e) border.push([x / w - .5, y / h - .5, (y * w + x) * 4]);
  for (let c = 0; c < 3; c++) {
    let keep = border, f = [0, 0, 0];
    for (let pass = 0; pass < 3; pass++) {
      f = fitPlane(keep.map(b => [b[0], b[1], data[b[2] + c]]));
      const err = border.map(b => Math.abs(f[0] + f[1] * b[0] + f[2] * b[1] - data[b[2] + c]));
      const lim = Math.max(6, [...err].sort((a, b) => a - b)[err.length >> 1] * 2.5);
      keep = border.filter((_, i) => err[i] <= lim);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] += (data[(y * w + x) * 4 + c] - f[0] - f[1] * (x / w - .5) - f[2] * (y / h - .5)) ** 2;
  }
  for (let i = 0; i < n; i++) d[i] = Math.sqrt(d[i]);
  const b = boxMean(d, w, h, 1), t = Math.max(10, otsu(b) * (1.55 - sens * .011)), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = b[i] > t ? 1 : 0;
  return out;
}

function fitPlane(p) { // z = a + b x + c y, minimi quadrati
  const S = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  for (const [x, y, z] of p) { const v = [1, x, y, z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) S[i][j] += v[i] * v[j]; }
  for (let i = 0; i < 3; i++) {
    const q = S[i][i] || 1e-9;
    for (let j = i; j < 4; j++) S[i][j] /= q;
    for (let k = 0; k < 3; k++) if (k !== i) { const f = S[k][i]; for (let j = i; j < 4; j++) S[k][j] -= f * S[i][j]; }
  }
  return S.map(r => r[3]);
}

function otsu(v) {
  const H = new Float64Array(256); for (const x of v) H[Math.min(255, x | 0)]++;
  let sum = 0; H.forEach((c, i) => sum += c * i);
  let wb = 0, sb = 0, best = 0, t = 20;
  for (let i = 0; i < 256; i++) {
    wb += H[i]; if (!wb) continue; const wf = v.length - wb; if (!wf) break;
    sb += i * H[i]; const k = wb * wf * (sb / wb - (sum - sb) / wf) ** 2; if (k > best) { best = k; t = i; }
  }
  return t;
}

function dilate(m, w, h, r) {
  const a = boxMean(m, w, h, r), out = new Uint8Array(m.length);
  for (let i = 0; i < out.length; i++) out[i] = a[i] > 1e-6 ? 1 : 0;
  return out;
}

function components(m, w, h) {
  const lab = new Int32Array(w * h), list = [], st = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || lab[i]) continue;
    const c = { id: list.length + 1, n: 0, x0: w, x1: 0, y0: h, y1: 0 }; list.push(c); lab[i] = c.id; st.push(i);
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p / w) | 0;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, y > 0], [p + w, y < h - 1]]) if (ok && m[q] && !lab[q]) { lab[q] = c.id; st.push(q); }
    }
  }
  return { lab, list };
}

const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

function extents(mask, w, h, ink) {
  const { lab, list } = components(ink ? dilate(mask, w, h, 2) : mask, w, h);
  const edge = c => (c.x0 <= 2) + (c.x1 >= w - 3) + (c.y0 <= 2) + (c.y1 >= h - 3);
  let cand = list.filter(c => c.n > w * h * .0008 && c.y1 - c.y0 > h * .08 && (ink ? edge(c) === 0 : edge(c) < 3));
  if (!cand.length) cand = list.filter(c => c.n > w * h * .0008 && c.y1 - c.y0 > h * .08);
  if (!cand.length) return null;
  const size = c => ink ? Math.hypot(c.y1 - c.y0, c.x1 - c.x0) : c.n;
  const main = cand.reduce((a, b) => size(b) > size(a) ? b : a);
  const tall = main.y1 - main.y0;
  const ok = new Set(ink ? cand.filter(c => c.y1 - c.y0 > tall * .35 && c.y0 < main.y1 && c.y1 > main.y0).map(c => c.id) : [main.id]);
  const left = new Float32Array(h).fill(NaN), right = new Float32Array(h).fill(NaN);
  let y0 = h, y1 = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i] || !ok.has(lab[i])) continue;
    n++; if (isNaN(left[y])) left[y] = x; right[y] = x + 1; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (y1 - y0 < 20) return null;
  for (let y = y0 + 1; y <= y1; y++) if (isNaN(left[y])) { // righe vuote: si unisce in linea retta
    let b = y; while (isNaN(left[b])) b++;
    for (let k = y; k < b; k++) { const f = (k - y + 1) / (b - y + 1); left[k] = left[y - 1] + (left[b] - left[y - 1]) * f; right[k] = right[y - 1] + (right[b] - right[y - 1]) * f; }
    y = b;
  }
  let area = 0; for (let y = y0; y <= y1; y++) area += right[y] - left[y];
  return { left, right, y0, y1, fill: n / area, area };
}

// retta x = a + b·y che segue un lato, senza farsi portare via dagli estremi; err = scarto tipico
function fitSide(v, y0, y1) {
  const H = y1 - y0, pts = [];
  for (let y = Math.round(y0 + H * .08); y <= y1 - H * .08; y++) pts.push([y, v[y]]);
  let keep = pts, a = 0, b = 0;
  for (let pass = 0; pass < 4; pass++) {
    const n = keep.length, my = keep.reduce((s, p) => s + p[0], 0) / n, mx = keep.reduce((s, p) => s + p[1], 0) / n;
    b = keep.reduce((s, p) => s + (p[0] - my) * (p[1] - mx), 0) / (keep.reduce((s, p) => s + (p[0] - my) ** 2, 0) || 1); a = mx - b * my;
    const e = pts.map(p => Math.abs(p[1] - a - b * p[0])), lim = Math.max(2, median(e) * 3);
    keep = pts.filter((_, i) => e[i] <= lim);
  }
  return { a, b, err: Math.sqrt(pts.reduce((s, p) => s + (p[1] - a - b * p[0]) ** 2, 0) / pts.length) };
}

// kind: 'auto' | 'carta' | 'oggetto'; sens 0-100
export function detect(img, { kind = 'auto', sens = 50 } = {}) {
  const { width: w, height: h } = img;
  let e = null, k = kind, mask = null;
  const paper = kind === 'oggetto' ? null : paperMask(grayOf(img), w, h);
  const ink = () => extents(mask = inkMask(img, sens, paper), w, h, true);
  if (paper) { // foglio sul tavolo: se sopra c'è un disegno, è quello
    const s = ink();
    if (s && s.y1 - s.y0 > h * .12 && s.fill < .5) { e = s; k = 'carta'; }
  }
  if (!e && kind !== 'carta') {
    e = extents(objectMask(img, sens), w, h, false);
    if (kind === 'auto') k = e && e.fill > .5 && e.area > w * h * .02 ? 'oggetto' : 'carta';
  }
  if (k === 'carta' && !mask) { const s = ink(); if (s || kind === 'carta') e = s; else if (e) k = 'oggetto'; }
  else if (k === 'carta' && !e) e = ink();
  if (!e) return null;
  const H = e.y1 - e.y0, width = y => e.right[y] - e.left[y], ws = [];
  for (let y = e.y0; y <= e.y1; y++) ws.push(width(y));
  // disegnata solo metà: il contorno è una linea sola
  const half = k === 'carta' && median(ws) < H * .05;
  let axis, only = null, tilt = 0;
  // mezzo profilo chiuso da una riga dritta: quella riga è l'asse
  if (k === 'carta' && !half) {
    const L = fitSide(e.left, e.y0, e.y1), R = fitSide(e.right, e.y0, e.y1);
    const s = R.err < H * .014 && L.err > Math.max(H * .02, R.err * 3) ? 1 : L.err < H * .014 && R.err > Math.max(H * .02, L.err * 3) ? -1 : 0;
    const f = s > 0 ? R : L;
    if (s && Math.abs(f.b) < .3) {
      const pen = []; // spessore del tratto: l'asse passa in mezzo
      for (let y = Math.round(e.y0 + H * .2); y < e.y1 - H * .2; y++) {
        let x = s > 0 ? e.right[y] - 1 : e.left[y], n = 0;
        while (n < 40 && mask[y * w + x]) { n++; x -= s; }
        pen.push(n);
      }
      only = s > 0 ? 'sinistra' : 'destra'; tilt = Math.atan(f.b) * 180 / Math.PI;
      axis = f.a + f.b * (e.y0 + e.y1) / 2 - s * median(pen) / 2;
    }
  }
  if (half) {
    let m = Infinity; for (let y = e.y0; y <= e.y1; y++) m = Math.min(m, e.left[y]);
    axis = Math.max(2, m - (ws[ws.length - 1] > H * .08 ? 0 : H * .12));
  } else if (!only) {
    const mid = []; for (let y = e.y0; y <= e.y1; y++) mid.push((e.left[y] + e.right[y]) / 2);
    axis = median(mid);
  }
  let top = e.y0, bottom = e.y1;
  if (only) { // bocca e base tirate a mano un po' storte: si parte da dove la riga è completa
    const d = Math.max(4, Math.round(H * .03)), r = y => only === 'sinistra' ? axis - e.left[y] : e.right[y] - axis;
    while (top - e.y0 < d && r(top) < r(e.y0 + d) * .9) top++;
    while (e.y1 - bottom < d && r(bottom) < r(e.y1 - d) * .9) bottom--;
  } else if (!half) { // visti in foto, bocca e base sono ellissi: si parte da dove il fianco comincia davvero
    const d = Math.max(2, Math.round(H * .012)), lim = H * .12;
    while (bottom - e.y0 > d && e.y1 - bottom < lim && width(bottom - d) - width(bottom) > d * 2.4) bottom--;
    while (e.y1 - top > d && top - e.y0 < lim && width(top + d) - width(top) > d * 2.4) top++;
  }
  return { ...e, kind: k, half, only, tilt, axis, top, bottom };
}

// profilo [r, z] in pixel, dalla base alla bocca. side: 'media' | 'sinistra' | 'destra'
export function profile(d, { axis = d.axis, top = d.top, bottom = d.bottom, side = 'media' } = {}) {
  const r = [], a = Math.max(d.y0, Math.round(top)), b = Math.min(d.y1, Math.round(bottom));
  for (let y = b; y >= a; y--) {
    const L = axis - d.left[y], R = d.right[y] - axis;
    r.push(Math.max(0, d.half ? Math.abs((d.left[y] + d.right[y]) / 2 - axis) : side === 'sinistra' ? L : side === 'destra' ? R : (L + R) / 2));
  }
  // toglie solo i gradini dei pixel
  const k = [1, .8, .41, .135], n = r.length;
  return r.map((_, i) => {
    let s = 0, t = 0;
    const m = Math.min(3, i, n - 1 - i);
    for (let j = -m; j <= m; j++) { s += r[i + j] * k[Math.abs(j)]; t += k[Math.abs(j)]; }
    return [s / t, i];
  });
}
