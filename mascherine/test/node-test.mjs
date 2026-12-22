// node mascherine/test/node-test.mjs — solidi chiusi, volumi attesi, maschere difficili
import assert from 'node:assert';
import { writeFileSync, mkdirSync } from 'node:fs';
import Module from '../lib/manifold.js';
import * as G from '../geometry.js?v=3';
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
for (const [n, f] of Object.entries(masks)) for (const o of [{}, { faceDown: true }, { mode: 'rilievo' }]) {
  const t = Date.now(), { white, black } = G.buildPlate(M, { f, W, H }, o), name = `${n} ${JSON.stringify(o)}`;
  check(name + ' bianco', white); if (black) check(name + ' nero', black);
  const cnt = f.reduce((a, v) => a + (v > 0), 0);
  assert.ok(Math.abs((black ? black.volume() : 0) - cnt * px * 0.6) < Math.max(1e-6, cnt * px * 0.6 * 0.03), name + ' volume nero');
  const tot = white.volume() + (black ? black.volume() : 0), at = 86 * 77 * 2 + (o.mode ? cnt * px * 0.6 : 0);
  assert.ok(Math.abs(tot - at) < 0.03 * cnt * px + 0.1, `${name} totale ${tot} ${at}`);
  console.log('ok', name, Date.now() - t, 'ms');
}
// orientamento: pixel in alto a sinistra -> x<0, y>0 a faccia in su; specchiato a faccia in giù, sul piatto
const c1 = mk((x, y) => x < 20 && y < 20);
let b = G.buildPlate(M, { f: c1, W, H }).black.boundingBox(); assert.ok(b.max[0] < 0 && b.min[1] > 0 && Math.abs(b.max[2] - 2) < 1e-4);
b = G.buildPlate(M, { f: c1, W, H }, { faceDown: true }).black.boundingBox(); assert.ok(b.min[0] > 0 && b.min[1] > 0 && Math.abs(b.min[2]) < 1e-4);
// liscio
const sm = mk((x, y) => Math.hypot(x - 320, y - 288) < 200 && Math.hypot(x - 320, y - 288) > 120, 640, 576);
const sp = G.buildPlate(M, { f: sm, W: 640, H: 576, smooth: true }); check('liscio b', sp.white); check('liscio n', sp.black);
// cornice: stesso volume dell'originale senza le scritte (tolleranza: lettere e POWER)
const fr = G.buildFrame(M, null); check('cornice', fr.body); console.log('volume cornice', fr.body.volume().toFixed(0), '(originale 42141 con lettere incise)');
const ft = G.buildFrame(M, { f: mk((x, y) => ((x >> 4) & 1) && y > 20 && y < 100, 840, 130), W: 840, H: 130, smooth: true }); check('cornice+testo', ft.body); check('testo', ft.text);
// mascherina completa e schermo col bordo, provati dentro la scocca vera
const { readFileSync } = await import('node:fs');
const buf = readFileSync(new URL('../lampada.bin', import.meta.url)), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), nn = new Uint32Array(ab, 0, 7);
const lm = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(ab, 28, nn[1] * 3), triVerts: new Uint32Array(ab, 28 + nn[1] * 12, nn[2] * 3) }); lm.merge();
const shell = new M.Manifold(lm).translate([-G.SEAT.x, -G.SEAT.y, -G.SEAT.z]);
const txt = { f: mk((x, y) => ((x >> 4) & 1) && y > 20 && y < 100, 840, 130), W: 840, H: 130, smooth: true };
for (const [n, f] of Object.entries(masks)) for (const mode of ['filo', 'rilievo']) {
  if (n === 'scacchi') continue;
  const r = G.buildMask(M, { f, W, H }, txt, { mode }), l = Object.entries(r).filter(([, m]) => m);
  for (const [k, m] of l) { check(`completa ${n} ${mode} ${k}`, m); assert.ok(m.intersect(shell).volume() < 0.01, `${k} entra nella scocca`); }
  for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) assert.ok(l[i][1].intersect(l[j][1]).volume() < 0.01, `${n} ${mode}: ${l[i][0]} e ${l[j][0]} si sovrappongono`);
  // sedi dei magneti: vuote dentro, chiuse sotto e sopra
  for (const [x, y] of G.FRAME.magnets) { const c = (z, h) => r.body.intersect(M.Manifold.cylinder(h, 4, 4, 48).translate([x, y, z])).volume(); assert.ok(c(0.25, 2) < 1e-3 && c(0, 0.2) > 9 && c(2.3, 0.2) > 9, 'sede magnete'); }
  const bb = r.body.boundingBox(); assert.ok(Math.abs(bb.min[2]) < 1e-4 && bb.max[2] <= G.POCKET);
}
const rp = G.buildPlate(M, { f: masks.rumore, W, H }, { rim: true }); check('bordo', rp.white);
assert.ok(rp.white.translate([0, G.WIN.cy, 0]).intersect(shell).volume() < 0.01, 'bordo nella finestra');
assert.ok(rp.white.translate([0.4, G.WIN.cy, 0]).intersect(shell).volume() > 0.1, 'il bordo deve fermare lo schermo');
const rd = G.buildPlate(M, { f: masks.rumore, W, H }, { rim: true, faceDown: true }); check('bordo giù', rd.white); assert.ok(Math.abs(rd.white.boundingBox().min[2]) < 1e-4);
console.log('completa e centraggio ok');
const out = process.env.OUT; if (out) { mkdirSync(out, { recursive: true });
  const p = G.buildPlate(M, { f: masks.rumore, W, H });
  writeFileSync(out + '/t.3mf', to3MF([{ name: 'Schermo', parts: [{ name: 'Bianco', mesh: p.white.getMesh(), extruder: 1 }, { name: 'Nero', mesh: p.black.getMesh(), extruder: 2 }] }]));
  writeFileSync(out + '/cornice.stl', toSTL(fr.body.getMesh())); }
// tutti i file con la stessa versione, altrimenti la cache può mescolare vecchi e nuovi
const { readFileSync: rd8 } = await import('node:fs'), vs = new Set();
for (const n of ['index.html', 'app.js', 'worker.js', 'geometry.js']) {
  const t = rd8(new URL('../' + n, import.meta.url), 'utf8');
  for (const m of t.matchAll(/\?v=(\d+)/g)) vs.add(m[1]);
  assert.ok(!/['"](\.\/)?(app|worker|geometry|trace|export)\.js['"]|['"](style\.css|lampada\.bin)['"]/.test(t), n + ': file senza versione');
}
assert.equal(vs.size, 1, 'versioni diverse: ' + [...vs]);
console.log('tutto ok');
