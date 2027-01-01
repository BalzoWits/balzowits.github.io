// node --test vasi/test/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';
import { detect, profile } from '../trace.js';

const O = { wall: 2, floor: 3, hole: 0, solid: false };
const line = (f, h = 150, n = 200) => C.resample(Array.from({ length: n }, (_, i) => [f(i / (n - 1)), h * i / (n - 1)]));
const FORME = {
  cilindro: line(() => 40),
  anfora: line(t => 30 + 25 * Math.sin(t * 5) * (1 - t * .5)),
  collo: line(t => 45 - 38 * Math.exp(-(((t - .7) / .06) ** 2))),
  cono: line(t => 10 + 70 * t, 60),
  piatto: C.resample([[30, 0], [32, 8], [90, 14]]),
  spalla: C.resample([[40, 0], [50, 90], [20, 92], [20, 120]]),
  chiusoDentro: C.resample([[40, 0], [55, 60], [25, 62]]),
  ricciolo: C.resample([[40, 0], [30, 80], [50, 95], [60, 90], [55, 80]]),
  sottosquadro: C.resample([[40, 0], [45, 40], [60, 50], [60, 38], [70, 38], [50, 90]]),
  mano: line(t => 40 + 10 * Math.sin(t * 7) + Math.sin(t * 311) * .5),
  fondoEcoperchio: C.resample([[0, 1], [20, 0], [40, 1], [45, 80], [44, 120], [20, 121], [0, 120]]),
  nodo: C.resample([[40, 0], [45, 60], [55, 70], [50, 75], [45, 65], [40, 120]]),
};

function solido({ pos, tri }) {
  const edges = new Map();
  let v = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const t = [tri[i], tri[i + 1], tri[i + 2]];
    assert.equal(new Set(t).size, 3, 'triangolo degenere');
    for (let k = 0; k < 3; k++) { const e = t[k] + '_' + t[(k + 1) % 3]; assert(!edges.has(e), 'spigolo doppio'); edges.set(e, 1); }
    const [a, b, c] = t.map(q => [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]]);
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  for (const e of edges.keys()) assert(edges.has(e.split('_').reverse().join('_')), 'spigolo aperto');
  return v;
}
function semplice(p) {
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) {
    if (!i && j === p.length - 1) continue;
    const [a, b, c, d] = [p[i], p[i + 1], p[j], p[(j + 1) % p.length]];
    assert(!(o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0), `la sezione si incrocia ${i} ${j}`);
  }
}
const segDist = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], f = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - f * x, p[1] - a[1] - f * y); };

for (const [nome, curva] of Object.entries(FORME)) for (const wall of [.8, 2, 5]) for (const extra of [{}, { hole: 8 }, { solid: true }]) {
  test(`${nome} parete ${wall} ${JSON.stringify(extra)}`, () => {
    const s = C.section(curva, { ...O, wall, ...extra });
    assert(!s.error, s.error);
    semplice(s.poly);
    const v = solido(C.revolve(s.poly, s.closed, 90)), teo = C.volume(s.poly);
    assert(v > 0 && Math.abs(v / teo - 1) < .003, `volume ${v} ${teo}`);
    // lo spessore minimo è quello chiesto, misurato in perpendicolare
    for (const p of s.inner) {
      let d = Infinity; for (let i = 1; i < s.outer.length; i++) d = Math.min(d, segDist(p, s.outer[i - 1], s.outer[i]));
      assert(d > wall - .06, `spessore ${d} invece di ${wall} a quota ${p[1]}`);
    }
  });
}

test('cilindro: misure esatte', () => {
  const s = C.section(FORME.cilindro, O);
  const atteso = Math.PI * (40 ** 2 * 150 - 38 ** 2 * 147);
  assert(Math.abs(C.volume(s.poly) / atteso - 1) < .001);
  assert(Math.abs(C.capacity(s.inner) / (Math.PI * 38 ** 2 * 147) - 1) < .001);
  assert(Math.abs(s.top - 150) < .01);
});
test('parete inclinata: spessore pieno anche sul piatto', () => {
  const s = C.section(FORME.piatto, O);
  assert(s.top > 15.5, 'il bordo piatto deve crescere in altezza');
});
test('levigatura a zero: linea identica; estremi fermi', () => {
  const p = FORME.mano;
  assert.deepEqual(C.smooth(p, 0), p);
  const q = C.smooth(p, 60);
  assert(Math.hypot(q[0][0] - p[0][0], q[399][1] - p[399][1]) < 1e-6);
});
test('maniglie e spostamento locale', () => {
  const p = FORME.anfora, h = C.handles(p, 8), off = C.drag(p.map(() => [0, 0]), h, 3, 5, 0);
  assert.equal(off[h[3]][0], 5); assert.equal(off[h[2]][0], 0); assert(Math.abs(off[h[4]][0]) < 1e-9); assert.equal(off[0][0], 0);
});
test('ridisegna un tratto, allunga, rifiuta se lontano', () => {
  const p = FORME.cilindro;
  const q = C.redraw(p, [[40, 100], [55, 75], [40, 50]], 5);
  assert(Math.abs(Math.max(...q.map(a => a[0])) - 55) < .5); assert(q[0][1] < 1 && q[399][1] > 149);
  assert(C.redraw(p, [[40, 149], [50, 180]], 5)[399][1] > 179);
  assert.equal(C.redraw(p, [[90, 149], [90, 180]], 5), null);
});
test('disegno di tutto il contorno: tiene un solo lato, dal basso', () => {
  const h = C.halfOf([[-40, 100], [-30, 0], [-1, 0], [1, 0], [30, 0], [42, 101]]);
  assert(h[0][1] === 0 && h[h.length - 1][0] === 42);
});
test('STL: lunghezza giusta', () => {
  const m = C.revolve(C.section(FORME.anfora, O).poly, false);
  assert.equal(C.stl(m).byteLength, 84 + m.tri.length / 3 * 50);
});

