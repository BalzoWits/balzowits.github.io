import test from 'node:test'; import assert from 'node:assert/strict'; import Module from '../lib/manifold.js'; import * as C from '../core.js';
const M = await Module(); M.setup(); const { Manifold: X, CrossSection: S } = M;
const raw = s => { const g = s.getMesh(); return { pos: new Float32Array(g.vertProperties), idx: new Uint32Array(g.triVerts), closed: true }; };
const shape = S.square([60, 20]).add(S.circle(16, 48).translate([8, 14])).add(S.square([12, 34]).translate([44, 0])); // senza simmetrie
const half = q => { const top = q.offset(-1.5, 'Round', 2, 32); return q.extrude(6).add(top.extrude(8)); };
const A = half(shape), B = half(shape.mirror([1, 0]));
test('un pezzo capovolto o in piedi torna sulla faccia grande', () => {
  for (const r of [[0, 0, 0], [180, 0, 0], [90, 0, 0], [0, 90, 30], [35, 20, 10]]) { const m = raw(A.rotate(r)), o = C.orient(m, C.bestFace(m)), s = C.solidOf(M, o); assert(Math.abs(o.size[2] - 8) < .02, r + ' ' + o.size); assert(s.volume() > 0); if (r[0] !== 180) assert(Math.abs(C.centroid(C.contact(s)).area - shape.area()) < 5, 'faccia ' + r); }
});
test('due pezzi con orientamenti qualsiasi trovano le facce giuste', () => {
  for (const [ra, rb] of [[[0, 0, 0], [0, 0, 0]], [[180, 0, 0], [90, 0, 90]], [[90, 0, 0], [0, 0, 30]], [[10, 50, 0], [180, 0, 77]]]) {
    const a = raw(A.rotate(ra)), b = raw(B.rotate(rb)), t = performance.now(), r = C.matchPair(M, a, b), sa = C.solidOf(M, C.orient(a, r.rots[0])), sb = C.solidOf(M, C.orient(b, r.rots[1]));
    const fa = C.contact(sa), fb = C.contact(sb), al = C.align(M, fa, fb), v = C.overlap(M, fa, fb, al); console.log(ra, rb, v.toFixed(3), Math.round(performance.now() - t) + 'ms');
    assert(v > .985); assert(Math.abs(C.centroid(fa).area - shape.area()) < 5); assert.equal(C.autoPlace(M, { solidA: sa, solidB: sb, al }, { d: 6, t: 3 }, 4, { h1: .2, h: .2, skin: 1, gapZ: .1, gapD: .2, wall: .8 }).pts.length, 4);
  }
});
