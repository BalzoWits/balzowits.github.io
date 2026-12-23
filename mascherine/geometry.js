// Geometria delle mascherine. Modulo puro: gira nel browser e in node, riceve manifold già pronto.
// Misure in mm, prese da GameboyLamp_2.3mf (Faceplate.stl e Face.stl); origine = centro della cornice.
import { traceContours, padMask, simplifyClosed, simplifyOpen } from './trace.js?v=8';

export const OUTLINE = [[-60.85,-46.25],[-60.801,-46.802],[-60.76,-47.271],[-60.616,-47.806],[-60.493,-48.261],[-60.258,-48.763],[-60.058,-49.189],[-59.739,-49.642],[-59.467,-50.027],[-59.074,-50.417],[-58.739,-50.749],[-58.284,-51.064],[-57.897,-51.333],[-57.623,-51.464],[-57.391,-51.576],[-57.146,-51.656],[-56.857,-51.749],[-56.304,-51.847],[-55.316,-51.947],[-53.493,-52.127],[-52.423,-52.225],[-50.517,-52.385],[-49.363,-52.48],[-48.122,-52.572],[-44.207,-52.84],[-42.878,-52.929],[-41.458,-53.015],[-39.521,-53.126],[-38.009,-53.208],[-36.133,-53.304],[-34.53,-53.384],[-32.715,-53.469],[-31.026,-53.546],[-29.156,-53.627],[-27.385,-53.7],[-25.465,-53.777],[-23.617,-53.849],[-21.664,-53.922],[-19.744,-53.991],[-15.81,-54.126],[-13.821,-54.192],[-11.875,-54.254],[-9.823,-54.318],[-7.915,-54.375],[-5.804,-54.437],[-3.95,-54.491],[-1.781,-54.551],[-0.0,-54.6],[1.781,-54.551],[3.95,-54.491],[5.804,-54.437],[7.915,-54.375],[9.823,-54.318],[11.875,-54.254],[13.821,-54.192],[15.81,-54.126],[19.744,-53.991],[21.664,-53.922],[23.617,-53.849],[25.465,-53.777],[27.385,-53.7],[29.156,-53.627],[31.026,-53.546],[32.715,-53.469],[34.53,-53.384],[36.133,-53.304],[38.009,-53.208],[39.521,-53.126],[41.458,-53.015],[42.878,-52.929],[44.207,-52.84],[48.122,-52.572],[49.363,-52.48],[50.517,-52.385],[52.423,-52.225],[53.493,-52.127],[55.316,-51.947],[56.304,-51.847],[56.857,-51.749],[57.102,-51.67],[57.391,-51.576],[57.897,-51.333],[58.352,-51.017],[58.739,-50.749],[59.133,-50.359],[59.467,-50.027],[59.787,-49.574],[60.058,-49.189],[60.293,-48.687],[60.493,-48.261],[60.638,-47.726],[60.76,-47.271],[60.809,-46.719],[60.85,-46.25],[60.85,51.75],[60.798,52.149],[60.753,52.488],[60.468,53.175],[60.015,53.765],[59.425,54.218],[59.053,54.372],[58.738,54.503],[58.339,54.555],[58.0,54.6],[-58.0,54.6],[-58.399,54.547],[-58.738,54.503],[-59.425,54.218],[-60.015,53.765],[-60.468,53.175],[-60.622,52.803],[-60.753,52.488],[-60.805,52.089],[-60.85,51.75]];
// finestra della cornice, uguale a quella nella scocca
export const WIN = { x0: -38.5, x1: 38.5, y0: -28.45, y1: 41.35 };
WIN.w = WIN.x1 - WIN.x0; WIN.h = WIN.y1 - WIN.y0; WIN.cx = 0; WIN.cy = (WIN.y0 + WIN.y1) / 2;
export const FRAME = { T: 5.55, magnetD: 8.1, magnetZ: 0.2, magnetH: 2.1, magnets: [[-50, -41.25], [50, -41.25], [-50, 46.75], [50, 46.75]] };
export const POCKET = 8;       // profondità della sede nella scocca
export const SEAT = { x: 0, y: 53.87, z: -0.75 }; // dove poggia il centro della mascherina, nelle coordinate della scocca
export const PLATE = { w: 86, h: 77.6, T: 0.6, r: 1 }; // misurata su PokemonYellowFaceplate_1_1.3mf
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