// ---- riconoscimento: immagini finte con contorno noto
const W = 600, HH = 800, R = y => 120 + 60 * Math.sin((y - 150) / 90); // y da 150 a 650, asse 290
function scena(f) {
  const data = new Uint8ClampedArray(W * HH * 4); let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const c = f(x, y), i = (y * W + x) * 4; for (let k = 0; k < 3; k++) data[i + k] = c[k] + rnd() * 12; data[i + 3] = 255; }
  return { data, width: W, height: HH };
}
const dentro = (x, y) => y >= 150 && y <= 650 && Math.abs(x - 290) < R(y);
const errore = (d, opt) => { const p = profile(d, opt), b = Math.min(d.y1, Math.round(d.bottom)); return Math.max(...p.slice(8, -8).map(([r, z]) => Math.abs(r - R(b - z)))); };

test('foto: oggetto su sfondo sfumato', () => {
  const d = detect(scena((x, y) => dentro(x, y) ? [170 - x / 8, 90, 60] : [200 - y / 10, 205 - y / 10, 200 - x / 20]));
  assert.equal(d.kind, 'oggetto'); assert(Math.abs(d.axis - 290) < 2); assert(errore(d) < 4, errore(d));
});
test('foto: manico da un lato, si usa l\'altro', () => {
  const d = detect(scena((x, y) => dentro(x, y) || (Math.hypot(x - 440, y - 400) < 90 && x > 290) ? [60, 80, 150] : [225, 222, 215]));
  assert(Math.abs(d.axis - 290) < 4, d.axis); assert(errore(d, { axis: 290, side: 'sinistra' }) < 4);
});
const tratto = (x, y) => (y >= 150 && y <= 650 && Math.abs(Math.abs(x - 290) - R(y)) < 4);
test('schizzo su carta con ombra, aperto in cima', () => {
  const d = detect(scena((x, y) => { const l = 235 - x / 6 - y / 12; return tratto(x, y) || (Math.abs(y - 648) < 3 && dentro(x, y)) ? [l * .35, l * .35, l * .45] : [l, l, l * .96]; }));
  assert.equal(d.kind, 'carta'); assert(!d.half); assert(errore(d) < 7, errore(d));
});
test('schizzo di mezzo profilo', () => {
  const d = detect(scena((x, y) => tratto(x, y) && x > 290 ? [40, 40, 50] : [235, 233, 225]), { kind: 'carta' });
  assert(d.half); assert(errore(d, { axis: 290 }) < 5, errore(d, { axis: 290 }));
});
test('foglio vuoto: nessun contorno', () => assert.equal(detect(scena(() => [230, 230, 225])), null));

// come la prima foto vera dell'utente: mezzo profilo chiuso dall'asse, foglio a quadretti, tavolo scuro
const quadretti = (gradi, scuro = 1) => scena((x0, y0) => {
  const a = gradi * Math.PI / 180, x = 290 + (x0 - 290) * Math.cos(a) + (y0 - 400) * Math.sin(a), y = 400 - (x0 - 290) * Math.sin(a) + (y0 - 400) * Math.cos(a);
  if (x0 < 70 || x0 > 520) { const v = 45 + 45 * Math.abs(Math.sin(x0 * 1.3) * Math.sin(y0 * .9)); return [v, v, v * .9]; }
  const l = (205 - y0 / 20) * scuro, yy = Math.min(650, Math.max(150, y));
  if (y > 146 && y < 654 && x < 294 && (Math.abs(x - 290) < 4 || Math.abs(290 - x - R(yy)) < 4 || ((y < 154 || y > 646) && 290 - x < R(yy)))) return [45, 42, 48];
  return x0 % 60 < 2 || y0 % 75 < 2 ? [l * .72, l * .68, l * .68] : [l, l * .98, l * .93];
});
for (const g of [0, 2, -3]) test(`foglio a quadretti su tavolo scuro, asse disegnato, storto di ${g}°`, () => {
  const d = detect(quadretti(g));
  assert.equal(d.kind, 'carta'); assert.equal(d.only, 'sinistra'); assert(Math.abs(Math.abs(d.tilt) - Math.abs(g)) < .5, d.tilt); assert(Math.abs(d.axis - 290) < 5, d.axis);
  if (!g) assert(errore(d, { side: d.only }) < 8, errore(d, { side: d.only }));
});

