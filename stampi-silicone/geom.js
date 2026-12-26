// Geometria degli stampi. Nessuna dipendenza dal DOM: gira nel worker e nei test Node.
// Unità: millimetri. Il lato piatto del modello sta su z = 0, il modello sopra.

export const PLATE = 4;        // spessore della base
export const LIP_H = 2;        // cordolo della base che centra il contenitore
export const LIP_W = 1.6;
export const LIP_GAP = 0.2;    // gioco tra cordolo e parete
export const FREEBOARD = 5;    // bordo libero sopra il livello di colata
const LUG_R = 6.5, LUG_H = 6, HOLE_R = 2.25, HEAD_R = 4.6;

const len3 = (x, y, z) => Math.hypot(x, y, z);

// ---------- orientamento ----------

// Cerca il lato piatto: la faccia piana più estesa che sta sul bordo estremo del modello.
export function findFlat(pos) {
  const n = pos.length / 9, bins = new Map();
  let total = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = len3(x, y, z);
    if (!l) continue;
    total += l / 2;
    const k = Math.round(x / l * 40) + ',' + Math.round(y / l * 40) + ',' + Math.round(z / l * 40);
    let b = bins.get(k);
    if (!b) bins.set(k, b = { x: 0, y: 0, z: 0 });
    b.x += x / 2; b.y += y / 2; b.z += z / 2;
  }
  const top = [...bins.values()].map(b => ({ ...b, a: len3(b.x, b.y, b.z) })).sort((p, q) => q.a - p.a).slice(0, 40);
  let best = null;
  for (const b of top) {
    const N = [b.x / b.a, b.y / b.a, b.z / b.a], area = areaOnExtreme(pos, N);
    if (!best || area > best.area) best = { normal: N, area };
  }
  return best && { ...best, ratio: best.area / total };
}

function areaOnExtreme(pos, N) {
  let hi = -Infinity, lo = Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const d = pos[i] * N[0] + pos[i + 1] * N[1] + pos[i + 2] * N[2];
    if (d > hi) hi = d; if (d < lo) lo = d;
  }
  const lim = hi - Math.max(1e-4, (hi - lo) * 0.004);
  let area = 0;
  for (let o = 0; o < pos.length; o += 9) {
    let ok = true;
    for (let k = 0; k < 9 && ok; k += 3) ok = pos[o + k] * N[0] + pos[o + k + 1] * N[1] + pos[o + k + 2] * N[2] >= lim;
    if (!ok) continue;
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const p = (ay * bz - az * by) * N[0] + (az * bx - ax * bz) * N[1] + (ax * by - ay * bx) * N[2];
    if (p > 0) area += p / 2;
  }
  return area;
}

// Ruota i triangoli in modo che la normale N punti verso il basso.
export function layDown(pos, N) {
  const [x, y, z] = N, c = -z, out = new Float32Array(pos.length);
  let R;
  if (c < -0.999999) R = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  else { // Rodrigues: asse v = N × (0,0,-1)
    const vx = -y, vy = x, k = 1 / (1 + c);
    R = [1 - k * vy * vy, k * vx * vy, vy, k * vx * vy, 1 - k * vx * vx, -vx, -vy, vx, 1 - k * (vx * vx + vy * vy)];
  }
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i], b = pos[i + 1], d = pos[i + 2];
    out[i] = R[0] * a + R[1] * b + R[2] * d;
    out[i + 1] = R[3] * a + R[4] * b + R[5] * d;
    out[i + 2] = R[6] * a + R[7] * b + R[8] * d;
  }
  return out;
}