// Schermo, uguale all'originale: lastra da 0,6 mm con gli angoli tondi, nero e bianco passanti per tutto lo
// spessore (così la luce passa), già girata per la stampa: davanti sul piatto, quindi specchiata.
// Ritorna { white, black } (Manifold, black può mancare). mask copre la finestra.
export function buildPlate(M, mask) {
  const { w, h, T, r } = PLATE;
  const base = M.CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, 'Round', 2, 88);
  const cs = maskSection(M, mask, { cx: 0, cy: 0, w: WIN.w, h: WIN.h });
  if (!cs || cs.isEmpty()) return { white: base.extrude(T), black: null };
  const ink = cs.mirror([1, 0]), rest = base.subtract(ink);
  return { white: rest.extrude(T), black: ink.extrude(T) };
}

// ---- più colori
// Contorni condivisi per la grana liscia: ogni confine tra due colori si leviga una volta sola, quindi i pezzi
// combaciano senza fessure. Ritorna Map etichetta -> poligoni (da riempire con EvenOdd).
export function sharedContours(labels, W, H) {
  const f = labels.slice(), S = W + 1, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : f[y * W + x]);
  // due pixel uguali che si toccano solo di spigolo: si uniscono, altrimenti lo spigolo non è manifold
  for (let pass = 0, hit = true; hit && pass < 20; pass++) {
    hit = false;
    for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
      const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x - 1, y), d = at(x, y);
      if (a === d && a !== b && a !== c) { f[(y - 1) * W + x] = a; hit = true; } else if (b === c && b !== a && b !== d) { f[(y - 1) * W + x - 1] = b; hit = true; }
    }
  }
  // lati: orizzontale h(x,y) = (x,y)-(x+1,y), verticale v(x,y) = (x,y)-(x,y+1)
  const isH = (x, y) => x >= 0 && x < W && at(x, y - 1) !== at(x, y), isV = (x, y) => y >= 0 && y < H && at(x - 1, y) !== at(x, y);
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const has = (x, y, d) => (d === 0 ? isH(x, y) : d === 2 ? isH(x - 1, y) : d === 1 ? isV(x, y) : isV(x, y - 1));
  const key = (x, y, d) => (d === 0 ? 2 * (y * S + x) : d === 2 ? 2 * (y * S + x - 1) : d === 1 ? 2 * (y * S + x) + 1 : 2 * ((y - 1) * S + x) + 1);
  const deg = (x, y) => has(x, y, 0) + has(x, y, 1) + has(x, y, 2) + has(x, y, 3);
  const used = new Uint8Array(2 * S * (H + 1)), arcs = [];
  const walk = (x0, y0, d0) => {
    let x = x0, y = y0, d = d0; const p = [[x, y]];
    // etichette ai due lati guardando avanti (y in basso): destra e sinistra
    const side = (r) => { const [dx, dy] = D[d0], X = x0 + (dx > 0 || (dy && (dy > 0) !== r) ? 0 : -1), Y = y0 + (dy > 0 || (dx && (dx > 0) === r) ? 0 : -1); return at(X, Y); };
    const R = side(true), L = side(false);
    for (;;) {
      used[key(x, y, d)] = 1; x += D[d][0]; y += D[d][1]; p.push([x, y]);
      if ((x === x0 && y === y0) || deg(x, y) !== 2) break;
      d = [0, 1, 2, 3].find((q) => q !== (d + 2) % 4 && has(x, y, q));
    }
    arcs.push({ R, L, p: level(p, W, H), closed: x === x0 && y === y0 });
  };
  const each = (fn) => { for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) fn(x, y); };
  each((x, y) => { if (deg(x, y) > 2) for (let d = 0; d < 4; d++) if (has(x, y, d) && !used[key(x, y, d)]) walk(x, y, d); });
  each((x, y) => { for (let d = 0; d < 2; d++) if (has(x, y, d) && !used[key(x, y, d)]) walk(x, y, d); });
  const by = new Map(), add = (k, p) => { if (k < 0) return; if (!by.has(k)) by.set(k, []); by.get(k).push(p); };
  for (const a of arcs) { add(a.R, a.p); add(a.L, a.p.slice().reverse()); }
  const out = new Map(), id = (q) => q[0] * 1e5 + q[1];
  for (const [k, list] of by) { // incatena gli archi per estremi: ogni arco entra ed esce una volta
    const from = new Map(), polys = []; list.forEach((p) => { const i = id(p[0]); if (!from.has(i)) from.set(i, []); from.get(i).push(p); });
    for (const l0 of from.values()) while (l0.length) {
      const first = l0.pop(), poly = first.slice(0, -1), start = id(first[0]); let end = id(first[first.length - 1]);
      while (end !== start) { const n = from.get(end).pop(); for (let i = 0; i < n.length - 1; i++) poly.push(n[i]); end = id(n[n.length - 1]); }
      if (poly.length >= 3) polys.push(poly);
    }
    out.set(k, polys);
  }
  return out;
}
// leviga una scalinata di pixel tenendo fermi gli estremi; ciò che sta sul bordo della finestra resta sul bordo
function level(p, W, H) {
  const edge = ([x, y]) => x === 0 || y === 0 || x === W || y === H, n = p.length; if (n < 4) return p;
  let q = p;
  for (let it = 0; it < 3; it++) q = q.map((c, i) => (i === 0 || i === n - 1 || edge(p[i]) ? c : [(q[i - 1][0] + 2 * c[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * c[1] + q[i + 1][1]) / 4]));
  if (q[0][0] === q[n - 1][0] && q[0][1] === q[n - 1][1]) { const s = simplifyClosed(q.slice(0, -1), 0.15); return [...s, s[0]]; }
  return simplifyOpen(q, 0.15);
}

// Come buildPlate, ma mask.f contiene il numero del filamento di ogni pixel. mask.bg = filamento di fondo, che
// fa anche il margine sotto la cornice. Ritorna { numero: Manifold }, pezzi affiancati spessi quanto la lastra.
export function buildColors(M, mask) {
  const { w, h, T, r } = PLATE, { f, W, H, smooth, bg } = mask, sx = WIN.w / W, sy = WIN.h / H;
  const mm = ([x, y]) => [WIN.w / 2 - x * sx, WIN.h / 2 - y * sy]; // x al contrario = specchiato
  let rest = M.CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, 'Round', 2, 88);
  const ids = [...new Set(f)].filter((k) => k !== bg).sort((a, b) => a - b), C = smooth ? sharedContours(f, W, H) : null, out = {};
  // dove due pixel uguali si toccano solo di spigolo, un ponticello li unisce e gli altri colori si scansano:
  // ogni spigolo conteso ha un solo padrone
  const own = new Map(); // filamento -> ponticelli
  if (!smooth) for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
    const a = f[(y - 1) * W + x - 1], b = f[(y - 1) * W + x], c = f[y * W + x - 1], d = f[y * W + x];
    const p = a === d && a !== b && a !== c, q = b === c && b !== a && b !== d; if (!p && !q) continue;
    const k = p && q ? (a === bg ? b : b === bg ? a : Math.min(a, b)) : p ? a : b;
    if (!own.has(k)) own.set(k, []);
    own.get(k).push([[x - EPS, y], [x, y - EPS], [x + EPS, y], [x, y + EPS]].map(mm));
  }
  for (const k of ids) {
    const c = smooth ? C.get(k) : pixelContours(Uint8Array.from(f, (v) => (v === k ? 255 : 0)), W, H);
    if (!c || !c.length) continue;
    let cs = new M.CrossSection(c.map((q) => q.map(mm)), 'EvenOdd'); 
    const others = [...own].flatMap(([j, l]) => (j === k ? [] : l)); if (others.length) cs = cs.subtract(new M.CrossSection(others, 'EvenOdd'));
    // si ritaglia da ciò che resta: niente sovrapposizioni, e il fondo prende il resto
    const part = cs.intersect(rest); if (part.isEmpty()) continue;
    rest = rest.subtract(cs); out[k] = part.extrude(T);
  }
  if (!rest.isEmpty()) out[bg] = rest.extrude(T);
  return out;
}

// Cornice: profilo, finestra e sedi dei magneti del modello originale; scritta a filo facoltativa.
export function buildFrame(M, textMask, { depth = 0.6 } = {}) {
  const { T, magnetD, magnetH, magnetZ, magnets } = FRAME;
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
export function lonely(f, W, H, colors = false) {
  let n = 0; const val = colors ? (i) => f[i] : (i) => f[i] >= 128;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = val(y * W + x), s = (a, b) => a >= 0 && b >= 0 && a < W && b < H && val(b * W + a) === v;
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
