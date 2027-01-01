// Geometria del vaso: funzioni pure, usate dalla pagina e dai test in node.
// Un profilo è un elenco di punti [r, z] in mm, dalla base alla bocca; r = distanza dall'asse.

export const N = 400; // punti di un profilo

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function resample(pts, n = N) {
  const p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 1e-9);
  if (p.length < 2) return [];
  const len = [0];
  for (let i = 1; i < p.length; i++) len.push(len[i - 1] + dist(p[i], p[i - 1]));
  const tot = len[len.length - 1], out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const d = tot * k / (n - 1);
    while (i < p.length - 1 && len[i] < d) i++;
    const f = Math.min(1, Math.max(0, (d - len[i - 1]) / (len[i] - len[i - 1])));
    out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]);
  }
  return out;
}

// spigoli voluti: dove la linea gira di colpo, non in una curva
const SHARP = .7;
export function corners(pts) {
  const n = pts.length, w = Math.round(n * .03), turn = new Float64Array(n), out = [];
  const angle = (i, w) => {
    const a = [pts[i][0] - pts[i - w][0], pts[i][1] - pts[i - w][1]], b = [pts[i + w][0] - pts[i][0], pts[i + w][1] - pts[i][1]];
    return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  };
  for (let i = w; i < n - w; i++) turn[i] = angle(i, w);
  for (let i = w; i < n - w; i++) {
    if (turn[i] < .9) continue;
    let top = true; for (let k = i - w; k <= i + w; k++) if (turn[k] > turn[i] || (turn[k] === turn[i] && k < i)) top = false;
    // in una curva, guardando più da vicino, l'angolo si dimezza; in uno spigolo resta
    if (top && angle(i, w >> 1) > turn[i] * SHARP) out.push(i);
  }
  return out;
}

// toglie il tremolio; 0 = linea identica. Con keep gli spigoli restano fermi e si leviga solo fra l'uno e l'altro
export function smooth(pts, amount, keep = false) {
  const cut = amount > 0 && keep ? [0, ...corners(pts), pts.length - 1] : [0, pts.length - 1], out = [];
  for (let k = 1; k < cut.length; k++) out.push(...gauss(pts.slice(cut[k - 1], cut[k] + 1), amount, pts.length).slice(k > 1 ? 1 : 0));
  return out;
}

// due passate: la seconda restituisce l'ampiezza che la prima toglie a pance e strozzature
function gauss(pts, amount, total) {
  const a = blur(pts, amount, total);
  if (amount <= 0) return a;
  const d = blur(pts.map((p, i) => [p[0] - a[i][0], p[1] - a[i][1]]), amount, total);
  return a.map((p, i) => [p[0] + d[i][0], p[1] + d[i][1]]);
}

function blur(pts, amount, total) {
  if (amount <= 0) return pts.map(p => [...p]);
  const n = pts.length, s = (amount / 100) ** 1.5 * total / 8, w = Math.min(n - 1, Math.ceil(s * 3));
  const ker = Array.from({ length: w + 1 }, (_, i) => Math.exp(-i * i / (2 * s * s)));
  const sum = ker.reduce((a, b) => a + b) * 2 - 1;
  const at = (i, c) => i < 0 ? 2 * pts[0][c] - pts[-i][c] : i >= n ? 2 * pts[n - 1][c] - pts[2 * (n - 1) - i][c] : pts[i][c];
  return pts.map((_, i) => [0, 1].map(c => {
    let v = ker[0] * at(i, c);
    for (let k = 1; k <= w; k++) v += ker[k] * (at(i - k, c) + at(i + k, c));
    return v / sum;
  }));
}

export const curveOf = s => smooth(s.base, s.smooth, s.corners).map((p, i) => [Math.max(0, p[0] + s.off[i][0]), p[1] + s.off[i][1]]);