export function bounds(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3, v = pos[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  return { lo, hi, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

// Scala, centra su xy, appoggia su z=0 e affonda di `sink` (la parte sotto zero viene tagliata).
export function place(pos, scale, sink) {
  const { lo, hi } = bounds(pos), cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = (pos[i] - cx) * scale; out[i + 1] = (pos[i + 1] - cy) * scale; out[i + 2] = (pos[i + 2] - lo[2]) * scale - sink;
  }
  return out;
}

// ---------- mesh ----------

function indexed(pos) {
  const map = new Map(), verts = [], tri = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length; i += 3) {
    const k = pos[i] + ',' + pos[i + 1] + ',' + pos[i + 2];
    let v = map.get(k);
    if (v === undefined) { map.set(k, v = verts.length / 3); verts.push(pos[i], pos[i + 1], pos[i + 2]); }
    tri[i / 3] = v;
  }
  const keep = [];
  for (let t = 0; t < tri.length; t += 3) if (tri[t] !== tri[t + 1] && tri[t + 1] !== tri[t + 2] && tri[t] !== tri[t + 2]) keep.push(tri[t], tri[t + 1], tri[t + 2]);
  return { vertProperties: new Float32Array(verts), triVerts: new Uint32Array(keep) };
}

// Mesh -> solido. null se la mesh non è chiusa.
export function toSolid(W, pos) {
  const { Manifold, Mesh } = W, m = indexed(pos);
  const make = mesh => {
    try { const s = new Manifold(mesh); if (s.status() === 'NoError' && !s.isEmpty()) return s; } catch { /* non chiusa */ }
    return null;
  };
  let mesh = new Mesh({ numProp: 3, ...m }), s = make(mesh);
  if (!s) {
    const { size } = bounds(pos);
    try { s = make(mesh.merge(Math.max(...size) * 1e-5)); } catch { /* resta null */ }
  }
  if (s && s.volume() < 0) { // facce rovesciate
    const t = m.triVerts.slice();
    for (let i = 0; i < t.length; i += 3) { const a = t[i]; t[i] = t[i + 1]; t[i + 1] = a; }
    s = make(new Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: t }).merge());
  }
  return s;
}

export function soup(solid) {
  const m = solid.getMesh(), p = m.numProp, out = new Float32Array(m.triVerts.length * 3);
  for (let i = 0; i < m.triVerts.length; i++) {
    const v = m.triVerts[i] * p;
    out[i * 3] = m.vertProperties[v]; out[i * 3 + 1] = m.vertProperties[v + 1]; out[i * 3 + 2] = m.vertProperties[v + 2];
  }
  return out;
}

// ---------- griglia di altezze ----------

// Per ogni cella: quota massima, volume pieno e volume di silicone sotto gli sbalzi.
function sample(pos, cell, pad) {
  const { lo, hi } = bounds(pos);
  const x0 = lo[0] - pad, y0 = lo[1] - pad;
  const nx = Math.ceil((hi[0] - lo[0] + 2 * pad) / cell) + 1, ny = Math.ceil((hi[1] - lo[1] + 2 * pad) / cell) + 1;
  const top = new Float32Array(nx * ny).fill(-1), hits = new Array(nx * ny);
  for (let o = 0; o < pos.length; o += 9) {
    const ax = (pos[o] - x0) / cell, ay = (pos[o + 1] - y0) / cell, bx = (pos[o + 3] - x0) / cell, by = (pos[o + 4] - y0) / cell;
    const cx = (pos[o + 6] - x0) / cell, cy = (pos[o + 7] - y0) / cell;
    const D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(D) < 1e-12) continue;
    // le coordinate irrazionali evitano che un raggio passi esattamente su un vertice o uno spigolo
    const ex = 1.3e-5 * Math.SQRT2, ey = 1.1e-5 * Math.PI;
    const i0 = Math.ceil(Math.min(ax, bx, cx) - ex), i1 = Math.floor(Math.max(ax, bx, cx) - ex);
    const j0 = Math.ceil(Math.min(ay, by, cy) - ey), j1 = Math.floor(Math.max(ay, by, cy) - ey);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + ex, py = j + ey;
      const u = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / D, v = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / D;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = pos[o + 2] + u * (pos[o + 5] - pos[o + 2]) + v * (pos[o + 8] - pos[o + 2]), k = j * nx + i;
      if (z > top[k]) top[k] = z;
      (hits[k] ||= []).push(z, D > 0 ? 1 : -1);
    }
  }
  let solid = 0, under = 0;
  for (const h of hits) {
    if (!h) continue;
    const a = [];
    for (let i = 0; i < h.length; i += 2) a.push([h[i], h[i + 1]]);
    a.sort((p, q) => q[0] - p[0]);
    let w = 0, full = 0, last = 0;
    for (const [z, s] of a) {
      if (w !== 0) full += Math.max(0, last) - Math.max(0, z);
      w += s; last = z;
    }
    solid += full; under += Math.max(0, a[0][0] - full);
  }
  return { x0, y0, nx, ny, cell, top, solid: solid * cell * cell, under: under * cell * cell };
}

