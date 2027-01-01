import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as C from './core.js?v=6';
import { detect, profile } from './trace.js?v=6';

const $ = id => document.getElementById(id), body = document.body;
const KEY = 'vasi-v1', BED = 250; // lato del piatto di stampa, mm
const small = matchMedia('(max-width:900px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
const num = (v, d = 1) => v.toLocaleString('it-IT', { maximumFractionDigits: d });
const clone = o => JSON.parse(JSON.stringify(o));

const PAR = { smooth: 0, corners: true, pts: 8, wall: 2, floor: 3, hole: 0, solid: false, lock: true };
let S = null;            // vaso: { base, off, ...PAR }
let bg = null;           // foto dietro la linea: { img, ax, by, kr, kz } (mm per pixel)
let cur = [], idx = [], sec = null, zones = [];
let past = [], future = [];
let tool = 'move', stroke = null, hold = null;
let trial = null;        // correzione in prova: { snap, past, future, cur, sec, zones, before }
let ph = null;           // foto in lavorazione
let view = { s: 1, ox: 0, oy: 0 };

// ---------- passi
function step(name) {
  body.dataset.step = name;
  if (name === 'edit' && !body.dataset.tab) body.dataset.tab = 'line';
  hint(); requestAnimationFrame(() => { resize(); fit(); paint(); draw3d(); });
  scrollTo(0, 0);
}
function tab(t) {
  body.dataset.tab = t;
  $('tab-line').setAttribute('aria-pressed', t === 'line'); $('tab-vase').setAttribute('aria-pressed', t === 'vase');
  requestAnimationFrame(() => { resize(); fit(); paint(); draw3d(); });
}
function hint(msg) {
  const st = body.dataset.step;
  $('hint').textContent = msg ?? (st === 'draw' ? (bg ? 'Ricalca un fianco del vaso, dalla base alla bocca.' : 'Disegna un fianco del vaso in un solo tratto, dalla base alla bocca. L’altra metà si specchia da sola.')
    : st === 'edit' && tool === 'draw' ? 'Ridisegna il pezzo sbagliato: parti dalla linea e torna sulla linea.' : '');
}

// ---------- stato, annulla, salvataggio
const snap = () => JSON.stringify(S);
function remember() { past.push(snap()); if (past.length > 60) past.shift(); future = []; }
let before = null; // per gli slider: un solo passo di annulla per trascinamento
function hist(from, to) {
  if (!from.length) return;
  const oldH = S; to.push(snap()); S = JSON.parse(from.pop());
  // la foto dietro segue il ridimensionamento
  if (bg && oldH.scale && S.scale) { bg.kr *= S.scale[0] / oldH.scale[0]; bg.kz *= S.scale[1] / oldH.scale[1]; }
  refresh(true); fit(); paint();
}
let saveT; function store() { if (S) try { localStorage.setItem(KEY, trial ? trial.snap : snap()); } catch { /* memoria piena o bloccata */ } }
function save() { clearTimeout(saveT); saveT = setTimeout(store, 400); }
addEventListener('pagehide', store);

function begin(pts, H, line = {}) { // pts [r, z] dal basso; H altezza in mm
  const z0 = Math.min(...pts.map(p => p[1])), z1 = Math.max(...pts.map(p => p[1])), k = H / (z1 - z0);
  const base = C.resample(pts.map(p => [p[0] * k, (p[1] - z0) * k]));
  S = { ...PAR, ...(S ? { wall: S.wall, floor: S.floor, hole: S.hole, solid: S.solid } : {}), ...line, base, off: base.map(() => [0, 0]), scale: [1, 1] };
  past = []; future = []; tool = 'move';
  refresh(true);
  return { k, z0 };
}

function rescale(kr, kz) {
  for (const a of [S.base, S.off]) for (const p of a) { p[0] *= kr; p[1] *= kz; }
  S.scale = [S.scale[0] * kr, S.scale[1] * kz];
  if (bg) { bg.kr *= kr; bg.kz *= kz; }
}

// ricalcola tutto da S
function refresh(newHandles) {
  if (trial) trial.before = false;
  cur = C.curveOf(S);
  if (newHandles || !idx.length) idx = C.handles(cur, S.pts);
  sec = C.section(cur, S); zones = sec.error ? [] : C.supports(sec, S.solid);
  panel(); build3d(); save(); if (trial) trialPanel();
}

// ---------- correzione per la stampa: si prova, poi si tiene o si scarta
const TILT = a => 50 - a; // cursore 0-25: da 50 a 25 gradi dalla verticale
function propose() { S.base = C.repair(S.fix.src, { ang: TILT(S.fix.ang), mix: S.fix.mix, out: S.fix.out }); S.smooth = 0; }
function startTrial() {
  stopSpin();
  trial = { snap: snap(), past, future, cur, sec, zones, before: false };
  past = []; future = []; tool = 'move';
  S.fix = { src: cur.map(p => [...p]), ang: 5, mix: 50, out: S.solid || !zones.some(z => z.where === 'dentro') };
  S.off = S.off.map(() => [0, 0]); propose();
  body.dataset.fix = '1'; cutView = true;
  refresh(true); hint(); fit(); paint(); frame3d(); scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
}
function endTrial(keep) {
  const t = trial; trial = null; delete body.dataset.fix;
  if (keep) { delete S.fix; past = [...t.past, t.snap]; future = []; } else { S = JSON.parse(t.snap); past = t.past; future = t.future; }
  refresh(true); hint(); fit(); paint(); frame3d();
}
function compare(before) {
  if (before) { ({ cur, sec, zones } = trial); trial.before = true; build3d(); trialPanel(); } else refresh();
  paint(); draw3d();
}
function trialPanel() {
  const f = S.fix, b = trial.before;
  for (const x of $('cmp').children) x.setAttribute('aria-pressed', !!+x.dataset.v === b);
  $('ang').value = f.ang; $('ang-o').textContent = `massimo ${TILT(f.ang)}°`;
  $('mix').value = f.mix; $('mix-o').textContent = f.mix === 50 ? 'Metà e metà' : '';
  $('out').checked = f.out; $('out-l').hidden = S.solid;
  for (const k of ['ang', 'mix', 'out', 'undo', 'redo', 't-move', 't-draw']) $(k).disabled = b;
  if (!b) { $('undo').disabled = !past.length; $('redo').disabled = !future.length; }
  const inn = zones.filter(z => z.where === 'dentro').length, ext = zones.length - inn, n = x => x === 1 ? '1 punto critico' : x + ' punti critici';
  const txt = [inn && n(inn) + ' dentro', ext && n(ext) + ' fuori'].filter(Boolean).join(', ');
  $('fix-s').className = inn ? 'bad' : '';
  $('fix-s').textContent = sec.error || (b ? `Prima: ${txt}.` : !zones.length ? 'Nessun punto critico: si stampa senza supporti.' : inn ? `Ancora da correggere: ${txt}.` : `Dentro è a posto. Fuori: ${n(ext)}, ma lì i supporti si tolgono.`);
  $('again').hidden = b || !inn; $('fix-ok').disabled = b || !!sec.error;
  const size = s => s.error ? null : [2 * (s.solid ? 0 : s.inner[0]?.[0] ?? s.outer[s.outer.length - 1][0]), s.rmax * 2, s.top, C.capacity(s.inner) / 1e6];
  const now = C.section(C.curveOf(S), S), x = size(trial.sec), y = size(now);
  $('fix-f').innerHTML = !x || !y ? '' : ['Bocca', 'Larghezza', 'Altezza', 'Capienza'].map((k, i) => i === 3 && S.solid ? '' : `<dt>${k}</dt><dd>${num(x[i], i === 3 ? 2 : 0)} → ${num(y[i], i === 3 ? 2 : 0)} ${i === 3 ? 'L' : 'mm'}</dd>`).join('');
}
$('fix').onclick = startTrial;
$('fix-ok').onclick = () => endTrial(true); $('fix-no').onclick = () => endTrial(false);
$('cmp').onclick = e => { const b = e.target.closest('button'); if (b) compare(!!+b.dataset.v); };
$('again').onclick = () => { remember(); S.fix.src = cur.map(p => [...p]); S.off = S.off.map(() => [0, 0]); propose(); refresh(true); fit(); paint(); draw3d(); };
for (const k of ['ang', 'mix']) {
  $(k).addEventListener('input', () => { before ??= snap(); S.fix[k] = +$(k).value; propose(); refresh(true); paint(); draw3d(); });
  $(k).addEventListener('change', () => { if (before) { past.push(before); future = []; before = null; trialPanel(); } });
}
$('out').onchange = () => { remember(); S.fix.out = $('out').checked; propose(); refresh(true); paint(); draw3d(); };

// ---------- pannello
const RANGES = { smooth: v => v ? num(v, 0) + '%' : 'Identica al disegno', pts: v => num(v, 0), wall: v => num(v) + ' mm', floor: v => num(v) + ' mm', hole: v => v ? num(v, 0) + ' mm' : 'Nessuno' };
const bounds = () => { const c = C.clean(cur, 1).pts; return { h: c[c.length - 1][1], w: 2 * Math.max(...c.map(p => p[0])) }; };
function panel() {
  for (const k in RANGES) { $(k).value = S[k]; $(k + '-o').textContent = RANGES[k](S[k]); }
  const b = bounds();
  if (document.activeElement !== $('h')) $('h').value = Math.round(b.h * 10) / 10;
  if (document.activeElement !== $('w')) $('w').value = Math.round(b.w * 10) / 10;
  $('lock').checked = S.lock; $('corners').checked = S.corners; $('corners').disabled = !S.smooth;
  for (const x of $('mode').children) x.setAttribute('aria-pressed', !!+x.dataset.v === S.solid);
  $('walls').hidden = S.solid; $('solidnote').hidden = !S.solid;
  $('t-move').setAttribute('aria-pressed', tool === 'move'); $('t-draw').setAttribute('aria-pressed', tool === 'draw');
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  $('stl').disabled = $('spin').disabled = !!sec.error;
  $('err3d').textContent = sec.error || '';
  const warn = [], n = sec.notes || [], facts = [];
  if (!sec.error) {
    facts.push(['Ingombro', `${num(sec.rmax * 2, 0)} × ${num(sec.rmax * 2, 0)} × ${num(sec.top, 0)} mm`]);
    if (!S.solid) facts.push(['Capienza all’orlo', num(C.capacity(sec.inner) / 1e6, 2) + ' L'], ['Peso in PLA, tutto pieno', num(C.volume(sec.poly) * 1.24e-3, 0) + ' g']);
    if (n.includes('taglio')) warn.push('La linea ripiega oltre il punto più alto o più basso: quel pezzo non entra nel vaso.');
    if (n.includes('aperto')) warn.push('La linea si chiudeva in cima: ho lasciato aperta la bocca.');
    if (n.includes('pieno')) warn.push(`C’è un punto troppo stretto: sotto i ${num(sec.fullBelow, 0)} mm il vaso è pieno.`);
    if (n.includes('foro')) warn.push('Il foro è più largo del fondo, quindi non c’è: riducilo o allarga la base.');
    if (!S.solid && S.wall < .8) warn.push('Sotto 0,8 mm la parete è una sola passata di ugello da 0,4: è fragile.');
    if (Math.max(sec.top, sec.rmax * 2) > BED) warn.push(`Supera i ${BED} mm del piatto di stampa.`);
    if (zones.some(z => z.where === 'dentro' && z.angle > HARD)) warn.push('Così com’è, il vaso chiede supporti all’interno: guarda l’avviso in alto prima di stampare.');
    if (sec.outer[0][0] < sec.top * .1) warn.push('La base è molto stretta: può cadere, anche durante la stampa.');
  }
  alertPanel();
  $('facts').innerHTML = facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('warn').innerHTML = warn.map(w => `<li>${w}</li>`).join('');
}

// avviso sui supporti: dentro il vaso non si riescono a togliere
const HARD = 60; // fra LIMIT e HARD di solito si stampa ancora, con qualche sbavatura
function alertPanel() {
  const inn = zones.filter(z => z.where === 'dentro'), out = zones.filter(z => z.where === 'fuori'), li = [];
  const hard = inn.some(z => z.angle > HARD), worst = a => num(Math.max(...a.map(z => z.angle)), 0) + '°';
  const at = a => a.map(z => z.z1 - z.z0 < 3 ? `a ${num(z.z1, 0)} mm` : `fra ${num(z.z0, 0)} e ${num(z.z1, 0)} mm`).join(', ').replace(/, ([^,]*)$/, ' e $1');
  $('alert').hidden = !zones.length; $('alert').classList.toggle('bad', hard);
  $('alert-t').textContent = hard ? (S.solid ? 'Non stampabile a spirale' : 'Supporti dentro il vaso') : inn.length ? 'Parete interna al limite' : 'Supporti all’esterno';
  if (inn.length) {
    li.push(`Dentro, ${at(inn)} di altezza, la parete si chiude troppo in piano: fino a ${worst(inn)} dalla verticale.`);
    if (hard) {
      const mouth = 2 * (sec.inner[0]?.[0] ?? 0);
      li.push(S.solid ? 'In modalità vaso i supporti non ci sono: lì la parete cederebbe o resterebbero buchi.'
        : `I supporti finirebbero all’interno e andrebbero tolti dalla bocca, larga ${num(mouth, 0)} mm${mouth < 80 ? ': la mano non ci passa.' : '.'}`);
      li.push('Per evitarli, in quei punti fai salire la linea a circa 45°: sposta i punti o ridisegna il tratto.');
    } else li.push('Di solito si stampa anche senza supporti, con layer sottili e ventola al massimo.');
  }
  if (out.length) li.push(`Fuori, ${at(out)} di altezza, la parete sporge fino a ${worst(out)}: ${S.solid ? 'a spirale può cedere.' : out.some(z => z.angle > HARD) ? 'servono supporti, ma da fuori si tolgono.' : 'è al limite, spesso si stampa anche senza supporti.'}`);
  $('alert-l').innerHTML = li.map(x => `<li>${x}</li>`).join('');
}
$('alert-b').onclick = () => { stopSpin(); cutView = zones.some(z => z.where === 'dentro'); if (small.matches) { tab('vase'); scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); } frame3d(-.5); };