// i punti più importanti della linea (Visvalingam), da usare come maniglie
export function handles(pts, n) {
  const idx = pts.map((_, i) => i);
  const area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  while (idx.length > n) {
    let best = 1, min = Infinity;
    for (let k = 1; k < idx.length - 1; k++) {
      const a = area(pts[idx[k - 1]], pts[idx[k]], pts[idx[k + 1]]);
      if (a < min) { min = a; best = k; }
    }
    idx.splice(best, 1);
  }
  // nei tratti lunghi senza punti ne aggiungo uno, se no le zone dritte non si possono toccare
  for (let k = 1; k < idx.length; k++) {
    if (idx[k] - idx[k - 1] > pts.length / 3) idx.splice(k, 0, (idx[k] + idx[k - 1]) >> 1);
  }
  // due maniglie quasi sovrapposte non servono
  return idx.filter((v, k) => !k || k === idx.length - 1 || (v - idx[k - 1] > 6 && idx[idx.length - 1] - v > 6));
}

// unisce le maniglie k e j: il tratto fra le due sparisce e resta un punto solo, dove sta j
export function merge(pts, idx, k, j) {
  const [lo, hi] = k < j ? [k, j] : [j, k], a = idx[lo], b = idx[hi], at = pts[idx[j]];
  const line = [...pts.slice(0, a), at, ...pts.slice(b + 1)], out = resample(line);
  if (out.length < 2) return null;
  // ritrova le altre maniglie sulla linea nuova, alla stessa distanza percorsa
  const len = [0]; for (let i = 1; i < line.length; i++) len.push(len[i - 1] + dist(line[i], line[i - 1]));
  const tot = len[len.length - 1], where = [...idx.slice(0, lo), a, ...idx.slice(hi + 1).map(i => i - (b - a))];
  return { pts: out, idx: [...new Set(where.map(i => Math.round(len[i] / tot * (out.length - 1))))] };
}

// sposta la maniglia k: si muove solo il tratto fra le maniglie vicine
export function drag(off, idx, k, dr, dz) {
  const c = idx[k], a = k ? idx[k - 1] : c, b = k < idx.length - 1 ? idx[k + 1] : c;
  return off.map((p, i) => {
    if (i < a || i > b) return p;
    const f = i === c ? 0 : i < c ? (c - i) / (c - a) : (i - c) / (b - c);
    const w = (1 + Math.cos(Math.PI * f)) / 2;
    return [p[0] + dr * w, p[1] + dz * w];
  });
}

const nearest = (pts, q) => pts.reduce((b, p, i) => { const d = dist(p, q); return d < b.d ? { i, d } : b; }, { i: 0, d: Infinity });

// sostituisce (o allunga) un tratto della linea con quello ridisegnato; null se non tocca la linea
export function redraw(pts, stroke, tol) {
  if (stroke.length < 2) return null;
  let s = stroke, a = nearest(pts, s[0]), b = nearest(pts, s[s.length - 1]);
  if (a.d > tol && b.d > tol) return null;
  const end = pts.length - 1, slack = pts.length * .12;
  if (a.d <= tol && b.d <= tol) {
    if (a.i > b.i) { s = [...s].reverse(); [a, b] = [b, a]; }
    return resample([...pts.slice(0, a.i), ...s, ...pts.slice(b.i + 1)]);
  }
  if (a.d > tol) { s = [...s].reverse(); [a, b] = [b, a]; } // ora s parte dalla linea e finisce fuori
  const last = s[s.length - 1], toTop = a.i >= end - slack ? true : a.i <= slack ? false : last[1] > pts[a.i][1];
  return toTop ? resample([...pts.slice(0, a.i), ...s]) : resample([...[...s].reverse(), ...pts.slice(a.i + 1)]);
}

// dal tratto disegnato (x con segno, z) a mezzo profilo dal basso verso l'alto
export function halfOf(stroke) {
  const runs = [];
  for (const p of stroke) {
    const side = p[0] < 0 ? -1 : 1, r = runs[runs.length - 1];
    if (r && r.side === side) r.pts.push([Math.abs(p[0]), p[1]]);
    else runs.push({ side, pts: [[Math.abs(p[0]), p[1]]] });
  }
  const tall = r => Math.max(...r.pts.map(p => p[1])) - Math.min(...r.pts.map(p => p[1]));
  const best = runs.sort((a, b) => tall(b) - tall(a))[0]?.pts || [];
  if (best.length > 1 && best[0][1] > best[best.length - 1][1]) best.reverse();
  return best;
}