// Distanza di ogni cella dalla silhouette del modello, fino a poco oltre t.
function distance(g, t) {
  const { nx, ny, cell, top } = g, r = Math.ceil(t / cell) + 3, off = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) off.push([i, j, Math.hypot(i, j) * cell]);
  const dist = new Float32Array(nx * ny).fill(r * cell), full = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && top[j * nx + i] >= 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!full(i, j)) continue;
    dist[j * nx + i] = 0;
    if (full(i - 1, j) && full(i + 1, j) && full(i, j - 1) && full(i, j + 1)) continue; // conta solo il bordo
    for (const [di, dj, d] of off) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < nx && b < ny && d < dist[b * nx + a]) dist[b * nx + a] = d;
    }
  }
  return dist;
}

// Contorni della regione dist < iso (marching squares).
function contours(g, f, iso) {
  const { nx, ny, x0, y0, cell } = g, next = new Map(), pt = new Map();
  const P = (i, j, e) => { // e=0 spigolo orizzontale, e=1 verticale
    const key = (j * nx + i) * 2 + e;
    if (!pt.has(key)) {
      const a = f[j * nx + i], b = e ? f[(j + 1) * nx + i] : f[j * nx + i + 1], u = (iso - a) / (b - a);
      pt.set(key, [x0 + (i + (e ? 0 : u)) * cell, y0 + (j + (e ? u : 0)) * cell]);
    }
    return key;
  };
  const S = { 1: ['L', 'B'], 2: ['B', 'R'], 3: ['L', 'R'], 4: ['R', 'T'], 6: ['B', 'T'], 7: ['L', 'T'], 8: ['T', 'L'], 9: ['T', 'B'], 11: ['T', 'R'], 12: ['R', 'L'], 13: ['R', 'B'], 14: ['B', 'L'] };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = (f[j * nx + i] < iso ? 1 : 0) | (f[j * nx + i + 1] < iso ? 2 : 0) | (f[(j + 1) * nx + i + 1] < iso ? 4 : 0) | (f[(j + 1) * nx + i] < iso ? 8 : 0);
    if (!c || c === 15) continue;
    const E = { B: () => P(i, j, 0), T: () => P(i, j + 1, 0), L: () => P(i, j, 1), R: () => P(i + 1, j, 1) };
    const add = (a, b) => next.set(E[b](), E[a]());
    if (c === 5) { add('L', 'B'); add('R', 'T'); } else if (c === 10) { add('B', 'R'); add('T', 'L'); } else add(...S[c]);
  }
  const loops = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    let k = start;
    while (next.has(k)) { loop.push(pt.get(k)); const m = next.get(k); next.delete(k); k = m; }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

const area2 = l => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// Solo i contorni esterni, senza buchi e senza rientranze troppo strette da stampare.
function outline(W, g, dist, t) {
  const { CrossSection } = W;
  const loops = contours(g, dist, t).map(l => area2(l) < 0 ? l.reverse() : l);
  let cs = CrossSection.union(loops.map(l => new CrossSection([l], 'NonZero')));
  cs = cs.offset(6, 'Round', 2, 48).offset(-6, 'Round', 2, 48);
  let outer = cs.toPolygons().filter(l => area2(l) > 0);
  if (outer.length > 1) outer = CrossSection.hull(outer).toPolygons();
  return new CrossSection(outer, 'Positive').simplify(0.04);
}

// ---------- viti ----------

