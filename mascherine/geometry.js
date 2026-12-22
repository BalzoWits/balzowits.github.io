// Geometria delle mascherine. Modulo puro: gira nel browser e in node, riceve manifold già pronto.
// Misure in mm, prese da GameboyLamp_2.3mf (Faceplate.stl e Face.stl); origine = centro della cornice.
import { traceContours, padMask, simplifyClosed } from './trace.js?v=3';

export const OUTLINE = [[-60.85,-46.25],[-60.801,-46.802],[-60.76,-47.271],[-60.616,-47.806],[-60.493,-48.261],[-60.258,-48.763],[-60.058,-49.189],[-59.739,-49.642],[-59.467,-50.027],[-59.074,-50.417],[-58.739,-50.749],[-58.284,-51.064],[-57.897,-51.333],[-57.623,-51.464],[-57.391,-51.576],[-57.146,-51.656],[-56.857,-51.749],[-56.304,-51.847],[-55.316,-51.947],[-53.493,-52.127],[-52.423,-52.225],[-50.517,-52.385],[-49.363,-52.48],[-48.122,-52.572],[-44.207,-52.84],[-42.878,-52.929],[-41.458,-53.015],[-39.521,-53.126],[-38.009,-53.208],[-36.133,-53.304],[-34.53,-53.384],[-32.715,-53.469],[-31.026,-53.546],[-29.156,-53.627],[-27.385,-53.7],[-25.465,-53.777],[-23.617,-53.849],[-21.664,-53.922],[-19.744,-53.991],[-15.81,-54.126],[-13.821,-54.192],[-11.875,-54.254],[-9.823,-54.318],[-7.915,-54.375],[-5.804,-54.437],[-3.95,-54.491],[-1.781,-54.551],[-0.0,-54.6],[1.781,-54.551],[3.95,-54.491],[5.804,-54.437],[7.915,-54.375],[9.823,-54.318],[11.875,-54.254],[13.821,-54.192],[15.81,-54.126],[19.744,-53.991],[21.664,-53.922],[23.617,-53.849],[25.465,-53.777],[27.385,-53.7],[29.156,-53.627],[31.026,-53.546],[32.715,-53.469],[34.53,-53.384],[36.133,-53.304],[38.009,-53.208],[39.521,-53.126],[41.458,-53.015],[42.878,-52.929],[44.207,-52.84],[48.122,-52.572],[49.363,-52.48],[50.517,-52.385],[52.423,-52.225],[53.493,-52.127],[55.316,-51.947],[56.304,-51.847],[56.857,-51.749],[57.102,-51.67],[57.391,-51.576],[57.897,-51.333],[58.352,-51.017],[58.739,-50.749],[59.133,-50.359],[59.467,-50.027],[59.787,-49.574],[60.058,-49.189],[60.293,-48.687],[60.493,-48.261],[60.638,-47.726],[60.76,-47.271],[60.809,-46.719],[60.85,-46.25],[60.85,51.75],[60.798,52.149],[60.753,52.488],[60.468,53.175],[60.015,53.765],[59.425,54.218],[59.053,54.372],[58.738,54.503],[58.339,54.555],[58.0,54.6],[-58.0,54.6],[-58.399,54.547],[-58.738,54.503],[-59.425,54.218],[-60.015,53.765],[-60.468,53.175],[-60.622,52.803],[-60.753,52.488],[-60.805,52.089],[-60.85,51.75]];
// finestra della cornice, uguale a quella nella scocca
export const WIN = { x0: -38.5, x1: 38.5, y0: -28.45, y1: 41.35 };
WIN.w = WIN.x1 - WIN.x0; WIN.h = WIN.y1 - WIN.y0; WIN.cx = 0; WIN.cy = (WIN.y0 + WIN.y1) / 2;
export const FRAME = { T: 5.55, magnetD: 8.1, magnetZ: 0.2, magnetH: 2.1, magnets: [[-50, -41.25], [50, -41.25], [-50, 46.75], [50, 46.75]] };
export const POCKET = 8;       // profondità della sede nella scocca = piastrina 2 + cornice 6
export const SEAT = { x: 0, y: 53.87, z: -0.75 }; // dove poggia il centro della mascherina, nelle coordinate della scocca
export const PLATE = { w: 86, h: 77, T: 2 }; // misure ricavate dalle foto (la piastrina non è nel 3MF)
export const RIM = { h: 1.6, wall: 1.2, gap: 0.2 }; // bordo di centraggio
export const TEXT_AREA = { cx: 0, cy: -40.5, w: 84, h: 13 };

