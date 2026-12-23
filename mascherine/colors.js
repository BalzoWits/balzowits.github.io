// Colori: dalla foto alla tavolozza di filamenti, e da ogni pixel al filamento più vicino. Modulo puro.
// Le distanze si misurano in OKLab, dove numeri vicini vogliono dire colori che sembrano vicini.

export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const rgbHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lin = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export function oklab([r, g, b]) {
  const R = lin[r | 0], G = lin[g | 0], B = lin[b | 0];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// per raggruppare conta più la tinta della luminosità: il lato in ombra di una palla gialla resta giallo
const tint = (a, b) => Math.hypot(0.6 * (a[0] - b[0]), 1.5 * (a[1] - b[1]), 1.5 * (a[2] - b[2]));
const labHex = (h) => oklab(hexRgb(h));

export const BLACK = '#141416', WHITE = '#ffffff';
// colori di scorta quando l'immagine ne usa meno del limite (o non c'è): servono per disegnare
export const SPARE = ['#d92b2b', '#f5c400', '#1f62d1', '#2f9e44', '#f07c1b', '#8a4fc9', '#f08fb0', '#7a4a2b', '#33b5d6', '#8d9096', '#a5d64c', '#e8c9a0', '#0f3d6e', '#b01657'];
const NAMES = { Nero: '#141416', Bianco: '#ffffff', Grigio: '#8d9096', Rosso: '#d92b2b', Arancione: '#f07c1b', Giallo: '#f5c400', Verde: '#2f9e44', Azzurro: '#5bbbe6', Blu: '#1f4fc0', Viola: '#8a4fc9', Rosa: '#f08fb0', Marrone: '#7a4a2b', Beige: '#e8d0a8' };
export function colorName(hex) { const c = labHex(hex); let b = 9, n = ''; for (const k in NAMES) { const d = dist(c, labHex(NAMES[k])); if (d < b) { b = d; n = k; } } return n; }

export const LIMIT = { min: 2, max: 16, def: 4 };

// samples: Uint8 RGBA dei pixel delle immagini. Ritorna al massimo `limit` voci { src, col }:
// 0 = nero (o il più scuro se il nero non serve), 1 = bianco, poi i colori trovati e quelli di scorta.
// src = colore nell'immagine (null = di scorta: i pixel non ci finiscono), col = colore del filamento.
export function makePalette(samples, limit, { needBlack = false, old = [] } = {}) {
  const bins = new Map(); let tot = 0;
  for (let i = 0; i < samples.length; i += 4) {
    if (samples[i + 3] < 128) continue;
    const k = (samples[i] >> 4) << 8 | (samples[i + 1] >> 4) << 4 | samples[i + 2] >> 4; let b = bins.get(k);
    if (!b) bins.set(k, b = { n: 0, c: [0, 0, 0] });
    b.n++; tot++; for (let j = 0; j < 3; j++) b.c[j] += samples[i + j];
  }
  const B = [...bins.values()].map((b) => { const c = b.c.map((v) => v / b.n); return { n: b.n, c, lab: oklab(c) }; });
  const dark = B.reduce((s, b) => s + (b.lab[0] < 0.32 && Math.hypot(b.lab[1], b.lab[2]) < 0.05 ? b.n : 0), 0);
  const black = needBlack || !tot || dark > tot * 0.003, fixed = black ? [WHITE, BLACK] : [WHITE];
  const C = fixed.map((h) => ({ lab: labHex(h), hex: h }));
  const near = (lab) => { let b = 9, j = 0; for (let i = 0; i < C.length; i++) { const d = tint(lab, C[i].lab); if (d < b) { b = d; j = i; } } return [j, b]; };
  // un colore alla volta: quello che toglie più errore a tutta l'immagine
  const free = limit - fixed.length, cand = [...B].sort((a, b) => b.n - a.n).slice(0, 500);
  let first0 = 0;
  for (let k = 0; k < free; k++) {
    const D = B.map((b) => near(b.lab)[1] ** 2), err = B.reduce((q, b, i) => q + b.n * D[i], 0); if (!k) first0 = err;
    let best = first0 * 0.004, pick = null;
    for (const c of cand) { if (near(c.lab)[1] < 0.06) continue; let g = 0; for (let i = 0; i < B.length; i++) { const e = D[i] - tint(B[i].lab, c.lab) ** 2; if (e > 0) g += B[i].n * e; } if (g > best) { best = g; pick = c; } }
    if (!pick) break;
    C.push({ lab: pick.lab, c: pick.c });
  }
  for (let it = 0; it < 12; it++) {
    const g = C.map(() => []); for (const b of B) g[near(b.lab)[0]].push(b);
    for (let i = fixed.length; i < C.length; i++) {
      if (!g[i].length) continue;
      // media attorno alla tinta più presente e viva: ombre e sfumature dei bordi non sporcano il colore
      const vivid = (b) => b.n * (0.02 + Math.hypot(b.lab[1], b.lab[2])) * b.lab[0] ** 2, top = g[i].reduce((a, b) => (vivid(b) > vivid(a) ? b : a)), q = g[i].filter((b) => dist(b.lab, top.lab) < 0.1), n = q.reduce((s, b) => s + b.n, 0);
      C[i].c = [0, 1, 2].map((j) => q.reduce((s, b) => s + b.c[j] * b.n, 0) / n); C[i].lab = oklab(C[i].c); C[i].n = g[i].reduce((s, b) => s + b.n, 0);
    }
  }
  const found = C.slice(fixed.length).map((c) => ({ src: rgbHex(c.c), col: rgbHex(c.c), n: c.n || 0 })).sort((a, b) => b.n - a.n);
  let first = { src: BLACK, col: BLACK };
  if (!black && found.length) { const i = found.reduce((m, c, j) => (labHex(c.src)[0] < labHex(found[m].src)[0] ? j : m), 0); first = found.splice(i, 1)[0]; }
  const pal = [first, { src: WHITE, col: WHITE }, ...found].slice(0, limit).map(({ src, col }) => ({ src, col }));
  // i filamenti cambiati a mano restano, se il loro colore nell'immagine c'è ancora
  const used = new Set();
  for (const p of pal) { let b = 0.05, j = -1; old.forEach((o, i) => { if (!o.src || used.has(i)) return; const d = dist(labHex(o.src), labHex(p.src)); if (d < b) { b = d; j = i; } }); if (j >= 0) { used.add(j); p.col = old[j].col; } }
  const spare = [...old.filter((o) => !o.src).map((o) => o.col), ...SPARE];
  for (const h of spare) { if (pal.length >= limit) break; if (pal.every((p) => dist(labHex(p.col), labHex(h)) > 0.09)) pal.push({ src: null, col: h }); }
  for (let i = 0; pal.length < limit; i++) pal.push({ src: null, col: SPARE[i % SPARE.length] });
  return pal;
}

// RGB -> indice nella tavolozza (tabella a 15 bit, calcolata quando serve)
export function matcher(pal) {
  const L = pal.map((p) => p.src && labHex(p.src)), memo = new Int8Array(32768).fill(-1);
  return (r, g, b) => {
    const k = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3; let v = memo[k];
    if (v < 0) { const c = oklab([r, g, b]); let m = 9; L.forEach((q, i) => { if (q) { const d = tint(c, q); if (d < m) { m = d; v = i; } } }); memo[k] = v; }
    return v;
  };
}

// d: RGBA di (W*q)×(H*q). Ogni cella prende il filamento più votato tra i suoi q×q punti, così le sfumature
// dei bordi non creano aloni. Ritorna indice, o 255 dove è trasparente.
export function quantize(d, W, H, q, pal, dither) {
  const out = new Uint8Array(W * H).fill(255), match = matcher(pal), w = W * q;
  if (dither) { // Atkinson sui tre canali, a grana piena
    const S = pal.map((p) => p.src && hexRgb(p.src)), g = new Float32Array(W * H * 3), a = new Uint8Array(W * H), c8 = (v) => Math.max(0, Math.min(255, v)) | 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0, i = y * W + x; for (let j = 0; j < q; j++) for (let k = 0; k < q; k++) { const o = 4 * ((y * q + j) * w + x * q + k); if (d[o + 3] < 128) continue; n++; for (let c = 0; c < 3; c++) g[3 * i + c] += d[o + c]; } if (2 * n >= q * q) { a[i] = 1; for (let c = 0; c < 3; c++) g[3 * i + c] /= n; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!a[i]) continue;
      const v = out[i] = match(c8(g[3 * i]), c8(g[3 * i + 1]), c8(g[3 * i + 2]));
      for (let c = 0; c < 3; c++) { const e = (g[3 * i + c] - S[v][c]) / 8; for (const [dx, dy] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) if (x + dx >= 0 && x + dx < W && y + dy < H) g[3 * (i + dy * W + dx) + c] += e; }
    }
    return out;
  }
  const cnt = new Uint16Array(pal.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    cnt.fill(0); let clear = 0, best = 0, v = 255;
    for (let j = 0; j < q; j++) for (let k = 0; k < q; k++) { const o = 4 * ((y * q + j) * w + x * q + k); if (d[o + 3] < 128) clear++; else { const i = match(d[o], d[o + 1], d[o + 2]); if (++cnt[i] > best) { best = cnt[i]; v = i; } } }
    if (2 * clear <= q * q && best) out[y * W + x] = v;
  }
  return out;
}