for (const k in RANGES) {
  $(k).addEventListener('input', () => {
    if (!before) { before = snap(); }
    S[k] = +$(k).value; refresh(k === 'smooth' || k === 'pts'); paint(); draw3d();
  });
  $(k).addEventListener('change', () => { if (before) { past.push(before); future = []; before = null; panel(); } });
}
for (const k of ['h', 'w']) $(k).addEventListener('change', () => {
  const v = Math.min(1000, Math.max(10, +$(k).value || 0)), b = bounds(), f = v / b[k];
  if (!+$(k).value || !isFinite(f)) return panel();
  remember();
  if (S.lock) rescale(f, f); else k === 'h' ? rescale(1, f) : rescale(f, 1);
  $(k).blur(); refresh(); fit(); paint(); frame3d();
});
$('corners').onchange = () => { remember(); S.corners = $('corners').checked; refresh(true); paint(); draw3d(); };
$('lock').onchange = () => { S.lock = $('lock').checked; save(); };
$('mode').onclick = e => { const b = e.target.closest('button'); if (!b) return; remember(); S.solid = !!+b.dataset.v; refresh(); paint(); draw3d(); };
$('t-move').onclick = () => { tool = 'move'; panel(); hint(); paint(); };
$('t-draw').onclick = () => { tool = 'draw'; panel(); hint(); paint(); };
$('undo').onclick = () => hist(past, future);
$('redo').onclick = () => hist(future, past);
addEventListener('keydown', e => {
  if (body.dataset.step !== 'edit' || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.type === 'number') return;
  e.preventDefault(); e.shiftKey ? hist(future, past) : hist(past, future);
});
$('tab-line').onclick = () => tab('line');
$('tab-vase').onclick = () => { tab('vase'); };
$('stl').onclick = () => {
  const blob = new Blob([C.stl(C.revolve(sec.poly, sec.closed, 240))], { type: 'model/stl' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `vaso-${Math.round(sec.top)}mm.stl`;
  body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
};

// ---------- foglio
const ed = $('ed'), g = ed.getContext('2d');
let W = 1, H = 1, colors = {};
function resize() {
  const r = ed.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  W = r.width; H = r.height;
  if (W) { ed.width = W * d; ed.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }
  const probe = document.createElement('i'); body.append(probe);
  for (const k of ['bg', 'ink', 'soft', 'rule', 'accent']) { probe.style.color = `var(--${k})`; colors[k] = getComputedStyle(probe).color; }
  probe.remove(); size3d();
}
// scala e posizione del foglio: x = distanza dall'asse, z verso l'alto
function fit() {
  const st = body.dataset.step;
  if (!W || st === 'photo' || st === 'start') return;
  let r = 60, z0 = 0, z1 = 150;
  if (st === 'edit') { r = Math.max(15, ...cur.map(p => p[0])); z0 = Math.min(...cur.map(p => p[1])); z1 = Math.max(...cur.map(p => p[1])); }
  let x0 = -r, x1 = r;
  if (st === 'draw' && bg) { x0 = -bg.ax * bg.kr; x1 = (bg.img.width - bg.ax) * bg.kr; z0 = (bg.by - bg.img.height) * bg.kz; z1 = bg.by * bg.kz; }
  const padT = st === 'edit' ? 44 : 62, padB = st === 'edit' ? (W < 360 ? 128 : 80) : 28, padX = 28;
  const s = Math.min((W - padX * 2) / (x1 - x0), (H - padT - padB) / (z1 - z0));
  view = { s, ox: W / 2 - s * (x0 + x1) / 2, oy: padT + (H - padT - padB + s * (z1 - z0)) / 2 + s * z0 };
}
const X = r => view.ox + r * view.s, Y = z => view.oy - z * view.s;
const un = (x, y) => [(x - view.ox) / view.s, (view.oy - y) / view.s];

function path(pts, sign) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(sign * p[0]), Y(p[1])) : g.moveTo(X(sign * p[0]), Y(p[1]))); }
function paint() {
  if (!W) return;
  const st = body.dataset.step;
  g.clearRect(0, 0, W, H); g.lineJoin = g.lineCap = 'round';
  if (st === 'photo') return paintPhoto();
  if (st === 'start') return;
  // carta millimetrata: un quadretto = 10 mm
  const q = 10 * view.s;
  if (q > 5) {
    g.strokeStyle = colors.rule; g.lineWidth = 1; g.beginPath();
    for (let x = view.ox % q; x < W; x += q) { g.moveTo(x, 0); g.lineTo(x, H); }
    for (let y = view.oy % q; y < H; y += q) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
  }
  if (bg) {
    g.globalAlpha = st === 'draw' ? .8 : .28;
    g.drawImage(bg.img, X(-bg.ax * bg.kr), Y(bg.by * bg.kz), bg.img.width * bg.kr * view.s, bg.img.height * bg.kz * view.s);
    g.globalAlpha = 1;
  }
  g.strokeStyle = colors.soft; g.lineWidth = 1.5; g.setLineDash([10, 5, 2, 5]); g.beginPath(); g.moveTo(view.ox, 0); g.lineTo(view.ox, H); g.stroke(); g.setLineDash([]);
  if (st === 'edit' && S) {
    if (!sec.error) { // parete in trasparenza, per vedere lo spessore mentre si lavora
      g.fillStyle = colors.accent; g.globalAlpha = .16;
      for (const k of [1, -1]) { path(sec.poly.map(p => [p[0], p[1] + sec.zmin]), k); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    }
    if (trial && !trial.before) { // la linea di prima, per confronto
      g.strokeStyle = colors.soft; g.lineWidth = 2; g.setLineDash([3, 6]); for (const k of [1, -1]) { path(trial.cur, k); g.stroke(); } g.setLineDash([]);
    }
    g.strokeStyle = colors.accent; g.lineWidth = 2; g.globalAlpha = .45; path(cur, -1); g.stroke(); g.globalAlpha = 1;
    g.lineWidth = 3.5; path(cur, 1); g.stroke();
    // tratti che chiedono supporti: rosso dentro, arancio fuori
    for (const z of zones) for (const k of [1, -1]) {
      g.strokeStyle = z.where === 'dentro' ? '#e0352b' : '#f08a1d'; g.lineWidth = 6; g.globalAlpha = k > 0 ? 1 : .6;
      path(z.line.map(p => [p[0], p[1] + sec.zmin]), k); g.stroke();
    }
    g.globalAlpha = 1; g.strokeStyle = colors.accent;
    if (tool === 'move' && !trial?.before) for (const [k, i] of idx.entries()) {
      g.beginPath(); g.arc(X(cur[i][0]), Y(cur[i][1]), hold?.k === k ? (hold.join >= 0 ? 15 : 11) : 7.5, 0, 7);
      g.fillStyle = hold?.k === k ? colors.accent : colors.bg; g.fill(); g.lineWidth = 2.5; g.stroke();
    }
  }
  if (stroke) {
    g.strokeStyle = colors.ink; g.lineWidth = 3.5; path(stroke, 1); g.stroke();
    if (st === 'draw') { g.globalAlpha = .3; path(stroke, -1); g.stroke(); g.globalAlpha = 1; }
  }
}

const at = e => { const r = ed.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let pen = null;
ed.addEventListener('pointerdown', e => {
  if (pen !== null || e.button) return;
  const p = at(e), st = body.dataset.step;
  if (trial?.before) return;
  if (st === 'photo') { if (!grabPhoto(p, e.pointerType)) return; }
  else if (st === 'draw') { stroke = [un(...p)]; hint(''); }
  else if (st === 'edit' && tool === 'draw') stroke = [un(Math.abs(p[0] - view.ox) + view.ox, p[1])];
  else if (st === 'edit') {
    let best = e.pointerType === 'mouse' ? 18 : 34, k = -1;
    idx.forEach((i, j) => { const d = Math.hypot(X(cur[i][0]) - p[0], Y(cur[i][1]) - p[1]); if (d < best) { best = d; k = j; } });
    if (k < 0) return;
    hold = { k, p, off: S.off, snap: snap(), from: cur, touch: e.pointerType !== 'mouse', join: -1 };
  }
  pen = e.pointerId; ed.setPointerCapture(pen); e.preventDefault(); paint();
});
ed.addEventListener('pointermove', e => {
  if (e.pointerId !== pen) return;
  const evs = e.getCoalescedEvents?.() || [], list = evs.length ? evs : [e], p = at(e), st = body.dataset.step;
  if (st === 'photo') return movePhoto(p);
  if (stroke) {
    for (const v of list) {
      const q = at(v), l = stroke[stroke.length - 1];
      if (Math.hypot(X(l[0]) - q[0], Y(l[1]) - q[1]) > 2) stroke.push(st === 'edit' ? un(Math.abs(q[0] - view.ox) + view.ox, q[1]) : un(...q));
    }
  } else if (hold) {
    const o = hold.from[idx[hold.k]], last = idx.length - 1;
    let dr = (p[0] - hold.p[0]) / view.s, dz = (hold.p[1] - p[1]) / view.s, best = Infinity;
    hold.join = -1;
    // vicino a un altro punto si aggancia: rilasciando diventano uno solo
    if (last > 2) idx.forEach((i, j) => {
      if (j === hold.k || (j + hold.k === last && j * hold.k === 0)) return;
      const t = hold.from[i], start = Math.hypot(t[0] - o[0], t[1] - o[1]) * view.s, d = Math.hypot(t[0] - o[0] - dr, t[1] - o[1] - dz) * view.s;
      if (d < Math.min(hold.touch ? 20 : 14, start * .5) && d < best) { best = d; hold.join = j; }
    });
    if (hold.join >= 0) { const t = hold.from[idx[hold.join]]; dr = t[0] - o[0]; dz = t[1] - o[1]; }
    S.off = C.drag(hold.off, idx, hold.k, dr, dz);
    hint(hold.join >= 0 ? 'Rilascia per unire i due punti.' : undefined);
    refresh(); draw3d();
  }
  paint();
});
function release(e) {
  if (e.pointerId !== pen) return;
  pen = null;
  const st = body.dataset.step;
  if (st === 'photo') { if (ph) ph.grab = null; return paint(); }
  if (e.type === 'pointercancel') { if (hold) S = JSON.parse(hold.snap); hold = stroke = null; if (S && st === 'edit') refresh(); return paint(); }
  if (hold) {
    const h = hold, m = h.join >= 0 ? C.merge(cur, idx, h.k, h.join) : null; hold = null;
    if (S.off !== h.off) { past.push(h.snap); future = []; }
    if (m) {
      S.base = m.pts; S.off = m.pts.map(() => [0, 0]); S.smooth = 0; if (S.fix) S.fix.src = m.pts;
      idx = m.idx; S.pts = Math.max(4, idx.length);
    }
    hint(); refresh();
  }
  if (stroke && st === 'draw') {
    const half = C.halfOf(stroke); stroke = null;
    const zs = half.map(p => p[1]), tall = Math.max(...zs) - Math.min(...zs);
    if (half.length < 4 || tall * view.s < 60) { hint('Il tratto è troppo corto: parti dalla base e arriva alla bocca.'); return paint(); }
    const H0 = bg ? tall : 150, { k, z0 } = begin(half, H0);
    if (bg) { bg.kr *= k; bg.kz *= k; bg.by -= z0 * k / bg.kz; }
    step('edit'); frame3d(); if (!small.matches) spin(); else tab('line');
    return;
  }
  if (stroke) {
    const out = C.redraw(cur, stroke, 26 / view.s);
    if (out) { remember(); S.base = out; S.off = out.map(() => [0, 0]); S.smooth = 0; if (S.fix) S.fix.src = out; refresh(true); hint(); }
    else if (stroke.length > 3) hint('Non ho toccato nulla: il tratto deve partire o finire sulla linea blu.');
    stroke = null;
  }
  fit(); paint(); draw3d();
}
ed.addEventListener('pointerup', release); ed.addEventListener('pointercancel', release);

// ---------- foto
const PHOTO = { rot: 0, light: 0, contrast: 0, shadow: 0 };
// luminosità, contrasto e ombre: cambiano la foto che si vede e anche quella letta dal riconoscimento
function adjust(im) {
  const { light, contrast, shadow } = ph;
  if (!light && !contrast && !shadow) return;
  const f = contrast < 0 ? 1 + contrast / 125 : 1 + contrast / 40, lut = new Uint8ClampedArray(256), d = im.data;
  for (let i = 0; i < 256; i++) lut[i] = (255 * (i / 255) ** (1 - shadow * .006) - 128) * f + 128 + light * 1.1;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
}
function quarter(s) {
  const o = ph.src, c = document.createElement('canvas'); c.width = o.height; c.height = o.width;
  const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(s * Math.PI / 2); x.drawImage(o, -o.width / 2, -o.height / 2);
  Object.assign(ph, { src: c, rot: 0, auto: true, user: {} }); look(); paint();
}
async function openPhoto(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); } catch { $('starterr').textContent = 'Non riesco ad aprire questa immagine: prova con un JPG o un PNG.'; return; } finally { setTimeout(() => URL.revokeObjectURL(url), 1e4); }
  const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  ph = { src: c, ...PHOTO, sens: 50, kind: 'auto', side: 'media', smooth: 0, corners: true, auto: true, user: {} };
  $('starterr').textContent = ''; bg = null;
  look(); step('photo');
}
function look() { // raddrizza e cerca il contorno
  const { src, rot } = ph, c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true }), a = rot * Math.PI / 180;
  // ingrandisce quanto basta perché ruotando non restino angoli vuoti
  const z = Math.cos(a) + Math.abs(Math.sin(a)) * Math.max(c.width / c.height, c.height / c.width);
  x.translate(c.width / 2, c.height / 2); x.rotate(a); x.scale(z, z); x.drawImage(src, -c.width / 2, -c.height / 2);
  const im = x.getImageData(0, 0, c.width, c.height); adjust(im); x.putImageData(im, 0, 0);
  ph.img = c; ph.d = detect(im, ph);
  const d = ph.d;
  // l'asse disegnato dice anche di quanto è storta la foto
  if (d?.only && ph.auto) { ph.auto = false; const t = Math.round(d.tilt * 2) / 2; if (t && Math.abs(t) <= 15) { ph.rot = t; return look(); } }
  if (d?.only) ph.side = d.only; else if (ph.only) ph.side = 'media';
  ph.only = d?.only;
  ph.axis = d ? d.axis : c.width / 2; ph.top = d ? d.top : c.height * .1; ph.bottom = d ? d.bottom : c.height * .9;
  Object.assign(ph, ph.user); // quello che l'utente ha spostato a mano resta dov'è
  if (d) { ph.top = Math.max(d.y0, Math.min(d.y1 - 25, ph.top)); ph.bottom = Math.min(d.y1, Math.max(ph.top + 25, ph.bottom)); }
  photoPanel();
}
function photoPanel() {
  const d = ph.d, kind = ph.kind === 'auto' ? d?.kind : ph.kind;
  for (const b of $('kind').children) b.setAttribute('aria-pressed', b.dataset.v === kind);
  for (const b of $('side').children) { b.setAttribute('aria-pressed', !d?.half && b.dataset.v === ph.side); b.disabled = !d || d.half || (!!d.only && b.dataset.v !== d.only); }
  $('sens').value = ph.sens; $('sens-o').textContent = ph.sens + '%'; $('rot').value = ph.rot; $('rot-o').textContent = num(ph.rot) + '°';
  for (const k of ['light', 'contrast', 'shadow']) { $(k).value = ph[k]; $(k + '-o').textContent = (ph[k] > 0 ? '+' : '') + ph[k]; }
  $('reset').disabled = Object.keys(PHOTO).every(k => !ph[k]);
  $('psmooth').value = ph.smooth; $('psmooth-o').textContent = RANGES.smooth(ph.smooth); $('pcorners').checked = ph.corners; $('pcorners').disabled = !ph.smooth;
  $('use').disabled = !d;
  hint(d ? (d.half ? 'Ho trovato una sola linea: porta l’asse tratteggiato al centro del vaso.' : '') : 'Non trovo il contorno: regola luminosità e contrasto, o ricalcalo a mano.');
}
function photoView() {
  const m = 14, t = 50, s = Math.min((W - m * 2) / ph.img.width, (H - t - m) / ph.img.height);
  return { s, x: (W - ph.img.width * s) / 2, y: t + (H - t - m - ph.img.height * s) / 2 };
}
function paintPhoto() {
  const v = photoView(), w = ph.img.width * v.s, h = ph.img.height * v.s, px = x => v.x + x * v.s, py = y => v.y + y * v.s;
  g.drawImage(ph.img, v.x, v.y, w, h);
  const line = (x0, y0, x1, y1, on) => { for (const [c, l] of [['#fff', on ? 7 : 5], ['#243f9e', on ? 4 : 2]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); } };
  if (ph.d) {
    const b = Math.min(ph.d.y1, Math.round(ph.bottom)), line = C.smooth(C.resample(profile(ph.d, ph)), ph.smooth, ph.corners);
    for (const sign of [1, -1]) for (const [c, l] of [['#fff', 7], ['#0b8f63', 3.5]]) {
      g.strokeStyle = c; g.lineWidth = l; g.beginPath();
      line.forEach(([r, z], i) => g[i ? 'lineTo' : 'moveTo'](px(ph.axis + sign * r), py(b - z))); g.stroke();
    }
    // punti critici per la stampa, già qui
    const k = 150 / line[line.length - 1][1], o = { ...PAR, ...(S ? { wall: S.wall, floor: S.floor, solid: S.solid } : {}), hole: 0 };
    const s = C.section(line.map(p => [p[0] * k, p[1] * k]), o), crit = s.error ? [] : C.supports(s, o.solid);
    for (const q of crit) for (const sign of [1, -1]) {
      g.strokeStyle = q.where === 'dentro' ? '#e0352b' : '#f08a1d'; g.lineWidth = 6; g.beginPath();
      q.line.forEach(([r, z], i) => g[i ? 'lineTo' : 'moveTo'](px(ph.axis + sign * r / k), py(b - (z + s.zmin) / k))); g.stroke();
    }
    const inn = crit.some(q => q.where === 'dentro');
    $('pcrit').hidden = !crit.length; $('pcrit').classList.toggle('soft', !inn);
    $('pcrit').textContent = inn ? 'In rosso i punti che chiederebbero supporti dentro il vaso. Nel prossimo passo puoi correggerli.' : 'In arancio i punti che chiedono supporti all’esterno.';
  } else { $('pcrit').hidden = true;
  }
  g.setLineDash([10, 6]); line(px(ph.axis), v.y, px(ph.axis), v.y + h, ph.grab === 'axis'); g.setLineDash([]);
  for (const k of ['top', 'bottom']) line(v.x, py(ph[k]), v.x + w, py(ph[k]), ph.grab === k);
  g.font = '600 14px "Familjen Grotesk",system-ui,sans-serif'; g.textBaseline = 'middle';
  for (const [t, x, y] of [['Bocca', v.x + 8, py(ph.top)], ['Base', v.x + 8, py(ph.bottom)], ['Asse', px(ph.axis) - 20, v.y + 18]]) {
    const tw = g.measureText(t).width + 14; g.fillStyle = '#243f9e'; g.beginPath(); g.roundRect(x, y - 13, tw, 26, 6); g.fill(); g.fillStyle = '#fff'; g.fillText(t, x + 7, y + 1);
  }
}
function grabPhoto(p, type) {
  const v = photoView(), lim = type === 'mouse' ? 14 : 30;
  const d = { top: Math.abs(v.y + ph.top * v.s - p[1]), bottom: Math.abs(v.y + ph.bottom * v.s - p[1]), axis: Math.abs(v.x + ph.axis * v.s - p[0]) };
  const k = Object.keys(d).sort((a, b) => d[a] - d[b])[0];
  if (d[k] > lim) return false;
  ph.grab = k; return true;
}
function movePhoto(p) {
  const v = photoView(), y = (p[1] - v.y) / v.s, gap = 25, lo = ph.d ? ph.d.y0 : 0, hi = ph.d ? ph.d.y1 : ph.img.height;
  if (ph.grab === 'axis') ph.axis = Math.min(ph.img.width, Math.max(0, (p[0] - v.x) / v.s));
  if (ph.grab === 'top') ph.top = Math.max(lo, Math.min(ph.bottom - gap, y));
  if (ph.grab === 'bottom') ph.bottom = Math.min(hi, Math.max(ph.top + gap, y));
  ph.user[ph.grab] = ph[ph.grab];
  paint();
}
let lookT; const relook = () => { clearTimeout(lookT); photoPanel(); lookT = setTimeout(() => { if (body.dataset.step === 'photo') { look(); paint(); } }, 90); };
$('sens').oninput = () => { ph.sens = +$('sens').value; relook(); };
$('psmooth').oninput = () => { ph.smooth = +$('psmooth').value; photoPanel(); paint(); };
$('pcorners').onchange = () => { ph.corners = $('pcorners').checked; paint(); };
$('rot').oninput = () => { ph.rot = +$('rot').value; ph.auto = false; ph.user = {}; relook(); };
for (const k of ['light', 'contrast', 'shadow']) $(k).oninput = () => { ph[k] = +$(k).value; relook(); };
$('rot-l').onclick = () => quarter(-1); $('rot-r').onclick = () => quarter(1);
$('reset').onclick = () => { Object.assign(ph, PHOTO, { auto: false, user: {} }); look(); paint(); };
$('kind').onclick = e => { const b = e.target.closest('button'); if (b) { ph.kind = b.dataset.v; ph.user = {}; look(); paint(); } };
$('side').onclick = e => { const b = e.target.closest('button'); if (b) { ph.side = b.dataset.v; photoPanel(); paint(); } };
$('use').onclick = () => {
  const by = Math.min(ph.d.y1, Math.round(ph.bottom)), { k } = begin(profile(ph.d, ph), 150, { smooth: ph.smooth, corners: ph.corners });
  bg = { img: ph.img, ax: ph.axis, by, kr: k, kz: k };
  step('edit'); frame3d(); if (small.matches) tab('line'); else spin();
};
$('trace').onclick = () => { const k = 150 / (ph.bottom - ph.top); bg = { img: ph.img, ax: ph.axis, by: ph.bottom, kr: k, kz: k }; step('draw'); };
$('go-photo').onclick = () => $('file').click();
$('file').onchange = () => { const f = $('file').files[0]; $('file').value = ''; if (f) openPhoto(f); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openPhoto(f); });
$('go-draw').onclick = () => { bg = null; step('draw'); };
$('new').onclick = () => { stopSpin(); stroke = hold = null; $('resume').hidden = !S; step('start'); };
$('demo').onclick = () => {
  bg = null;
  begin(Array.from({ length: 120 }, (_, i) => { const t = i / 119; return [34 + 30 * Math.sin(t * 4.1) * (1 - t * .35) + 9 * Math.max(0, t - .82) * 5, t * 150]; }), 180);
  step('edit'); frame3d(); if (small.matches) tab('vase'); spin();
};
$('resume').onclick = () => { if (!S) { S = saved; refresh(true); } step('edit'); tab(small.matches ? 'vase' : 'line'); frame3d(); };
let saved = null;
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.base?.length === C.N && s.off?.length === C.N) { saved = { ...PAR, corners: false, scale: [1, 1], ...s }; $('resume').hidden = false; } } catch { /* nessun vaso salvato */ }