test('levigatura: toglie il tremolio e tiene gli spigoli', () => {
  const base = C.resample([[40, 0], [40, 50], [70, 52], [70, 100], [50, 150]]);
  const mosso = C.resample(base.map(([r, z], i) => [r + .6 * Math.sin(i * .9) + .4 * Math.sin(i * 2.3), z + .5 * Math.sin(i * 1.7)]));
  const scarto = p => Math.sqrt(p.reduce((s, q) => s + Math.min(...base.map(b => Math.hypot(b[0] - q[0], b[1] - q[1]))) ** 2, 0) / p.length);
  const si = C.smooth(mosso, 45, true), no = C.smooth(mosso, 45, false);
  assert.equal(C.corners(mosso).length, 2); assert.equal(si.length, 400);
  assert(scarto(si) < scarto(mosso) * .75, `${scarto(si)} ${scarto(mosso)}`); assert(scarto(si) < scarto(no) * .6, `${scarto(si)} ${scarto(no)}`);
});
test('una curva morbida non è uno spigolo', () => assert.equal(C.corners(FORME.anfora).length, 0));

test('supporti: dentro, fuori o nessuno', () => {
  const z = (c, solid) => C.supports(C.section(c, { ...O, solid: !!solid }), solid).map(q => q.where).sort().join();
  const cono = (a, su = 1) => C.resample([[su > 0 ? 20 : 20 + 40 * Math.tan(a), 0], [su > 0 ? 20 + 40 * Math.tan(a) : 20, 40]]);
  assert.equal(z(FORME.cilindro), ''); assert.equal(z(FORME.cilindro, true), '');
  assert.equal(z(cono(.75)), ''); assert.equal(z(cono(.75, -1)), ''); // 43 gradi
  assert.equal(z(cono(1.1)), 'fuori'); assert.equal(z(cono(1.1, -1)), 'dentro'); // 63 gradi
  assert.equal(z(cono(1.1, -1), true), 'dentro');
  const s = C.supports(C.section(FORME.spalla, O)); // spalla quasi piatta a 90 mm
  assert.equal(s.length, 1); assert.equal(s[0].where, 'dentro'); assert(s[0].angle > 80 && s[0].z0 > 80 && s[0].z1 < 95 && s[0].reach > 20, JSON.stringify({ ...s[0], line: 0 }));
});

test('correzione: niente più supporti, e non tocca ciò che va già bene', () => {
  for (const [nome, c] of Object.entries(FORME)) for (const mix of [0, 50, 100]) for (const out of [false, true]) {
    const s = C.section(C.repair(c, { mix, out }), O);
    assert(!s.error, nome + s.error); semplice(s.poly);
    const z = C.supports(s).filter(q => out || q.where === 'dentro');
    assert.equal(z.length, 0, `${nome} mix ${mix} out ${out}: ${z.map(q => q.where + ' ' + q.angle.toFixed(0) + ' a ' + q.z0.toFixed(0))}`);
  }
  for (const c of [FORME.cilindro, FORME.cono]) { const q = C.repair(c); assert(Math.max(...q.map((p, i) => Math.hypot(p[0] - c[i][0], p[1] - c[i][1]))) < .3); }
  // la spalla è a 90 mm: in basso la linea resta la stessa
  const q = C.repair(FORME.spalla); for (const p of q) if (p[1] < 60) assert(Math.abs(p[0] - (40 + 10 * p[1] / 90)) < .1, p.join());
});

test('unire due punti: il tratto in mezzo sparisce, il resto non cambia', () => {
  const p = C.resample([[40, 0], [40, 50], [70, 52], [70, 100], [50, 150]]), h = C.handles(p, 5);
  assert.equal(h.length, 5);
  const o = p[h[2]], t = p[h[1]], off = C.drag(p.map(() => [0, 0]), h, 2, t[0] - o[0], t[1] - o[1]);
  const mosso = p.map((q, i) => [q[0] + off[i][0], q[1] + off[i][1]]), m = C.merge(mosso, h, 2, 1);
  assert.equal(m.pts.length, 400); assert.equal(m.idx.length, 4); assert.equal(m.idx[3], 399);
  const q = m.pts[m.idx[1]]; assert(Math.hypot(q[0] - t[0], q[1] - t[1]) < .6, q.join());
  for (const a of m.pts) if (a[1] < 49) assert(Math.abs(a[0] - 40) < .6, a.join()); // sotto, identico
  for (let i = 1; i < 400; i++) assert(Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1]) < 1);
  assert(!C.section(m.pts, O).error);
});
