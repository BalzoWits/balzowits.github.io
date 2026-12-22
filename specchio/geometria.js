// Geometria della scritta: dal testo alle lettere e alla mascherina con gli incavi. Misure in mm.
// Modulo puro (pagina e node). Riferimento: la mascherina del modello, centrata sull'origine,
// spessore da z=-1.5 a 1.05; fondo degli incavi a -0.5; le lettere (1.55) arrivano a filo.

export const Z = { back: -1.5, floor: -0.5, top: 1.05, island: 1.5, letter: 1.55 };
export const AREA = { cy: -40.65, w: 108, y0: -50.8, y1: -30 }; // zona libera sotto lo specchio
export const DEFAULTS = {
  text1: 'CIAO', text2: 'MONDO', style1: 0, style2: 1, join1: false, join2: true,
  size: 100, gap: 0, twoLines: false, clearance: 0.15,
};
const JOIN = -0.45, APART = 0.75, WORD = 1.7, WORDS = 1.9; // distanze a scala 1

const toPolys = (flat) => flat.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; });
const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };

// profilo sinistro e destro del glifo, a fasce di 0,1 mm, allargato in verticale (r) così due
// lettere che si sfiorano in diagonale non finiscono attaccate
const NY = 130, Y0 = -6.5, DY = 0.1;
function profile(polys, r = 0.5) {
  const L = new Float64Array(NY).fill(1e9), R = new Float64Array(NY).fill(-1e9);
  for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i], n = Math.max(1, Math.ceil(Math.abs(by - ay) / (DY / 2)));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, y = Math.round((ay + ((by - ay) * k) / n - Y0) / DY);
      if (y < 0 || y >= NY) continue;
      if (x < L[y]) L[y] = x; if (x > R[y]) R[y] = x;
    }
  }
  const m = Math.round(r / DY), l2 = L.slice(), r2 = R.slice();
  for (let y = 0; y < NY; y++) for (let k = Math.max(0, y - m); k <= Math.min(NY - 1, y + m); k++) { l2[y] = Math.min(l2[y], L[k]); r2[y] = Math.max(r2[y], R[k]); }
  return { l: l2, r: r2 };
}

const cache = new Map();
function glyph(font, style, ch) {
  const k = style + ch;
  if (!cache.has(k)) {
    const flat = font.stili[style][ch];
    if (!flat) return null;
    const polys = toPolys(flat);
    const xs = polys.flat().map((q) => q[0]);
    cache.set(k, { ch, polys, x0: Math.min(...xs), x1: Math.max(...xs), tight: profile(polys, 0.15), wide: profile(polys, 0.6) });
  }
  return cache.get(k);
}