// ---- maschera -> contorni
const EPS = 0.12; // smusso (in pixel) dove due pixel si toccano solo di spigolo: evita spigoli non-manifold

// contorni esatti dei pixel; i pixel neri che si toccano in diagonale restano uniti
export function pixelContours(f, W, H) {
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && f[y * W + x] >= 128;
  const out = new Map(); // vertice -> direzioni dei lati uscenti (nero sempre a destra, y in basso)
  const S = W + 1;
  const add = (x, y, dx, dy) => { const k = y * S + x, l = out.get(k); if (l) l.push([dx, dy]); else out.set(k, [[dx, dy]]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(x, y, 1, 0);
    if (!on(x + 1, y)) add(x + 1, y, 0, 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, -1, 0);
    if (!on(x - 1, y)) add(x, y + 1, 0, -1);
  }
  const res = [];
  for (const [k0, l0] of out) while (l0.length) {
    let d = l0.pop(), x = k0 % S, y = (k0 - x) / S;
    const poly = [], first = d;
    for (;;) {
      x += d[0]; y += d[1];
      const k = y * S + x, l = out.get(k);
      const left = [d[1], -d[0]];
      let n;
      if (k === k0 && !l.length) n = first; // giro chiuso
      else {
        const amb = l.length > 1 || (k === k0 && l.length && isAmb(on, x, y));
        const i = amb ? l.findIndex((q) => q[0] === left[0] && q[1] === left[1]) : 0;
        if (i < 0) n = first; else n = l.splice(i, 1)[0];
      }
      if (n[0] !== d[0] || n[1] !== d[1]) {
        if (isAmb(on, x, y)) poly.push([x - d[0] * EPS, y - d[1] * EPS], [x + n[0] * EPS, y + n[1] * EPS]);
        else poly.push([x, y]);
      }
      if (n === first) break;
      d = n;
    }
    if (poly.length >= 3) res.push(poly);
  }
  return res;
}
function isAmb(on, x, y) {
  const a = on(x - 1, y - 1), b = on(x, y - 1), c = on(x - 1, y), d = on(x, y);
  return a === d && b === c && a !== b;
}

export function smoothContours(f, W, H, tol = 0.3) {
  const p = padMask(f, W, H);
  return traceContours(p.field, p.w, p.h, 128).map((c) => simplifyClosed(c, tol).map(([x, y]) => [x - 0.5, y - 0.5])).filter((c) => c.length >= 3);
}

// mask: { f, W, H, smooth }; area: rettangolo in mm in cui sta. Ritorna una CrossSection, o null se è vuota.
function maskSection(M, mask, area) {
  const { f, W, H, smooth } = mask;
  const c = smooth ? smoothContours(f, W, H) : pixelContours(f, W, H);
  if (!c.length) return null;
  const sx = area.w / W, sy = area.h / H;
  const polys = c.map((q) => q.map(([x, y]) => [area.cx - area.w / 2 + x * sx, area.cy + area.h / 2 - y * sy]));
  return new M.CrossSection(polys, 'EvenOdd');
}

const flipZ = (m, T) => m.rotate([0, 180, 0]).translate([0, 0, T]); // faccia davanti verso il piatto

// Piastrina: { white, black } (Manifold, black può mancare). mask copre la finestra.
// mode 'filo' | 'rilievo'; faceDown: stampata col disegno contro il piatto (solo a filo).
export function buildPlate(M, mask, { w = PLATE.w, h = PLATE.h, T = PLATE.T, depth = 0.6, mode = 'filo', faceDown = false, rim = false } = {}) {
  let base = M.CrossSection.square([w, h], true).extrude(T);
  if (rim) { // cornicetta sul retro che entra nella finestra della scocca e tiene centrato lo schermo
    const o = [WIN.w - 2 * RIM.gap, WIN.h - 2 * RIM.gap], i = o.map((v) => v - 2 * RIM.wall);
    base = base.add(M.CrossSection.square(o, true).subtract(M.CrossSection.square(i, true)).extrude(RIM.h + 0.2).translate([0, 0, -RIM.h]));
  }
  const cs = maskSection(M, mask, { cx: 0, cy: 0, w: WIN.w, h: WIN.h });
  let white = base, black = null;
  if (cs && !cs.isEmpty()) {
    if (mode === 'rilievo') black = cs.extrude(depth).translate([0, 0, T]);
    else {
      black = cs.extrude(depth).translate([0, 0, T - depth]);
      white = base.subtract(cs.extrude(depth + 1).translate([0, 0, T - depth]));
    }
  }
  if (faceDown && mode === 'filo') { white = flipZ(white, T); black = black && flipZ(black, T); }
  return { white, black };
}

// Mascherina completa in un pezzo: cornice con le sedi dei magneti fino al fondo della sede, schermo bianco
// incastonato e centrato sulla finestra. Origine = centro della cornice, davanti in su.
export function buildMask(M, mask, textMask, { T = PLATE.T, depth = 0.6, mode = 'filo' } = {}) {
  const p = buildPlate(M, mask, { T, depth, mode });
  const f = buildFrame(M, textMask, { H: T + FRAME.T });
  const seat = M.CrossSection.square([PLATE.w, PLATE.h], true).translate([WIN.cx, WIN.cy]).extrude(T);
  const mv = (m) => m && m.translate([WIN.cx, WIN.cy, 0]);
  return { white: mv(p.white), black: mv(p.black), body: f.body.subtract(seat), text: f.text };
}

// Cornice: profilo, finestra e sedi dei magneti del modello originale; scritta a filo facoltativa.
export function buildFrame(M, textMask, { depth = 0.6, H: T = FRAME.T } = {}) {
  const { magnetD, magnetH, magnetZ, magnets } = FRAME;
  const win = M.CrossSection.square([WIN.w, WIN.h], true).translate([WIN.cx, WIN.cy]);
  let body = new M.CrossSection([OUTLINE], 'NonZero').subtract(win).extrude(T);
  for (const [x, y] of magnets) body = body.subtract(M.Manifold.cylinder(magnetH, magnetD / 2, magnetD / 2, 56).translate([x, y, magnetZ]));
  let text = null;
  if (textMask) {
    const cs = maskSection(M, textMask, TEXT_AREA);
    if (cs && !cs.isEmpty()) {
      text = cs.extrude(depth).translate([0, 0, T - depth]);
      body = body.subtract(cs.extrude(depth + 1).translate([0, 0, T - depth]));
    }
  }
  return { body, text };
}

// ---- controlli di stampabilità sulla maschera
// pixel isolati (nessun vicino dello stesso colore sui 4 lati)
export function lonely(f, W, H) {
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = f[y * W + x] >= 128;
    const s = (a, b) => a >= 0 && b >= 0 && a < W && b < H && (f[b * W + a] >= 128) === v;
    if (!s(x - 1, y) && !s(x + 1, y) && !s(x, y - 1) && !s(x, y + 1)) n++;
  }
  return n;
}
// frazione di nero che sparisce togliendo i tratti più stretti di 2r+1 pixel
export function thinShare(f, W, H, r) {
  let a = Uint8Array.from(f, (v) => (v >= 128 ? 1 : 0));
  const tot = a.reduce((s, v) => s + v, 0);
  if (!tot) return 0;
  const pass = (src, er) => {
    const run = (s, dx) => {
      const o = new Uint8Array(s.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let v = er ? 1 : 0;
        for (let k = -r; k <= r; k++) {
          const xx = dx ? x + k : x, yy = dx ? y : y + k;
          const q = xx < 0 || yy < 0 || xx >= W || yy >= H ? (er ? 1 : 0) : s[yy * W + xx];
          if (er ? !q : q) { v = er ? 0 : 1; break; }
        }
        o[y * W + x] = v;
      }
      return o;
    };
    return run(run(src, true), false);
  };
  const b = pass(pass(a, true), false);
  return 1 - b.reduce((s, v) => s + v, 0) / tot;
}
