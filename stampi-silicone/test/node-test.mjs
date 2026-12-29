import assert from 'node:assert';
import Module from '../vendor/manifold.js';
import * as G from '../geom.js';
const W = await Module(); W.setup();
const { Manifold } = W;
const near = (a, b, tol, m) => { console.log('  ', m, a.toFixed(1), 'atteso', b.toFixed(1)); assert(Math.abs(a - b) <= tol * Math.abs(b), m); };

function check(name, pos, p, extra) {
  const t0 = Date.now(), r = G.buildMold(W, G.place(pos, 1, 0), p);
  console.log(`${name} ${Date.now() - t0}ms silicone ${(r.silicone / 1000).toFixed(1)} scatola ${(r.boxVol / 1000).toFixed(1)} cm³ dims`, r.dims.map(d => d.map(Math.round).join('x')).join(' '), JSON.stringify(r.warn));
  // i pezzi esportati, riletti da STL, devono essere solidi chiusi, in un pezzo solo e non compenetrarsi
  const sh = G.toSolid(W, r.shell), ba = G.toSolid(W, r.base);
  assert(sh, 'contenitore chiuso');
  assert.equal(sh.decompose().filter(q => q.volume() > 0.5).length, 1, 'contenitore in un pezzo');
  if (r.watertight) {
    assert(ba, 'base chiusa');
    const x = sh.intersect(ba).volume(); assert(x < 1, 'compenetrazione ' + x);
    // spessore minimo: distanza contenitore-modello
    const gap = sh.minGap(G.toSolid(W, r.model), Math.min(p.t, p.tTop) - 0.7); assert(gap > Math.min(p.t, p.tTop) - 0.71, 'spessore ' + gap);
    // lato superiore tutto libero: sopra la cavità non c'è materiale
    const above = G.toSolid(W, r.cavity).translate([0, 0, 3]); assert(sh.intersect(above).volume() < 1, 'apertura');
    // il contenitore si sfila verso l'alto
    for (const dz of [1, 5, 20, 60]) { const v = sh.translate([0, 0, dz]).intersect(ba).volume(); assert(v < 1, 'non si sfila ' + dz + ' ' + v); }
  }
  // sostegno: due metà chiuse che abbracciano lo stampo, fermagli che si infilano dall'alto e trattengono
  assert(r.support, 'sostegno');
  const [h1, h2] = r.support.halves.map(q => G.toSolid(W, q)), cl = r.support.clips.map(q => G.toSolid(W, q)), mo = G.toSolid(W, r.support.mold);
  assert(h1 && h2 && cl.every(Boolean) && mo, 'sostegno chiuso'); assert(cl.every(c => c.decompose().length === 1), 'fermaglio in un pezzo');
  const hs = h1.add(h2), hit = (a, b) => a.intersect(b).volume();
  assert(hit(h1, h2) < .01 && hit(hs, mo) < 1, 'sostegno contro stampo ' + hit(hs, mo));
  for (const c of cl) {
    for (const dz of [0, 3, 15, 60]) assert(hit(c.translate([0, 0, dz]), hs) < .05, 'il fermaglio non si sfila ' + dz + ' ' + hit(c.translate([0, 0, dz]), hs));
    const b = c.boundingBox(); assert(b.min[2] > 0 && hit(c.translate([0, 0, -b.min[2]]), hs) > .05, 'il fermaglio non stringe');
  }
  const [d1, d2] = r.support.dir; assert(d1[0] * d2[0] + d1[1] * d2[1] < 0, 'metà opposte');
  for (const [h, d] of [[h1, d1], [h2, d2]]) assert(hit(h.translate([d[0] * 1.5, d[1] * 1.5, 0]), cl[0].add(cl[1])) > .5, 'le metà si aprono');
  const pr = G.toSolid(W, r.support.clipPrint); assert.equal(pr.decompose().length, 2); assert(Math.abs(pr.boundingBox().min[2]) < 1e-3);
  console.log('   sostegno', r.support.dims.map(d => d.map(Math.round).join('x')).join(' '));
  assert(Math.abs(G.bounds(r.shell).lo[2]) < 1e-3);
  extra?.(r); return r;
}
const want = process.argv[2];
const both = (n, pos, e) => (want && want !== n) ? [] : [[8, 8], [6, 10], [12, 5]].map(([t, tTop]) => check(n, pos, { t, tTop, wall: 3 }, e));

both('fiore', G.demo(W), r => assert(r.silicone < r.boxVol));
// cubo 40: volumi noti
const cube = G.soup(Manifold.cube([40, 40, 40], true));
{ const [cs] = both('cubo', cube, r => near(r.modelVol, 64000, 1e-3, 'modello'));
const A = 40 * 40 + 4 * 40 * 8 + Math.PI * 64; if (cs) near(cs.silicone, A * 48 - 64000, 0.03, 'silicone cubo'); }
// mezza sfera r30
const half = G.soup(Manifold.sphere(30, 128).trimByPlane([0, 0, 1], 0));
both('mezza sfera', half, r => near(r.modelVol, 2 / 3 * Math.PI * 27000, 0.01, 'modello'));
both('piastra sottile 200', G.soup(Manifold.cube([200, 120, 3], true)));
both('fungo', G.soup(Manifold.cylinder(40, 8, 8, 48).add(Manifold.sphere(22, 48).translate([0, 0, 45]))), r => assert(r.warn.some(w => w.k === 'sottosquadri')));
const ring = Manifold.cylinder(10, 25, 25, 64, true).subtract(Manifold.cylinder(20, 15, 15, 64, true));
both('anello in piedi', G.soup(ring.rotate([90, 0, 0]).translate([0, 0, 22]).trimByPlane([0, 0, 1], 0)), r => assert(r.warn.some(w => w.k === 'anello')));
both('anello sdraiato', G.soup(ring), r => assert(!r.warn.some(w => w.k === 'anello')));
both('due pezzi', G.soup(Manifold.cube([20, 20, 20]).add(Manifold.cube([20, 20, 30]).translate([90, 10, 0]))));
both('stella a U', G.soup(Manifold.cube([80, 80, 20], true).subtract(Manifold.cube([40, 80, 30], true).translate([0, 20, 0]))));
both('grande', G.soup(Manifold.cube([240, 240, 60], true)), r => assert(r.warn.some(w => w.k === 'grande')));
// mesh aperta: manca un triangolo
both('mesh aperta', cube.slice(9), r => { assert(!r.watertight); if (r.fill) console.log('   volume modello dai raggi', r.modelVol.toFixed(0)); });
// orientamento: mezza sfera girata a caso
const rot = G.soup(Manifold.sphere(30, 128).trimByPlane([0, 0, 1], 0).rotate([37, 112, 20])), f = G.findFlat(rot), b = G.bounds(G.layDown(rot, f.normal));
near(b.size[2], 30, 0.01, 'altezza dopo auto-orientamento');
for (const N of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0]]) { const o = G.layDown(new Float32Array(N), N); assert(Math.abs(o[2] + 1) < 1e-5); }
// mesh densa
const big = G.soup(Manifold.sphere(60, 700).trimByPlane([0, 0, 1], 0)); console.log('triangoli', big.length / 9); both('densa', big);
console.log('OK');