function cross(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + ry * t] : null;
}

function removeLoops(pts) {
  const p = [...pts];
  for (let i = 0; i < p.length - 3; i++) {
    for (let j = p.length - 2; j > i + 1; j--) {
      const x = cross(p[i], p[i + 1], p[j], p[j + 1]);
      if (x) { p.splice(i + 1, j - i, x); break; }
    }
  }
  return p;
}

const argBest = (p, sign) => p.reduce((b, q, i) => sign * q[1] > sign * p[b][1] ? i : b, 0);

// linea stampabile: senza incroci, appoggiata in piano, che finisce nel punto più alto e aperta in cima
export function clean(curve, minOpen) {
  const notes = [];
  let p = removeLoops(curve);
  const lo = argBest(p, -1), zmin = p[lo][1], height = p[argBest(p, 1)][1] - zmin;
  // base disegnata quasi in piano: diventa piana
  const eps = Math.max(.6, height * .015);
  let k = lo;
  while (k + 1 < p.length && p[k + 1][1] <= zmin + eps) k++;
  p = Math.abs(p[k][0] - p[lo][0]) > eps * 3 ? [[p[k][0], zmin], ...p.slice(k + 1)] : p.slice(lo);
  const before = p.length;
  let hi = argBest(p, 1);
  // coperchio disegnato fino all'asse: si toglie
  if (p[p.length - 1][0] < minOpen) {
    const top = p[hi][1];
    const first = p.findIndex(q => q[1] >= top - eps);
    if (p[first][0] >= minOpen && p[first][0] - p[hi][0] > eps * 3) hi = first;
  }
  p = p.slice(0, hi + 1);
  if (before - p.length > before * .03) notes.push('taglio');
  while (p.length > 2 && p[p.length - 1][0] < minOpen) {
    p.pop();
    p = p.slice(0, argBest(p, 1) + 1);
    if (!notes.includes('aperto')) notes.push('aperto');
  }
  return { pts: p.map(q => [q[0], q[1] - zmin]), notes, zmin };
}

