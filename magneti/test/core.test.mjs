import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import Module from '../lib/manifold.js'; import { zipSync, unzipSync, strToU8, strFromU8 } from '../lib/fflate.js';
import * as C from '../core.js';
const M = await Module(); M.setup();
const c = { h1: .2, h: .2, skin: 1, gapZ: .1, gapD: .2, wall: .8 }, I = [1,0,0,0,1,0,0,0,1];
const box = (x, y, z) => { const s = M.Manifold.cube([x, y, z], true), g = s.getMesh(); return { pos: new Float32Array(g.vertProperties), idx: new Uint32Array(g.triVerts), closed: true }; };
const vol = m => C.solidOf(M, m).volume();
const setup = (size, mags, cfg = c) => { const m = C.orient(box(...size), I), s = C.solidOf(M, m); return { m, s, mags, ps: mags.map(g => C.plan(g, C.floorAt(m, g.x, g.y), cfg)) }; };

test('piano layer: 3 mm, 0,2 -> pausa prima del layer 18', () => {
  const p = C.plan({ d: 6, t: 3 }, 0, c); assert.deepEqual([p.z0, p.z1, p.pause, p.pauseZ], [.2, 3.4, 18, 3.6]);
  const q = C.plan({ d: 6, t: 2 }, 0, c); assert.deepEqual([q.z1, q.pause], [2.4, 13]);
  for (const h of [.08, .12, .16, .2, .24, .28]) for (const h1 of [.2, .25, .3]) for (const t of [1, 1.5, 2, 3, 5]) for (const fl of [0, .2, .5, 1]) {
    const k = { ...c, h, h1 }, p = C.plan({ d: 6, t }, fl, k), gap = p.z1 - p.z0 - t;
    assert(gap >= .1 - 2e-3 && gap < .1 + h + 2e-3, `${h} ${h1} ${t} ${gap}`); assert(p.z0 - fl >= Math.min(h, h1) - 1e-3);
    assert.equal(p.z1, C.zOf(p.pause - 1, k));
  }
});
test('tasca chiusa: volume, STL andata e ritorno', () => {
  const { m, s, mags, ps } = setup([40, 30, 8], [{ x: 10, y: 0, d: 6, t: 3 }, { x: -10, y: 0, d: 6, t: 3 }]);
  const o = C.carve(M, s, m, mags, ps), want = 9600 - 2 * Math.PI * 3.1 ** 2 * 3.2;
  assert(Math.abs(vol(o) - want) < .5); const back = C.parseSTL(C.writeSTL(o)); assert(Math.abs(vol(back) - want) < .5);
  assert.deepEqual(C.pauses(ps).map(p => [p.layer, p.count]), [[18, 2]]);
  const raw = C.carve(M, null, m, mags, ps); assert(Math.abs(vol(raw) - want) < .5);
});
test('controlli', () => {
  const t = (size, mags) => { const { s, ps } = setup(size, mags); return C.check(M, s, mags[0], ps[0], mags.slice(1).map((mag, i) => ({ mag, p: ps[i + 1] })), c).map(e => e.level + ':' + e.text.slice(0, 12)); };
  assert.deepEqual(t([40, 30, 8], [{ x: 0, y: 0, d: 6, t: 3 }]), []);
  assert.deepEqual(t([40, 30, 8], [{ x: 18, y: 0, d: 6, t: 3 }]), ['err:La tasca buc']);
  assert.deepEqual(t([40, 30, 8], [{ x: 16.5, y: 0, d: 6, t: 3 }]), ['warn:Parete later']);
  assert.deepEqual(t([40, 30, 3.8], [{ x: 0, y: 0, d: 6, t: 3 }]), ['warn:Troppo poco ']);
  assert.deepEqual(t([40, 30, 3.4], [{ x: 0, y: 0, d: 6, t: 3 }]), ['err:Troppo poco ']);
  assert.deepEqual(t([40, 30, 8], [{ x: 0, y: 0, d: 6, t: 3 }, { x: 5, y: 0, d: 6, t: 3 }]), ['err:Si sovrappon']);
});
test('orientamento e pavimento', () => {
  const m = C.orient(box(10, 20, 30), [1,0,0, 0,0,1, 0,-1,0]); assert.deepEqual(m.size.map(Math.round), [10, 30, 20]);
  assert.equal(C.floorAt(m, 0, 0), 0); assert.equal(C.floorAt(m, 50, 0), null); assert(vol(m) > 0);
});
test('STL ASCII e file rotto', () => {
  assert.throws(() => C.parseSTL(new TextEncoder().encode('ciao').buffer));
  const a = 'solid x\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid'; assert.equal(C.parseSTL(new TextEncoder().encode(a).buffer).idx.length, 3);
});
const cfg = JSON.stringify({ layer_height: '0.16', initial_layer_print_height: '0.2', printer_settings_id: 'Bambu Lab P1S 0.4 nozzle', printable_area: ['0x0', '256x0', '256x256', '0x256'], filament_colour: ['#FFF', '#000'] });
test('3MF andata e ritorno con pausa e profilo', () => {
  const prof = C.readProfile(cfg, '<metadata name="Application">BambuStudio-02.04.00.70</metadata>'); assert.equal(prof.h, .16);
  const { m, s, mags, ps } = setup([40, 30, 8], [{ x: 10, y: 0, d: 6, t: 3 }], { ...c, h: prof.h, h1: prof.h1 });
  const z = C.write3MF(C.carve(M, s, m, mags, ps), 'Pezzo <"a"> & b', prof, C.pauses(ps), zipSync), f = unzipSync(z);
  const x = strFromU8(f['Metadata/custom_gcode_per_layer.xml']); assert(x.includes(`top_z="${ps[0].pauseZ}" type="1"`));
  const r = C.parse3MF(z.slice().buffer, unzipSync); assert.equal(r.objects.length, 1); assert.equal(r.profile.printer, 'Bambu Lab P1S 0.4 nozzle');
  const g = C.mergeParts(M, r.objects[0].parts); assert(g.closed); assert(Math.abs(C.bounds(g.pos)[0] - 108) < 1e-3);
  assert(C.readProfile(cfg, 'altro') === null);
});
test('3MF con sotto-modelli, trasformazioni e parti negative', () => {
  const mesh = m => { let v = '', t = ''; for (let i = 0; i < m.pos.length; i += 3) v += `<vertex x="${m.pos[i]}" y="${m.pos[i+1]}" z="${m.pos[i+2]}"/>`; for (let i = 0; i < m.idx.length; i += 3) t += `<triangle v1="${m.idx[i]}" v2="${m.idx[i+1]}" v3="${m.idx[i+2]}"/>`; return `<mesh><vertices>${v}</vertices><triangles>${t}</triangles></mesh>`; };
  const z = zipSync({ '3D/Objects/a.model': strToU8(`<model unit="millimeter"><resources><object id="1">${mesh(box(10,10,10))}</object><object id="2">${mesh(box(2,2,40))}</object><object id="3">${mesh(box(50,50,50))}</object></resources></model>`),
    '3D/3dmodel.model': strToU8('<model unit="millimeter"><resources><object id="9"><components><component p:path="/3D/Objects/a.model" objectid="1" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/><component p:path="/3D/Objects/a.model" objectid="2"/><component p:path="/3D/Objects/a.model" objectid="3"/></components></object></resources><build><item objectid="9" transform="0 1 0 -1 0 0 0 0 1 100 50 5"/></build></model>'),
    'Metadata/model_settings.config': strToU8('<config><object id="9"><metadata key="name" value="A &amp; B"/><part id="1" subtype="normal_part"></part><part id="2" subtype="negative_part"></part><part id="3" subtype="modifier_part"></part></object></config>') });
  const o = C.parse3MF(z.slice().buffer, unzipSync).objects[0], m = C.mergeParts(M, o.parts); assert.equal(o.name, 'A & B'); assert(Math.abs(vol(m) - 960) < .01);
  assert.deepEqual(C.bounds(m.pos).map(Math.round), [95, 45, 0, 105, 55, 10]);
});
if (process.env.OUT) { const { m, s, mags, ps } = setup([40, 30, 8], [{ x: 10, y: 0, d: 6, t: 3 }, { x: -10, y: 0, d: 6, t: 3 }]);
  fs.writeFileSync(process.env.OUT + '/ok.stl', Buffer.from(C.writeSTL(C.carve(M, s, m, mags, ps)))); fs.writeFileSync(process.env.OUT + '/raw.stl', Buffer.from(C.writeSTL(C.carve(M, null, m, mags, ps)))); }