const inPoly = (p, polys) => { let c = false; for (const l of polys) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const distPoly = (p, polys) => { let m = Infinity; for (const l of polys) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; m = Math.min(m, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy)); } return m; };

function lugs(outer) {
  const polys = outer.toPolygons(), l = polys[0], gap = HEAD_R + 0.6;
  let L = 0; const seg = l.map((a, i) => { const b = l[(i + 1) % l.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); L += d; return d; });
  const at = s => { s = ((s % L) + L) % L; let i = 0; while (i < seg.length - 1 && s > seg[i]) s -= seg[i++]; const a = l[i], b = l[(i + 1) % l.length], u = seg[i] ? s / seg[i] : 0, nx = (b[1] - a[1]) / (seg[i] || 1), ny = -(b[0] - a[0]) / (seg[i] || 1), x = a[0] + u * (b[0] - a[0]), y = a[1] + u * (b[1] - a[1]); return { wall: [x - nx, y - ny], c: [x + nx * gap, y + ny * gap] }; };
  const n = Math.max(4, Math.min(12, Math.round(L / 80))), out = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) { // se il punto cade in una rientranza stretta, scorre lungo il bordo
    const q = at(L * (i / n) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * L / n / 26);
    if (inPoly(q.c, polys) || distPoly(q.c, polys) < gap - 0.05 || out.some(o => Math.hypot(o.c[0] - q.c[0], o.c[1] - q.c[1]) < 2 * LUG_R)) continue;
    out.push(q); break;
  }
  return out;
}

// ---------- stampo ----------

/* Stampo aperto: base con il modello + pareti che seguono la sagoma, lato superiore tutto libero.
   p: { t: spessore laterale, tTop: spessore sopra il modello, wall }
   pos: triangoli già posizionati (place) */
export function buildMold(W, pos, p) {
  const { Manifold, CrossSection } = W, warn = [];
  const { t, tTop, wall } = p;
  let model = toSolid(W, pos);
  if (model) {
    model = model.trimByPlane([0, 0, 1], 0);
    if (model.isEmpty()) throw new Error('Il taglio della base elimina tutto il modello: riducilo.');
    pos = soup(model);
  } else {
    warn.push({ k: 'mesh', bad: true });
  }
  const box = bounds(pos), size = box.size, h = box.hi[2];
  const cell = Math.max(0.5, Math.min(0.8, Math.max(size[0], size[1]) / 200));
  const g = sample(pos, cell, t + 5 * cell);
  // la griglia può perdere fino a una cella sugli spigoli: si compensa allargando
  const te = t + 0.6 * cell, dist = distance(g, te);
  const cav2 = outline(W, g, dist, te);
  const outer2 = cav2.offset(wall, 'Round', 2, 64).simplify(0.02);
  const fill = h + tTop;                       // livello di colata
  const cyl = (r, z0, z1, c, n = 32) => Manifold.cylinder(z1 - z0, r, r, n).translate([c[0], c[1], z0]);

  const total = fill + FREEBOARD;
  const cavity = Manifold.extrude(cav2, fill); // silicone + modello

  const L = lugs(outer2);
  const lugSolid = Manifold.union(L.map(q => Manifold.hull([
    cyl(LUG_R, 0, LUG_H, q.c), cyl(0.8, 0, Math.min(total, LUG_H + LUG_R * 2), q.wall, 8)])));
  const lugCuts = Manifold.union(L.flatMap(q => [cyl(HOLE_R, -PLATE - 1, LUG_H + 1, q.c), cyl(HEAD_R, LUG_H, total + 1, q.c)]));

  const shell = Manifold.extrude(outer2, total).add(lugSolid).subtract(lugCuts)
    .subtract(Manifold.extrude(cav2, total + 2).translate([0, 0, -1]));

  // base con cordolo di centraggio
  const plate2 = CrossSection.union([outer2, ...L.map(q => CrossSection.circle(LUG_R, 32).translate(q.c))]);
  const lip2 = cav2.offset(-LIP_GAP, 'Round', 2, 64).subtract(cav2.offset(-LIP_GAP - LIP_W, 'Round', 2, 64));
  const lip = Manifold.extrude(lip2, LIP_H + 0.5).translate([0, 0, -0.5]);
  const plate = Manifold.extrude(plate2, PLATE).translate([0, 0, -PLATE]).add(lip);
  const drill = Manifold.union(L.map(q => cyl(HOLE_R, -PLATE - 1, 1, q.c)));

  let base, silicone, modelVol, tunnels = 0;
  if (model) {
    const joined = plate.add(model);
    const parts = joined.decompose().sort((a, b) => b.volume() - a.volume());
    if (parts.length > 1 && parts.slice(1).some(q => q.volume() > 1)) warn.push({ k: 'staccato', bad: true });
    tunnels = Math.max(0, parts[0].genus());
    base = joined.subtract(drill);
    // il pezzo più grande: gli eventuali vuoti interni al modello non ricevono silicone
    const s = cavity.subtract(joined).decompose().sort((a, b) => b.volume() - a.volume())[0];
    silicone = s.volume(); modelVol = model.volume();
  } else {
    base = plate.subtract(drill);
    modelVol = g.solid;
    silicone = cavity.volume() - modelVol - lip2.area() * LIP_H;
  }
  if (tunnels > 0) warn.push({ k: 'anello', bad: true, n: tunnels });
  if (g.under > modelVol * 0.05) warn.push({ k: 'sottosquadri', pct: g.under / modelVol });
  let baseArea = 0;
  for (const z of g.top) if (z >= 0) baseArea += cell * cell;
  const contact = model ? model.slice(0.02).area() : baseArea;
  if (contact < baseArea * 0.15) warn.push({ k: 'appoggio', pct: contact / baseArea });

  const A = soup(shell);
  let B = soup(base);
  if (!model) { const all = new Float32Array(B.length + pos.length); all.set(B); all.set(pos, B.length); B = all; }
  const dims = [bounds(B).size, bounds(A).size];
  if (dims.some(d => d[2] > 250 || Math.max(d[0], d[1]) > 250)) warn.push({ k: 'grande', bad: true });

  const boxVol = (size[0] + 2 * t) * (size[1] + 2 * t) * fill - modelVol;
  return {
    shell: A, base: B, cavity: soup(cavity), model: pos, dims, warn, total, fill,
    size, modelVol, silicone, boxVol, screws: L.length, watertight: !!model, tunnels,
  };
}