export function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy;
    let max = tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const f = l2 ? Math.min(1, Math.max(0, ((pts[i][0] - A[0]) * dx + (pts[i][1] - A[1]) * dy) / l2)) : 0;
      const d = Math.hypot(pts[i][0] - A[0] - f * dx, pts[i][1] - A[1] - f * dy);
      if (d > max) { max = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Parete interna: a ogni quota il raggio più grande che resta a distanza t da tutta la linea esterna.
// Così lo spessore è perpendicolare alla parete e le curve strette non si incrociano mai.
function innerAt(dense, t) {
  return z => {
    let r = Infinity;
    for (const p of dense) {
      const d = p[1] - z;
      if (d < t && d > -t) { const v = p[0] - Math.sqrt(t * t - d * d); if (v < r) r = v; }
    }
    return r;
  };
}

// opzioni: wall, floor, hole (diametro), solid. Dà la sezione chiusa, in senso antiorario.
export function section(curve, o) {
  const t = o.wall, c = clean(curve, o.solid ? 1 : t + 2), notes = c.notes, pts = c.pts;
  if (pts.length < 3) return { error: 'La linea è troppo corta: disegna il fianco del vaso dalla base alla bocca.' };
  const end = pts[pts.length - 1], H = end[1];
  if (H < 5) return { error: 'La linea è quasi piatta: serve un fianco che sale.' };
  const outer = simplify(pts, .015), rmax = Math.max(...pts.map(p => p[0]));
  const res = { outer, notes, rmax, zmin: c.zmin, height: H };
  if (o.solid) {
    const poly = [...outer, [0, H]];
    if (poly[0][0] > .01) poly.unshift([0, 0]); else poly[0] = [0, 0];
    return { ...res, poly, inner: [], closed: false, top: H };
  }
  if (H <= o.floor + 2) return { error: 'Il fondo è più spesso del vaso: abbassa lo spessore del fondo.' };
  const dense = [];
  for (let i = 1; i < pts.length; i++) {
    const n = Math.max(1, Math.ceil(dist(pts[i], pts[i - 1]) / .15));
    for (let k = 0; k < n; k++) dense.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / n, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / n]);
  }
  dense.push(end);
  const ri = innerAt(dense, t);
  // il bordo si chiude perpendicolare alla linea
  let b = pts.length - 2;
  while (b > 0 && dist(pts[b], end) < Math.max(1, t)) b--;
  const L = dist(pts[b], end), nz = (end[0] - pts[b][0]) / L;
  let cut = H + nz * t * .999;
  if (cut <= o.floor + 1) cut = H;
  if (cut < H) {
    const q = [ri(cut), cut];
    for (let i = 0; i < pts.length - 2; i++) if (cross(pts[i], pts[i + 1], end, q)) { cut = H; break; }
  }
  const rows = Math.max(40, Math.ceil((cut - o.floor) / .1)), raw = [];
  let blocked = null;
  for (let k = 0; k <= rows; k++) {
    const z = cut + (o.floor - cut) * k / rows, r = ri(z);
    if (r < .5) { blocked = z; break; }
    raw.push([r, z]);
  }
  if (raw.length < 3) return { error: 'La parete riempie tutto il vaso: riduci lo spessore o allarga la linea.' };
  const inner = simplify(raw, .015), bottom = inner[inner.length - 1];
  if (blocked !== null && blocked > o.floor + .3) { notes.push('pieno'); res.fullBelow = bottom[1]; }
  const hole = (o.hole || 0) / 2;
  let closed = false;
  const poly = [...outer, ...inner];
  if (hole > 0) {
    if (hole < bottom[0] - .5 && hole < outer[0][0] - .5) closed = true; else notes.push('foro');
  }
  const x = closed ? hole : 0;
  if (poly[0][0] > x + .01) poly.unshift([x, 0]); else poly[0] = [x, 0];
  poly.push([x, bottom[1]]);
  return { ...res, poly, inner, closed, top: Math.max(H, cut) };
}

// Solido di rivoluzione chiuso. I triangoli sono in ordine di angolo.
export function revolve(poly, closed, segs = 180) {
  const pos = [], start = [], axis = poly.map(p => p[0] < 1e-6);
  poly.forEach((p, i) => {
    start.push(pos.length / 3);
    if (axis[i]) pos.push(0, 0, p[1]);
    else for (let j = 0; j < segs; j++) { const a = 2 * Math.PI * j / segs; pos.push(p[0] * Math.cos(a), p[0] * Math.sin(a), p[1]); }
  });
  const id = (i, j) => axis[i] ? start[i] : start[i] + j % segs, tri = [], n = poly.length;
  for (let j = 0; j < segs; j++) for (let i = 0; i < (closed ? n : n - 1); i++) {
    const k = (i + 1) % n, a = id(i, j), b = id(k, j), c = id(k, j + 1), d = id(i, j + 1);
    if (!axis[i]) tri.push(a, d, c);
    if (!axis[k]) tri.push(a, c, b);
  }
  return { pos: new Float32Array(pos), tri: new Uint32Array(tri) };
}

// volume (mm³) del solido che ha come sezione questo poligono: teorema di Pappo
export function volume(poly) {
  let v = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; v += (a[0] * b[1] - b[0] * a[1]) * (a[0] + b[0]); });
  return Math.abs(v) * Math.PI / 3;
}

// capienza fino all'orlo
export const capacity = inner => inner.length ? volume([[0, inner[inner.length - 1][1]], ...[...inner].reverse(), [0, inner[0][1]]]) : 0;