// una parola -> [{ g, x }] a scala 1, con x crescente da 0
function layoutWord(font, text, style, join, gap, missing) {
  const out = [];
  let prev = null, space = 0, oCount = 0;
  for (let ch of text.toLocaleUpperCase('it').replace(/[’`´]/g, "'").replace(/[❤♡]\uFE0F?/g, '♥')) {
    if (/\s/.test(ch)) { if (prev) space += WORD; continue; }
    if (style === 1 && ch === 'O') ch = oCount++ % 2 ? 'o' : 'O'; // le due O diverse dell'originale
    const g = glyph(font, style, ch);
    if (!g) { missing.add(ch); continue; }
    let x = -g.x0;
    if (prev) {
      const j = join && !space;
      const a = j ? prev.g.tight.r : prev.g.wide.r, b = j ? g.tight.l : g.wide.l;
      let d = -1e9;
      for (let y = 0; y < NY; y++) if (a[y] > -1e8 && b[y] < 1e8) d = Math.max(d, a[y] - b[y]);
      const w = prev.g.x1 - g.x0; // accostate per ingombro
      d = Math.max(d, w - 0.3 * Math.min(prev.g.x1 - prev.g.x0, g.x1 - g.x0)); // LT, L' ...: non troppo sotto
      x = prev.x + d + (j ? JOIN : APART) + gap + space;
    }
    prev = { g, x }; space = 0;
    out.push(prev);
  }
  return out;
}

const ext = (run) => [Math.min(...run.map((q) => q.x + q.g.x0)), Math.max(...run.map((q) => q.x + q.g.x1))];

// Ritorna { recess, islands, words:[{ pieces:[{ name, letters:[{ch, cs}] }] }], scale, warnings, missing }
export function buildText(wasm, font, params) {
  const { CrossSection } = wasm;
  const p = { ...DEFAULTS, ...params };
  const missing = new Set(), warnings = [];
  const runs = [
    layoutWord(font, p.text1, p.style1, p.join1, p.gap, missing),
    layoutWord(font, p.text2, p.style2, p.join2, p.gap, missing),
  ];
  const act = runs.map((r, i) => ({ r, i })).filter((q) => q.r.length);
  if (!act.length) return { words: [], recess: null, islands: null, scale: 1, width: 0, warnings, missing };
  const two = p.twoLines && act.length === 2;
  // posizioni a scala 1: su una riga le parole si seguono, su due righe si centrano
  let total = 0;
  const pos = [];
  for (const q of act) {
    const [a, b] = ext(q.r);
    if (two) { pos.push(-(a + b) / 2); total = Math.max(total, b - a); } else { pos.push(total - a); total += b - a + WORDS; }
  }
  if (!two) { total -= WORDS; for (let i = 0; i < pos.length; i++) pos[i] -= total / 2; }
  // altezza vera (accenti e code compresi) per stare tra lo specchio e il bordo
  const span = (q) => { let lo = 1e9, hi = -1e9; for (const c of q.r) for (const r of c.g.polys) for (const [, y] of r) { lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
  const sp = act.map(span);
  const LINE = 1.2;
  const h = two ? sp[0][1] - sp[0][0] + sp[1][1] - sp[1][0] + LINE : Math.max(...sp.map((s) => s[1])) - Math.min(...sp.map((s) => s[0]));
  const want = p.size / 100, max = Math.min(AREA.w / total, (AREA.y1 - AREA.y0) / h);
  const s = Math.min(want, max);
  if (s < want - 1e-3) warnings.push(`Scritta ridotta al ${Math.round(s * 100)}% per stare nella mascherina.`);
  if (s < 0.62) warnings.push('Le lettere sono molto piccole: i tratti scendono sotto 0,8 mm e si stampano male. Accorcia il testo o mettilo su due righe.');
  // centro verticale: come l'originale, spostato solo se serve per non uscire dalla zona libera
  let ys;
  if (two) {
    const mid = (AREA.y0 + AREA.y1) / 2, topE = mid + (h * s) / 2;
    ys = [topE - sp[0][1] * s, mid - (h * s) / 2 - sp[1][0] * s];
  } else {
    const lo = Math.min(...sp.map((q) => q[0])) * s, hi = Math.max(...sp.map((q) => q[1])) * s;
    const y = Math.min(Math.max(AREA.cy, AREA.y0 - lo), AREA.y1 - hi);
    ys = act.map(() => y);
  }

  const words = [], all = [], holes = [];
  const c = Math.max(0, p.clearance);
  act.forEach((q, wi) => {
    const letters = q.r.map(({ g, x }) => {
      const tr = (r) => r.map(([px, py]) => [(px + x + pos[wi]) * s, py * s + ys[wi]]);
      const polys = g.polys.map(tr);
      for (const r of polys) if (area(r) < 0) holes.push(r.slice().reverse());
      return { ch: g.ch === 'o' ? 'O' : g.ch, cs: new CrossSection(polys, 'EvenOdd') };
    });
    // lettere che si toccano: stesso pezzo, ogni lettera ne è una parte (senza sovrapposizioni)
    let pieces = [], done = null;
    letters.forEach((l, n) => {
      all.push(l.cs);
      const hit = pieces.filter((k) => k.letters.some((o) => o.full.intersect(l.cs).area() > 0.02));
      const it = { n, ch: l.ch, full: l.cs, cs: done ? l.cs.subtract(done) : l.cs };
      done = done ? done.add(l.cs) : l.cs;
      if (hit.length) {
        pieces = pieces.filter((k) => !hit.includes(k));
        pieces.push({ letters: [...hit.flatMap((k) => k.letters), it].sort((a, b) => a.n - b.n) });
      } else pieces.push({ letters: [it] });
    });
    pieces.sort((a, b) => a.letters[0].n - b.letters[0].n);
    for (const pc of pieces) pc.name = pc.letters.map((l) => l.ch).join('');
    words.push({ index: q.i, pieces });
  });
  const solid = CrossSection.union(all);
  let recess = c > 0 ? solid.offset(c, 'Round', 2, 24) : solid;
  // resti di mascherina chiusi tra le lettere e troppo piccoli per stamparsi: si tolgono
  const small = (k) => k.offset(-0.18, 'Round', 2, 16).isEmpty();
  for (const r of recess.toPolygons()) {
    if (area(r) >= 0) continue;
    const k = new CrossSection([r.slice().reverse()], 'NonZero');
    if (small(k)) recess = recess.add(k.offset(0.01, 'Miter', 2, 0));
  }
  // isolotti: l'interno di A, B, O... resta pieno e sporge come nell'originale
  let islands = null;
  if (holes.length) {
    const isl = CrossSection.union(holes.map((r) => new CrossSection([r], 'NonZero'))).subtract(recess).decompose().filter((k) => !small(k));
    if (isl.length) islands = CrossSection.union(isl);
  }
  return { words, recess, islands, scale: s, width: total * s, warnings, missing };
}

export function blankPlate(wasm, data) {
  const { Manifold, Mesh } = wasm;
  return new Manifold(new Mesh({ numProp: 3, vertProperties: new Float32Array(data.v), triVerts: new Uint32Array(data.t) }));
}

export function buildPlate(blank, txt) {
  if (!txt.recess) return blank;
  let m = blank.subtract(txt.recess.extrude(3).translate([0, 0, Z.floor]));
  if (txt.islands) m = m.add(txt.islands.extrude(Z.island - Z.floor + 0.2).translate([0, 0, Z.floor - 0.2]));
  return m;
}
// solido di una lettera (o parte di un pezzo), appoggiato su z = 0
export const letterSolid = (cs) => cs.extrude(Z.letter);
