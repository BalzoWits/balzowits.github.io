// node mascherine/test/node-test.mjs — solidi chiusi, volumi attesi, maschere difficili
import assert from 'node:assert';
import { writeFileSync, mkdirSync } from 'node:fs';
import Module from '../lib/manifold.js';
import * as G from '../geometry.js?v=8';
import { makePalette, quantize, tidy, colorName, hexRgb, oklab, dist, WHITE } from '../colors.js?v=8';
import { to3MF, toSTL } from '../export.js';
const M = await Module(); M.setup();

function check(name, m) {
  const g = m.getMesh(), T = g.triVerts, V = g.vertProperties, E = new Map(), id = new Map(), key = [];
  // salda per posizione: uno slicer fa così, quindi deve restare manifold anche dopo
  for (let i = 0; i < V.length / 3; i++) { const k = [0, 1, 2].map((q) => V[3 * i + q].toFixed(4)).join(); if (!id.has(k)) id.set(k, id.size); key[i] = id.get(k); }
  for (let t = 0; t < T.length; t += 3) for (let i = 0; i < 3; i++) {
    const a = key[T[t + i]], b = key[T[t + (i + 1) % 3]]; if (a === b) continue;
    const k = a < b ? `${a}_${b}` : `${b}_${a}`; E.set(k, (E.get(k) || 0) + 1);
  }
  const bad = [...E.values()].filter((n) => n !== 2).length;
  assert.equal(m.status(), 'NoError', name); assert.ok(m.volume() > 0, name); assert.equal(bad, 0, `${name}: ${bad} spigoli non-manifold`);
}
const W = 160, H = 144, mk = (fn, w = W, h = H) => { const f = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = fn(x, y) ? 255 : 0; return f; };
let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const px = G.WIN.w * G.WIN.h / (W * H);
const masks = { vuota: mk(() => 0), piena: mk(() => 1), scacchi: mk((x, y) => (x + y) & 1), rumore: mk(() => rnd() < 0.5), uno: mk((x, y) => x === 5 && y === 9), cornice: mk((x, y) => x < 3 || y < 3 || x > W - 4 || y > H - 4) };
for (const [n, f] of Object.entries(masks)) for (const o of [{}]) {
  if (process.env.VELOCE && n === "scacchi") continue;
  const t = Date.now(), { white, black } = G.buildPlate(M, { f, W, H }, o), name = `${n} ${JSON.stringify(o)}`;
  check(name + ' bianco', white); if (black) check(name + ' nero', black);
  const cnt = f.reduce((a, v) => a + (v > 0), 0);
  const T = G.PLATE.T, full = (G.PLATE.w * G.PLATE.h - (4 - Math.PI) * G.PLATE.r ** 2) * T;
  assert.ok(Math.abs((black ? black.volume() : 0) - cnt * px * T) < Math.max(1e-6, cnt * px * T * 0.03), name + ' volume nero');
  assert.ok(Math.abs(white.volume() + (black ? black.volume() : 0) - full) < 0.05, name + ' totale');
  // spessore: niente oltre 0,6 mm, nero e bianco non si sovrappongono
  for (const m of [white, black]) if (m) { const b = m.boundingBox(); assert.ok(b.min[2] === 0 && Math.abs(b.max[2] - 0.6) < 1e-6, name + ' spessore'); }
  if (black) assert.ok(white.intersect(black).volume() < 1e-3, name + ' sovrapposti');
  const bw = white.boundingBox(); assert.ok(Math.abs(bw.max[0] - bw.min[0] - 86) < 1e-4 && Math.abs(bw.max[1] - bw.min[1] - 77.6) < 1e-4, name + ' misure');
  console.log('ok', name, Date.now() - t, 'ms');
}
// orientamento: pixel in alto a sinistra -> x>0, y>0, perché il davanti sta sul piatto
const c1 = mk((x, y) => x < 20 && y < 20);
const b = G.buildPlate(M, { f: c1, W, H }).black.boundingBox(); assert.ok(b.min[0] > 0 && b.min[1] > 0, 'deve uscire specchiato');
// liscio
const sm = mk((x, y) => Math.hypot(x - 320, y - 288) < 200 && Math.hypot(x - 320, y - 288) > 120, 640, 576);
const sp = G.buildPlate(M, { f: sm, W: 640, H: 576, smooth: true }); check('liscio b', sp.white); check('liscio n', sp.black);
// più colori: pezzi chiusi, senza sovrapposizioni né buchi, stesso ingombro della lastra
const lab = (fn, w = W, h = H) => { const f = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = fn(x, y); return f; };
const FULL = (G.PLATE.w * G.PLATE.h - (4 - Math.PI) * G.PLATE.r ** 2) * G.PLATE.T;
const disk = (x, y, a, b, q) => Math.hypot(x - a, y - b) < q;
const multi = {
  fasce: { f: lab((x) => (x / 40) | 0), W, H, bg: 1 },
  quadretti4: { f: lab((x, y) => ((x >> 3) & 1) + 2 * ((y >> 3) & 1)), W, H, bg: 1 },
  rumore5: { f: lab(() => (rnd() * 5) | 0), W, H, bg: 1 },
  'fondo colorato': { f: lab((x, y) => (disk(x, y, 80, 72, 30) ? 1 : 3)), W, H, bg: 3 },
  'liscio 6': { f: lab((x, y) => (disk(x, y, 300, 280, 90) ? 2 : disk(x, y, 380, 280, 150) ? 3 : disk(x, y, 200, 200, 160) ? 4 : y > 430 + 30 * Math.sin(x / 40) ? 0 : x > 560 ? 5 : 1), 640, 576), W: 640, H: 576, smooth: true, bg: 1 },
  'liscio rumore': { f: tidy(lab((x, y) => (Math.sin(x / 23) * Math.cos(y / 17) + Math.sin((x + y) / 31) + rnd() * .5 + 2) * 1.2 | 0, 640, 576), 640, 576), W: 640, H: 576, smooth: true, bg: 1 },
};
for (const [n, m] of Object.entries(multi)) {
  const t = Date.now(), r = G.buildColors(M, m), l = Object.entries(r); let v = 0, bb = [9, -9, 9, -9];
  for (const [k, p] of l) { check(`${n} ${k}`, p); v += p.volume(); const b = p.boundingBox(); assert.ok(b.min[2] === 0 && Math.abs(b.max[2] - .6) < 1e-6); bb = [Math.min(bb[0], b.min[0]), Math.max(bb[1], b.max[0]), Math.min(bb[2], b.min[1]), Math.max(bb[3], b.max[1])]; }
  assert.ok(Math.abs(v - FULL) < 0.1, `${n}: volume ${v} invece di ${FULL}`);
  assert.ok(Math.abs(bb[1] - bb[0] - 86) < 1e-4 && Math.abs(bb[3] - bb[2] - 77.6) < 1e-4, n + ' misure');
  for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) assert.ok(l[i][1].intersect(l[j][1]).volume() < 0.01, `${n}: ${l[i][0]} e ${l[j][0]} si sovrappongono`);
  const a = px * (W * H) / (m.W * m.H) * .6; // ogni colore occupa la sua area
  for (const [k, p] of l) if (+k !== m.bg) { const c = m.f.reduce((q, z) => q + (z === +k), 0) * a; assert.ok(Math.abs(p.volume() - c) < Math.max(2, c * .04), `${n} ${k}: ${p.volume()} attesi ${c}`); }
  console.log('ok colori', n, l.length, 'pezzi', Date.now() - t, 'ms');
}
{ const r = G.buildColors(M, { f: lab((x, y) => (x < 20 && y < 20 ? 2 : 1)), W, H, bg: 1 })[2].boundingBox(); assert.ok(r.min[0] > 0 && r.min[1] > 0, 'colori: deve uscire specchiato'); }
// tavolozza
{
  const img = (l) => Uint8ClampedArray.from(l.flatMap(([c, n]) => Array.from({ length: n }, () => [...hexRgb(c), 255]).flat()));
  const flat = img([['#ffffff', 5000], ['#101010', 900], ['#e02020', 1500], ['#2050d0', 800], ['#f0c010', 60]]), near = (h, l) => l.some((p) => p.src && dist(oklab(hexRgb(p.src)), oklab(hexRgb(h))) < .04);
  for (const n of [2, 3, 4, 5, 8, 16]) assert.equal(makePalette(flat, n).length, n);
  const p4 = makePalette(flat, 4), p5 = makePalette(flat, 5), p8 = makePalette(flat, 8);
  assert.ok(near('#e02020', p4) && near('#2050d0', p4), 'i due colori più presenti'); assert.ok(near('#f0c010', p5), 'il dettaglio giallo entra col quinto');
  assert.equal(p8.filter((p) => p.src).length, 5, 'il resto è di scorta'); assert.equal(p4[1].col, WHITE);
  const ed = p4.map((p, i) => (i === 2 ? { ...p, col: '#00ff00' } : p)); assert.equal(makePalette(flat, 5, { old: ed }).filter((p) => p.col === '#00ff00').length, 1, 'il filamento scelto a mano resta');
  const q = quantize(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]), 2, 1, 1, p4, false); assert.ok(q[0] > 1 && q[1] === 255);
  assert.deepEqual(['#ff0000', '#101010', '#fafafa', '#1040c0'].map(colorName), ['Rosso', 'Nero', 'Bianco', 'Blu']);
}
console.log('colori ok');
// cornice: stesso volume dell'originale senza le scritte (tolleranza: lettere e POWER)
const fr = G.buildFrame(M, null); check('cornice', fr.body); console.log('volume cornice', fr.body.volume().toFixed(0), '(originale 42141 con lettere incise)');
const ft = G.buildFrame(M, { f: mk((x, y) => ((x >> 4) & 1) && y > 20 && y < 100, 840, 130), W: 840, H: 130, smooth: true }); check('cornice+testo', ft.body); check('testo', ft.text);
// schermo e cornice, provati dentro la scocca vera
const { readFileSync } = await import('node:fs');
const buf = readFileSync(new URL('../lampada.bin', import.meta.url)), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), nn = new Uint32Array(ab, 0, 7);
const lm = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(ab, 28, nn[1] * 3), triVerts: new Uint32Array(ab, 28 + nn[1] * 12, nn[2] * 3) }); lm.merge();
const shell = new M.Manifold(lm).translate([-G.SEAT.x, -G.SEAT.y, -G.SEAT.z]);
const txt = { f: mk((x, y) => ((x >> 4) & 1) && y > 20 && y < 100, 840, 130), W: 840, H: 130, smooth: true };
{ // montati insieme: lo schermo dietro la cornice, la cornice sopra
  const p = G.buildPlate(M, { f: masks.piena, W, H }), f = G.buildFrame(M, txt), pl = p.white.add(p.black).translate([0, G.WIN.cy, 0]), bd = f.body.add(f.text).translate([0, 0, G.PLATE.T]);
  assert.ok(pl.intersect(shell).volume() < 0.01 && bd.intersect(shell).volume() < 0.01 && pl.intersect(bd).volume() < 0.01, 'interferenza');
  assert.ok(bd.boundingBox().max[2] <= G.POCKET);
  for (const [x, y] of G.FRAME.magnets) { const c = (z, h) => f.body.intersect(M.Manifold.cylinder(h, 4, 4, 48).translate([x, y, z])).volume(); assert.ok(c(0.25, 2) < 1e-3 && c(0, 0.2) > 9 && c(2.3, 0.2) > 9, 'sede magnete'); }
}
console.log('montaggio ok');
const out = process.env.OUT; if (out) { mkdirSync(out, { recursive: true });
  const p = G.buildPlate(M, { f: masks.rumore, W, H });
  writeFileSync(out + '/t.3mf', to3MF([{ name: 'Schermo', parts: [{ name: 'Bianco', mesh: p.white.getMesh(), extruder: 1 }, { name: 'Nero', mesh: p.black.getMesh(), extruder: 2 }] }]));
  writeFileSync(out + '/cornice.stl', toSTL(fr.body.getMesh())); }
// tutti i file con la stessa versione, altrimenti la cache può mescolare vecchi e nuovi
const { readFileSync: rd8 } = await import('node:fs'), vs = new Set();
for (const n of ['index.html', 'app.js', 'worker.js', 'geometry.js', 'colors.js']) {
  const t = rd8(new URL('../' + n, import.meta.url), 'utf8');
  for (const m of t.matchAll(/\?v=(\d+)/g)) vs.add(m[1]);
  assert.ok(!/['"](\.\/)?(app|worker|geometry|trace|export|colors|i18n|i18n-en)\.js['"]|['"](style\.css|lampada\.bin)['"]/.test(t), n + ': file senza versione');
}
assert.equal(vs.size, 1, 'versioni diverse: ' + [...vs]);
console.log('tutto ok');
