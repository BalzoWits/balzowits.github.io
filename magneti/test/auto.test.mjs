import test from 'node:test'; import assert from 'node:assert/strict'; import Module from '../lib/manifold.js'; import * as C from '../core.js';
const M = await Module(); M.setup(); const X = M.Manifold, c = { h1: .2, h: .2, skin: 1, gapZ: .1, gapD: .2, wall: .8 }, mag = { d: 6, t: 3 };
const geo = s => { const g = s.getMesh(), m = C.orient({ pos: new Float32Array(g.vertProperties), idx: new Uint32Array(g.triVerts), closed: true }, [1,0,0,0,1,0,0,0,1]); return { m, s: C.solidOf(M, m) }; };
const box = (x, y, z) => geo(X.cube([x, y, z])), ring = geo(X.cylinder(8, 25, 25, 96).subtract(X.cylinder(8, 13, 13, 96)));
const L = X.cube([60, 20, 8]).add(X.cube([20, 50, 8]));
// Ogni risultato deve superare lo stesso controllo usato dall'app, in entrambi i pezzi.
function verify(A, B, al, pts, m = mag) {
  for (const [S, f] of B ? [[A, p => p], [B, p => C.toB(p, al)]] : [[A, p => p]]) { const ms = pts.map(p => f({ ...m, ...p, n: true })), ps = ms.map(q => C.plan(q, C.floorAt(S.m, q.x, q.y), c));
    ms.forEach((q, i) => assert.deepEqual(C.check(M, S.s, q, ps[i], ms.map((mag, j) => ({ mag, p: ps[j], j })).filter(o => o.j !== i), c), [])); }
}
const run = (A, n, B, al, m = mag) => { const t = performance.now(), r = C.autoPlace(M, { solidA: A.s, solidB: B?.s, al }, m, n, c); verify(A, B, al, r.pts, m); return { ...r, ms: performance.now() - t }; };
test('un pezzo: centro, angoli, simmetria', () => {
  const A = box(80, 40, 10); assert.deepEqual(run(A, 1).pts, [{ x: 0, y: 0 }]);
  const two = run(A, 2).pts; assert(two[0].y === 0 && two[0].x === -two[1].x && two[1].x > 35);
  const f = run(A, 4).pts; assert(f.every(p => Math.abs(p.x) > 35 && Math.abs(p.y) > 15)); for (const n of [3, 6, 8]) assert.equal(run(A, n).pts.length, n);
});
test('anello, L, pezzo piccolo o troppo basso', () => {
  const r = run(ring, 1); assert(r.off > 10); for (const n of [2, 3, 4, 6]) assert.equal(run(ring, n).pts.length, n);
  for (const n of [1, 2, 3, 4, 6]) assert.equal(run(geo(L), n).pts.length, n);
  assert.equal(run(box(9, 9, 8), 4).pts.length, 1); assert.equal(run(box(30, 30, 3), 2).pts.length, 0); assert.equal(run(box(6, 6, 8), 1).pts.length, 0);
});
test('due pezzi: andata e ritorno, allineamento, punti validi in entrambi', () => {
  for (let a = 0; a < 4; a++) { const al = { a, x: 3, y: -2 }, p = { x: 5, y: 7, n: true }; assert.deepEqual(C.toA(C.toB(p, al), al), p); assert.equal(C.toB(p, al).n, false); }
  const A = geo(L), B0 = geo(L.mirror([1, 0, 0])); // metà speculari
  for (const turn of [0, 90, 180, 270]) { const B = geo(L.mirror([1, 0, 0]).rotate([0, 0, turn])), a = C.contact(A.s), b = C.contact(B.s), al = C.align(M, a, b); assert(C.overlap(M, a, b, al) > .99, 'giro ' + turn); for (const n of [1, 2, 4]) assert.equal(run(A, n, B, al).pts.length, n); }
  const big = box(80, 60, 10), a = C.contact(big.s), b = C.contact(ring.s), al = C.align(M, a, b); assert.equal(run(big, 4, ring, al).pts.length, 4);
  // verifica fisica: B capovolto su A, magneti coassiali
  const al2 = C.align(M, C.contact(A.s), C.contact(B0.s)), p = run(A, 2, B0, al2).pts[0], q = C.toB(p, al2); assert(C.floorAt(B0.m, q.x, q.y) === 0);
});
test('tempi su mesh pesante', () => { const s = geo(X.sphere(30, 500).trimByPlane([0, 0, 1], -10)); const r = run(s, 4); console.log('triangoli', s.m.idx.length / 3, 'ms', Math.round(r.ms)); assert(r.pts.length === 4); });