// Grana liscia: toglie aloni e macchioline prima di tracciare i contorni.
export function tidy(f, W, H, minArea = 14) {
  let a = f; const b = new Uint8Array(f.length), cnt = new Uint8Array(256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // maggioranza 3×3; a parità resta com'è
    const c = a[y * W + x]; let best = 0, v = c; const seen = [];
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = a[Y * W + X]; if (!cnt[q]++) seen.push(q); }
    for (const q of seen) { if (cnt[q] > best || (cnt[q] === best && q === c)) { best = cnt[q]; v = q; } cnt[q] = 0; }
    b[y * W + x] = v;
  }
  a = b;
  const done = new Uint8Array(a.length);
  for (let s = 0; s < a.length; s++) {
    if (done[s]) continue;
    const c = a[s], st = [s], comp = [], near = new Map(); done[s] = 1;
    while (st.length) { const i = st.pop(), x = i % W; comp.push(i); for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) { if (j < 0 || j >= a.length) continue; if (a[j] !== c) near.set(a[j], (near.get(a[j]) || 0) + 1); else if (!done[j]) { done[j] = 1; st.push(j); } } }
    if (comp.length < minArea && near.size) { const v = [...near].reduce((m, q) => (q[1] > m[1] ? q : m))[0]; for (const i of comp) a[i] = v; }
  }
  return a;
}