// ---------- 3D
const SEG = 180;
let three = null;
function init3d() {
  let ren; try { ren = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, alpha: true }); } catch { $('err3d').textContent = 'Questo browser non mostra il 3D, ma il file STL si scarica lo stesso.'; return null; }
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 8000), ctl = new OrbitControls(cam, $('gl'));
  ctl.enablePan = false; ctl.maxPolarAngle = Math.PI * .95; ctl.addEventListener('change', draw3d);
  const root = new THREE.Group(); root.rotation.x = -Math.PI / 2; scene.add(root); // z in alto come nella stampa
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6f83c8, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-1.2, 1.5, 1.4); scene.add(key);
  const low = new THREE.DirectionalLight(0xffffff, 1.3); low.position.set(.6, -1.4, 1); scene.add(low); // per vedere i soffitti
  const grid = new THREE.GridHelper(BED, 10, 0x9db2ff, 0x5069c4); grid.position.y = -.3; scene.add(grid);
  const vase = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, side: THREE.DoubleSide })); root.add(vase);
  const fm = new THREE.MeshStandardMaterial({ color: 0x9db2ff, roughness: .8, side: THREE.DoubleSide, emissive: 0x2c3f8f });
  const faces = [0, 1].map(() => { const p = new THREE.Group(), m = new THREE.Mesh(new THREE.BufferGeometry(), fm); m.rotation.x = Math.PI / 2; p.add(m); root.add(p); p.m = m; return p; });
  const ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xe0352b, transparent: true, opacity: .2, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); ghost.renderOrder = 2; root.add(ghost);
  return { ren, scene, cam, ctl, vase, faces, ghost };
}
let cutView = false, turn = 1, raf = 0;
function build3d() {
  three ??= init3d() || false; if (!three) return;
  const { vase, faces } = three; vase.visible = !sec.error; if (sec.error) { faces.forEach(f => f.visible = false); return; }
  const P = sec.poly, n = P.length, m = sec.closed ? n : n - 1, nor = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; nor.push([(b[1] - a[1]) / l, (a[0] - b[0]) / l]); }
  // normale morbida fra due lati quasi allineati, spigolo vivo altrimenti
  const mix = (i, j) => { const a = nor[i], b = nor[(j + n) % n]; if (a[0] * b[0] + a[1] * b[1] < .82) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  const pos = new Float32Array(SEG * m * 18), nrm = new Float32Array(SEG * m * 18), cs = Array.from({ length: SEG + 1 }, (_, j) => [Math.cos(2 * Math.PI * j / SEG), Math.sin(2 * Math.PI * j / SEG)]);
  // colora i lati che chiedono supporti
  const inner = new Set(sec.inner), base = new THREE.Color(0xf3f2ec), tint = { dentro: new THREE.Color(0xe0352b), fuori: new THREE.Color(0xf08a1d) };
  const col = P.slice(0, m).map((a, i) => {
    const b = P[(i + 1) % n], isIn = inner.has(a) && inner.has(b), isOut = !inner.has(a) && !inner.has(b), z = (a[1] + b[1]) / 2;
    const dr = b[0] - a[0], dz = isIn ? a[1] - b[1] : b[1] - a[1];
    const hit = k => zones.some(q => q.where === k && z >= q.z0 - .5 && z <= q.z1 + .5);
    if (isIn && hit('dentro') && Math.atan2(dr, dz) > .8) return tint.dentro;
    if (isOut && hit('fuori') && Math.atan2(dr, dz) > .8) return tint.fuori;
    if (S.solid && isOut && a[1] < P[n - 1][1] && i < m - 1 && hit('dentro') && Math.atan2(-dr, dz) > .8) return tint.dentro;
    return base;
  });
  const rgb = new Float32Array(SEG * m * 18); for (let j = 0, q = 0; j < SEG; j++) for (const c of col) for (let k = 0; k < 6; k++) { rgb[q++] = c.r; rgb[q++] = c.g; rgb[q++] = c.b; }
  const pos2 = []; // soffitti critici, visibili attraverso la parete nel vaso intero
  if (!S.solid) col.forEach((c, i) => { if (c === tint.dentro) for (let j = 0; j < SEG; j++) { const a = P[i], b = P[(i + 1) % n], q = (p, k) => [p[0] * cs[k][0], p[0] * cs[k][1], p[1]]; pos2.push(...q(a, j), ...q(a, j + 1), ...q(b, j + 1), ...q(a, j), ...q(b, j + 1), ...q(b, j)); } });
  three.ghost.geometry.dispose(); three.ghost.geometry = new THREE.BufferGeometry(); three.ghost.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos2), 3)); three.ghost.has = pos2.length > 0;
  const ends = []; for (let i = 0; i < m; i++) ends.push([P[i], mix(i, i - 1), P[(i + 1) % n], mix(i, (i + 1) % n)]);
  let o = 0; const put = (p, q, c) => { pos[o] = p[0] * c[0]; nrm[o++] = q[0] * c[0]; pos[o] = p[0] * c[1]; nrm[o++] = q[0] * c[1]; pos[o] = p[1]; nrm[o++] = q[1]; };
  for (let j = 0; j < SEG; j++) for (const [a, na, b, nb] of ends) { const c = cs[j], d = cs[j + 1]; put(a, na, c); put(a, na, d); put(b, nb, d); put(a, na, c); put(b, nb, d); put(b, nb, c); }
  vase.geometry.dispose(); vase.geometry = new THREE.BufferGeometry();
  vase.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); vase.geometry.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); vase.geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  const shape = new THREE.ShapeGeometry(new THREE.Shape(P.map(p => new THREE.Vector2(...p))));
  faces[0].m.geometry.dispose(); faces.forEach(f => f.m.geometry = shape);
  three.per = m * 6;
}
function size3d() { if (!three) return; const r = $('room').getBoundingClientRect(); if (!r.width) return; three.ren.setPixelRatio(Math.min(2, devicePixelRatio)); three.ren.setSize(r.width, r.height, false); three.cam.aspect = r.width / r.height; three.cam.updateProjectionMatrix(); }
function frame3d(up = .42) {
  requestAnimationFrame(() => {
    if (!three || sec.error) return; size3d();
    const R = Math.hypot(sec.top / 2, sec.rmax) * 1.12, a = Math.tan(16 * Math.PI / 180) * Math.min(1, three.cam.aspect);
    three.ctl.target.set(0, sec.top * .47, 0); three.cam.position.copy(three.ctl.target).add(new THREE.Vector3(.25, up, 1).normalize().multiplyScalar(R / Math.sin(Math.atan(a)))); three.ctl.update(); draw3d();
  });
}
function draw3d() { if (three && !raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
function render() {
  if (!$('room').clientWidth || body.dataset.step !== 'edit' || sec?.error) { three.ren.clear(); return; }
  const part = turn < 1 ? turn : cutView ? .5 : 1, j = Math.max(0, Math.round(SEG * part));
  three.vase.geometry.setDrawRange(0, j * three.per);
  three.faces.forEach((f, i) => { f.visible = part < 1; f.rotation.z = i ? 2 * Math.PI * j / SEG : 0; });
  three.ghost.visible = three.ghost.has && part === 1;
  three.ren.render(three.scene, three.cam);
  $('v-full').setAttribute('aria-pressed', !cutView); $('v-cut').setAttribute('aria-pressed', cutView);
}
let spinT = 0;
function stopSpin() { cancelAnimationFrame(spinT); turn = 1; }
function spin() {
  stopSpin(); cutView = false; if (three && three.cam.position.y < three.ctl.target.y) frame3d(); if (calm.matches) return draw3d();
  let t0 = null; turn = 0;
  const go = t => { t0 ??= t; const f = Math.min(1, (t - t0) / 1900); turn = f < .5 ? 2 * f * f : 1 - (2 - 2 * f) ** 2 / 2; draw3d(); if (f < 1) spinT = requestAnimationFrame(go); else turn = 1; };
  spinT = requestAnimationFrame(go);
}
$('spin').onclick = spin;
$('v-full').onclick = () => { stopSpin(); cutView = false; draw3d(); };
$('v-cut').onclick = () => { stopSpin(); cutView = true; draw3d(); };

// ---------- avvio
new ResizeObserver(() => { resize(); fit(); paint(); draw3d(); }).observe($('sheet'));
new ResizeObserver(() => { size3d(); draw3d(); }).observe($('room'));
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { resize(); paint(); });
tab('line');