// ---------- modello di esempio: un fiore con il retro piatto ----------
export function demo(W) {
  const { Manifold } = W, parts = [];
  const petal = (n, r, l, w, h, tilt, z, off) => {
    for (let i = 0; i < n; i++) parts.push(Manifold.sphere(1, 40).scale([l, w, h]).rotate([0, -tilt, 0]).translate([r, 0, z]).rotate([0, 0, (i + off) * 360 / n]));
  };
  petal(8, 27, 16, 11, 5, 8, 4, 0);
  petal(8, 17, 13, 7.5, 5, 24, 9, 0.5);
  parts.push(Manifold.sphere(11, 48).scale([1, 1, 0.9]).translate([0, 0, 11]));
  for (let i = 0; i < 40; i++) { // semi in spirale
    const a = i * 2.39996, r = 1.55 * Math.sqrt(i + 0.3), z = 11 + 9.9 * Math.sqrt(Math.max(0, 1 - (r / 11) ** 2));
    parts.push(Manifold.sphere(1.25, 12).translate([r * Math.cos(a), r * Math.sin(a), z]));
  }
  parts.push(Manifold.cylinder(6, 22, 20, 64));
  return soup(Manifold.union(parts).trimByPlane([0, 0, 1], 0));
}

export function stl(pos) {
  const n = pos.length / 9, buf = new ArrayBuffer(84 + n * 50), v = new DataView(buf);
  v.setUint32(80, n, true);
  for (let t = 0, q = 84; t < n; t++, q += 50) {
    const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = len3(x, y, z) || 1;
    [x / l, y / l, z / l, ...pos.subarray(o, o + 9)].forEach((f, i) => v.setFloat32(q + i * 4, f, true));
  }
  return buf;
}