// Tratti che in stampa restano senza appoggio: pareti rivolte in basso oltre LIMIT gradi dalla verticale.
// where: 'dentro' (il soffitto della cavità: lì i supporti non si tolgono) o 'fuori'. z in mm dalla base.
export const LIMIT = 50;
export function supports(s, solid = false) {
  const zones = [];
  const walk = (line, sign, where) => {
    const len = line.reduce((t, p, i) => i ? t + dist(p, line[i - 1]) : 0, 0), n = Math.max(20, Math.ceil(len / .5)), p = resample(line, n + 1);
    const w = Math.max(1, Math.round(1.5 / (len / n)));
    let z = null;
    const close = () => { if (z && z.reach >= 1.5) zones.push(z); z = null; };
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - w)], b = p[Math.min(n, i + w)], dr = sign * (b[0] - a[0]);
      const ang = dr > 0 ? Math.atan2(dr, Math.max(0, b[1] - a[1])) * 180 / Math.PI : 0;
      if (ang <= LIMIT) { close(); continue; }
      z ??= { where, z0: p[i][1], z1: p[i][1], angle: 0, reach: 0, line: [] };
      if (z.line.length) z.reach += Math.max(0, sign * (p[i][0] - z.line[z.line.length - 1][0]));
      z.line.push(p[i]); z.z0 = Math.min(z.z0, p[i][1]); z.z1 = Math.max(z.z1, p[i][1]); z.angle = Math.max(z.angle, ang);
    }
    close();
  };
  walk(s.outer, 1, 'fuori');
  // nella modalità a spirale la parete interna segue quella esterna
  if (solid) walk(s.outer, -1, 'dentro'); else if (s.inner.length > 1) walk([...s.inner].reverse(), -1, 'dentro');
  return zones;
}

// Corregge i tratti troppo in piano: nessuna parete oltre ang gradi dalla verticale, dove la linea va già bene non cambia.
// mix: 0 stringe le pance, 100 allarga le strozzature. out: corregge anche le sporgenze esterne.
export function repair(curve, { ang = 45, mix = 50, out = false } = {}) {
  const c = clean(curve, 1), src = resample(c.pts, 800), H = src[src.length - 1][1], n = 600;
  const kIn = Math.tan(ang * Math.PI / 180), kOut = out ? kIn : Infinity, f = mix / 100;
  const r = [], moved = [];
  for (let i = 0; i <= n; i++) {
    const z = H * i / n;
    // la forma più larga e la più stretta che rispettano l'inclinazione: ogni media fra le due la rispetta
    let hi = -Infinity, lo = Infinity;
    for (const [q, y] of src) {
      const d = z - y, a = d > 0 ? kIn * d : d < 0 ? kOut * -d : 0, b = d > 0 ? kOut * d : d < 0 ? kIn * -d : 0;
      if (q - a > hi) hi = q - a;
      if (q + b < lo) lo = q + b;
    }
    // senza punti esattamente a questa quota il limite infinito non dice nulla
    if (!out) { const e = H / n; for (const [q, y] of src) if (Math.abs(z - y) <= e) { if (q > hi) hi = q; if (q < lo) lo = q; } }
    r.push(Math.max(0, lo + (hi - lo) * f)); moved.push(hi - lo > .4 ? 1 : 0);
  }
  // smussa gli angoli nati dalla correzione, solo lì attorno
  const w = Math.round(n * .025), mean = (v, i, m) => { let s = 0; for (let k = -m; k <= m; k++) s += v[Math.min(n, Math.max(0, i + k))]; return s / (2 * m + 1); };
  const near = moved.map((_, i) => mean(moved, i, w)), mask = near.map((_, i) => mean(near, i, w));
  const soft = r.map((v, i) => { const m = Math.min(w, i, n - i); return v + (mean(r, i, m) - v) * Math.min(1, mask[i]); });
  return resample(soft.map((v, i) => [v, H * i / n + c.zmin]));
}

export function stl({ pos, tri }) {
  const n = tri.length / 3, buf = new ArrayBuffer(84 + n * 50), v = new DataView(buf);
  v.setUint32(80, n, true);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const p = [0, 1, 2].map(k => [0, 1, 2].map(c => pos[tri[i * 3 + k] * 3 + c]));
    const u = [0, 1, 2].map(c => p[1][c] - p[0][c]), w = [0, 1, 2].map(c => p[2][c] - p[0][c]);
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...m) || 1;
    m.forEach((x, c) => v.setFloat32(o + c * 4, x / l, true));
    p.flat().forEach((x, c) => v.setFloat32(o + 12 + c * 4, x, true));
  }
  return buf;
}
