import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { zipSync, unzipSync } from 'fflate';
import Module from 'manifold-3d';
import * as C from './core.js?v=2';

const $ = id => document.getElementById(id), it = (v, n = 2) => String(+(+v).toFixed(n)).replace('.', ',');
const mm = v => v.toFixed(v * 10 % 1 > .001 && v * 10 % 1 < .999 ? 2 : 1).replace('.', ',');
const PRE = [[5, 2], [6, 2], [6, 3], [8, 2], [8, 3], [10, 2], [10, 3]], KEY = 'magneti-v1';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* memoria non disponibile */ } } };
const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

let cfg = { h1: .2, h: .2, skin: 1, gapD: .2, gapZ: .1, wall: .8, d: 6, t: 3, ...store.get('cfg') };
let prof = store.get('prof');
// D: pezzo A e, se c'è, pezzo B. S.mags è sempre in coordinate di A; per B si passa da toB/toA.
let M, D = [], act = 0, want = 4;
const AL0 = { a: 0, x: 0, y: 0 };
let S = { rots: [ID3, ID3], mags: [], sel: -1, al: AL0, hand: false }, past = [], next = [], plans = [], issues = [], other = [], tool = 'mag';

/* ---------- scena ---------- */
const gl = $('gl'), renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, alpha: true }), scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(35, 1, .1, 5000); cam.up.set(0, 0, 1);
const orb = new OrbitControls(cam, gl); orb.addEventListener('change', draw);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a70, 1.7)); const sun = new THREE.DirectionalLight(0xffffff, 2); cam.add(sun); sun.position.set(-1, 1.4, 1); scene.add(cam);
const body = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: .8, flatShading: true, side: THREE.DoubleSide }));
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1d1a16, transparent: true, opacity: .55 }));
const discs = new THREE.Group(); let grid; const mate = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1f5fae, depthTest: false })); mate.renderOrder = 1; scene.add(body, edges, discs, mate);
let queued = false;
function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; renderer.render(scene, cam); }); } }
function fitView() { const w = $('view').clientWidth, h = $('view').clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); }
const roView = new ResizeObserver(fitView); roView.observe($('view'));
function look(kind) {
  if (!D[act]) return;
  const [a, b, c] = D[act].part.size, R = Math.hypot(a, b, c) / 2, q = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect), dist = R / q * 1.12;
  const v = { under: [0, -.4, -1], top: [0, -.4, 1], iso: [-.7, -1, .45] }[kind];
  orb.target.set(0, 0, c / 2); cam.position.set(...v).normalize().multiplyScalar(dist).add(orb.target); cam.near = dist / 100; cam.far = dist * 20; cam.updateProjectionMatrix(); orb.update(); draw();
}

/* ---------- stato ---------- */
const snap = () => JSON.stringify(S);
function commit(fn) { const b = snap(); fn(); if (snap() !== b) { past.push(b); if (past.length > 100) past.shift(); next = []; } refresh(); }
function travel(from, to) { if (!from.length) return; to.push(snap()); const r = S.rots.map(String); S = JSON.parse(from.pop()); D.forEach((_, k) => { if (String(S.rots[k]) !== r[k]) seat(k); }); if (!S.hand && S.mags.length) want = S.mags.length; show(); refresh(); }
function seat(k) { // applica l'orientamento e ricostruisce il solido
  const d = D[k]; d.part = C.orient(d.base, S.rots[k]); d.solid?.delete(); d.solid = d.part.closed ? C.solidOf(M, d.part) : null; d.face = d.solid ? C.contact(d.solid) : [];
}
function show() { // mette nella vista il pezzo attivo
  const part = D[act].part;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(part.pos, 3)); g.setIndex(new THREE.BufferAttribute(part.idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
  body.geometry.dispose(); body.geometry = g; edges.geometry.dispose(); edges.geometry = part.idx.length < 6e5 ? new THREE.EdgesGeometry(g, 28) : new THREE.BufferGeometry();
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  const n = Math.ceil(Math.max(part.size[0], part.size[1]) / 10 + 4) * 10; grid = new THREE.GridHelper(n, n / 10, 0x1d1a16, 0x1d1a16); grid.rotation.x = Math.PI / 2; grid.position.z = -.02; grid.material.transparent = true; grid.material.opacity = .22; scene.add(grid);
}
const into = (g, k = act) => k ? C.toB(g, S.al) : g, back = (g, k = act) => k ? C.toA(g, S.al) : g;
const seen = (k = act) => S.mags.map(g => into(g, k));
const planOf = k => seen(k).map(g => { const f = C.floorAt(D[k].part, g.x, g.y); return { ...C.plan(g, f ?? 0, cfg), bad: f === null }; });
const problems = (k, ps) => { const ms = seen(k); return ms.map((g, i) => ps[i].bad ? [{ level: 'err', text: 'Fuori dal pezzo' }] : C.check(M, D[k].solid, g, ps[i], ms.map((mag, j) => ({ mag, p: ps[j], j })).filter(o => o.j !== i && !o.p.bad), cfg)); };
function replan() { plans = planOf(act); }
function refresh() {
  if (!D[act]) return; if (S.sel >= S.mags.length) S.sel = S.mags.length - 1;
  replan(); issues = problems(act, plans); other = D[1] ? problems(1 - act, planOf(1 - act)) : []; paint(); panel();
}
function realign() { S.al = D[1]?.solid && D[0].solid ? C.align(M, D[0].face, D[1].face) : AL0; }

function setBase(k, m, nm, objects = []) { D[k]?.solid?.delete(); D[k] = { base: m, name: nm, objects }; }
// Trova da solo facce, allineamento e posizione dei magneti.
function arrange() {
  let r = null; if (D[1] && D.every(d => d.base.closed)) r = C.matchPair(M, D[0].base, D[1].base);
  S.rots = r ? r.rots : [C.bestFace(D[0].base), D[1] ? C.bestFace(D[1].base) : ID3];
  S.mags = []; S.sel = -1; S.hand = false; past = []; next = []; act = 0; D.forEach((_, k) => seat(k)); realign();
  document.body.classList.remove('vuoto'); fitView(); show(); place(true); past = []; refresh(); look('under');
}
const cur = () => S.mags[S.sel] && into(S.mags[S.sel]);            // copia, in coordinate del pezzo mostrato
const edit = f => { const g = cur(); if (g) { f(g); S.mags[S.sel] = back(g); S.hand = true; } };
const MSG = { mag: 'Trascina un magnete per spostarlo.', face: 'Gira il pezzo e clicca la faccia che poggerà sul piatto.' };
let hintT; function hint(t, stay) { $('hint').textContent = t || MSG[tool]; $('hint0').textContent = t || ''; clearTimeout(hintT); if (t && !stay) hintT = setTimeout(() => hint(), 5000); }

/* ---------- magneti nella vista ---------- */
function paint() {
  discs.children.slice().forEach(o => { discs.remove(o); o.geometry.dispose(); o.material.dispose(); });
  const part = D[act].part;
  seen().forEach((g, i) => {
    const p = plans[i], bad = issues[i]?.some(e => e.level === 'err');
    const add = (geo, color, op, ord) => { const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthTest: false, side: THREE.DoubleSide })); o.renderOrder = ord; o.position.set(g.x, g.y, ord === 3 ? p.z0 : p.z0 + g.t / 2); o.userData.i = i; discs.add(o); };
    add(new THREE.CylinderGeometry(g.d / 2, g.d / 2, g.t, 48).rotateX(Math.PI / 2), g.n ? 0xc81e2e : 0x1f5fae, .82, 2);
    if (i === S.sel || bad) add(new THREE.RingGeometry(p.r + .25, p.r + .25 + Math.max(.5, part.size[0] / 130), 64), bad ? 0xc81e2e : 0x1d1a16, 1, 3);
  });
  const v = []; if (D[1]) for (const q of (act ? C.polysToB : C.polysToA)(D[1 - act].face, S.al)) q.forEach((p, i) => { const r = q[(i + 1) % q.length]; v.push(p[0], p[1], -.05, r[0], r[1], -.05); });
  mate.geometry.dispose(); mate.geometry = new THREE.BufferGeometry(); mate.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); mate.visible = v.length > 0;
  draw();
}

/* ---------- pannello ---------- */
const row = (tag, kids, props = {}) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
function fill(id, v) { const e = $(id); if (document.activeElement !== e || e.dataset.done) { e.value = v; delete e.dataset.done; } }
function panel() {
  const g = cur(), src = g || cfg, { part, solid, name, objects } = D[act], two = !!D[1], ready = D.every(d => d.solid);
  $('presets').replaceChildren(...PRE.map(([d, t]) => { const b = row('button', [`${d}×${t}`], { onclick: () => all(d, t) }); b.setAttribute('aria-pressed', S.mags.length ? S.mags.every(m => m.d === d && m.t === t) : cfg.d === d && cfg.t === t); return b; }));
  fill('d', src.d); fill('t', src.t); fill('x', g ? +g.x.toFixed(2) : ''); fill('y', g ? +g.y.toFixed(2) : '');
  $('x').disabled = $('y').disabled = !g; $('acts').querySelectorAll('button').forEach(b => b.disabled = !g);
  $('pol').textContent = g && !g.n ? 'Polo S verso il basso' : 'Polo N verso il basso';
  $('list').replaceChildren(...seen().map((m, i) => {
    const e = [...issues[i], ...(other[i] || []).map(q => ({ ...q, text: `Pezzo ${'AB'[1 - act]}: ${q.text.toLowerCase()}` }))].sort((a, b) => (b.level === 'err') - (a.level === 'err')), s = row('small', [e.length ? e[0].text : `${it(m.x, 1)} ; ${it(m.y, 1)}`], { className: e[0]?.level || '' });
    const b = row('button', [`${i + 1}. ${it(m.d)}×${it(m.t)} ${m.n ? 'N' : 'S'}`, s], { onclick: () => { S.sel = i; refresh(); } }); b.setAttribute('aria-pressed', i === S.sel); return row('li', [b]);
  }));
  const ps = C.pauses(plans);
  const pn = [...new Set(ps.map(p => p.layer))].join(', ');
  $('pausetitle').textContent = !ps.length ? 'Nessun magnete, nessuna pausa' : ps.length === 1 ? `Pausa al layer ${pn}` : `Pause ai layer ${pn}`; $('steps').hidden = !ps.length; $('pl').textContent = pn;
  const nm = S.mags.length === 1 ? 'il magnete' : 'i magneti';
  $('polo').textContent = two ? `Quando si ferma, inserisci ${nm} e riprendi. Per non sbagliare verso, impila tutti i magneti e segna con un pennarello la faccia sopra di ognuno: nel pezzo A il segno va in basso, nel pezzo B in alto.` : `Quando si ferma, inserisci ${nm} e riprendi.`;
  $('pauses').replaceChildren(...ps.map(p => row('li', [`Layer ${p.layer}: ${p.count === 1 ? 'inserisci 1 magnete' : `inserisci ${p.count} magneti`} quando la stampa si ferma a ${mm(p.done)} mm.`])));
  for (const k of ['h1', 'h', 'skin', 'gapD', 'gapZ', 'wall']) fill(k, cfg[k]);
  $('who').hidden = $('pair').hidden = !two; $('addb').hidden = two; $('p0').setAttribute('aria-pressed', act === 0); $('p1').setAttribute('aria-pressed', act === 1);
  $('auto').querySelectorAll('button').forEach(b => b.disabled = !ready);
  $('auto').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', !S.hand && +b.value === want));
  $('autonote').textContent = !ready ? 'Un file ha la mesh aperta: metti i magneti cliccando sul pezzo.' : !S.mags.length ? '' : S.hand ? 'Posizioni cambiate a mano. Premi un numero per rifarle.' : S.mags.length < want ? `Qui ce ne stanno solo ${S.mags.length}.` : '';
  const fit = two && ready ? Math.round(C.overlap(M, D[0].face, D[1].face, S.al) * 100) : 0;
  $('pairnote').textContent = !two ? 'Un pezzo solo.' : !ready ? 'Un file ha la mesh aperta: non riesco ad allineare i pezzi da solo.' : fit > 90 ? 'I due pezzi combaciano. I magneti sono in entrambi, già con i poli opposti.' : fit > 30 ? `Le due facce combaciano al ${fit}%. La linea blu è il contorno dell’altro pezzo.` : 'Non trovo due facce piane che combaciano. Sceglile in Regola a mano.';
  fill('ox', +S.al.x.toFixed(2)); fill('oy', +S.al.y.toFixed(2));
  $('objbox').hidden = objects.length < 2; if (objects.length > 1 && $('obj').list !== objects) { $('obj').list = objects; $('obj').replaceChildren(...objects.map((o, i) => new Option(o.name, i))); } if (objects.length > 1) $('obj').value = D[act].pick || 0;
  $('undo').disabled = !past.length; $('redo').disabled = !next.length;
  $('info').textContent = `${name}: ${part.size.map(v => it(v, 1)).join(' × ')} mm`;
  const iss = two ? (act ? [other, issues] : [issues, other]) : [issues], bad = iss.map(q => q.some(e => e.some(w => w.level === 'err')));
  $('warn').textContent = [bad.some(Boolean) ? `Correggi i magneti segnati in rosso${two ? ` nel pezzo ${bad.map((b, k) => b ? 'AB'[k] : '').filter(Boolean).join(' e ')}` : ''}.` : '', !ready ? 'Non posso controllare gli spessori: verifica l’anteprima in Bambu Studio.' : ''].filter(Boolean).join(' ');
  const same = prof && Math.abs(prof.h - cfg.h) < 1e-6 && Math.abs(prof.h1 - cfg.h1) < 1e-6, high = k => planOf(k).some(p => p.pauseZ > D[k].part.size[2] + 1e-3);
  [['stl', 'mf'], ['stlb', 'mfb']].forEach(([x, y], k) => { $(x).hidden = $(y).hidden = !D[k]; if (!D[k]) return; const ok = S.mags.length && !bad[k] && !high(k); $(x).disabled = !ok; $(y).disabled = !ok || !same || prof.byObject; $(x).textContent = 'Scarica ' + (two ? `pezzo ${'AB'[k]}, STL` : 'STL'); $(y).textContent = 'Scarica ' + (two ? `pezzo ${'AB'[k]}, 3MF` : '3MF'); });
  $('mfwhy').textContent = !prof ? 'Così salti il passaggio della pausa. Serve una volta sola un progetto qualsiasi salvato da Bambu Studio con la tua stampante.' :
    prof.byObject ? 'Questo profilo stampa per oggetto e le pause non funzionano: passa a “per layer” in Bambu Studio e ricarica il profilo.' :
    !same ? `Il profilo salvato usa layer ${it(prof.h1)} e ${it(prof.h)} mm: riporta qui gli stessi valori o carica un altro profilo.` :
    `Profilo: ${prof.printer}, ${prof.process || 'layer ' + it(prof.h) + ' mm'}.`;
  $('prof').textContent = prof ? 'Cambia profilo Bambu' : 'Carica profilo da un progetto Bambu';
  section();
}
function section() {
  const v = $('sec'), W = v.clientWidth, H = 210, i = S.sel >= 0 ? S.sel : 0, g = S.mags[i] && into(S.mags[i]), p = plans[i]; v.style.display = g ? '' : 'none'; if (!g || !W) return;
  const first = C.layerAt(p.floor, cfg), n = p.n1 - first + 4, y = k => H - 8 - (k - first) * (H - 16) / n, zy = z => { let k = first; while (k < p.n1 && C.zOf(k + 1, cfg) <= z + 1e-6) k++; const a = C.zOf(k, cfg), b = C.zOf(k + 1, cfg); return y(k + (z - a) / (b - a)); };
  const x0 = 0, x1 = W * .62, pw = x1 * .56, px = (x1 - pw) / 2, mw = pw - 8, mx = px + 4, k0 = first + cfg.skin, sw = Math.max(.6, Math.min(1.5, 60 / n)); let s = '';
  for (let k = first; k < p.n1 + 3; k++) { const a = y(k + 1), h = y(k) - a - sw, hole = k >= k0 && k < p.n1; const r = (x, w) => `<rect x="${x}" y="${a}" width="${w}" height="${Math.max(h, .5)}" fill="var(${k >= p.n1 ? '--line' : '--bed'})"/>`; s += hole ? r(x0, px) + r(px + pw, x1 - px - pw) : r(x0, x1); }
  const b = zy(p.z0), t = zy(p.z0 + g.t), m = (b + t) / 2, half = (yy, hh, n) => `<rect x="${mx}" y="${yy}" width="${mw}" height="${hh}" fill="${n ? '#c81e2e' : '#1f5fae'}"/><text x="${mx + mw / 2}" y="${yy + hh / 2 + 5}" text-anchor="middle" style="fill:#fff;font-weight:700">${n ? 'N' : 'S'}</text>`;
  s += half(t, m - t, !g.n) + half(m, b - m, g.n);
  const yp = y(p.n1), tx = x1 + 12;
  s += `<line x1="0" x2="${W}" y1="${yp - sw / 2}" y2="${yp - sw / 2}" stroke="var(--red)" stroke-width="2.5"/><text x="${tx}" y="${yp - 8}" style="font-weight:700">Pausa</text><text x="${tx}" y="${yp + 17}">a ${mm(p.z1)} mm</text>`;
  s += `<text x="${tx}" y="${m + 14}">Tasca ø ${it(p.r * 2)}</text><text x="${tx}" y="${H - 10}">Sotto: ${mm(p.z0 - p.floor)} mm</text>`;
  v.innerHTML = s;
}
const roSec = new ResizeObserver(() => D[act]?.part && section()); roSec.observe($('sec').parentElement);

/* ---------- azioni ---------- */
function size(d, t) { cfg.d = d; cfg.t = t; store.set('cfg', cfg); commit(() => edit(g => { g.d = d; g.t = t; })); }
// Dai pulsanti: misura per tutti. Se non sono stati toccati a mano, ricalcola le posizioni.
function all(d, t) { cfg.d = d; cfg.t = t; store.set('cfg', cfg); if (S.hand || !D.every(q => q.solid)) commit(() => S.mags.forEach(g => { g.d = d; g.t = t; })); else place(); }
const num = (id, fn) => $(id).addEventListener('change', e => { const el = e.target, v = parseFloat(el.value); el.dataset.done = 1; if (isFinite(v) && v >= (el.min === '' ? -1e4 : +el.min) && v <= (el.max === '' ? 1e4 : +el.max)) fn(v); else hint('Valore non valido, ho rimesso quello di prima.'); refresh(); });
num('d', v => size(v, (cur() || cfg).t)); num('t', v => size((cur() || cfg).d, v));
for (const k of ['x', 'y']) num(k, v => commit(() => edit(g => { g[k] = v; })));
for (const k of ['h1', 'h', 'skin', 'gapD', 'gapZ', 'wall']) num(k, v => { cfg[k] = k === 'skin' ? Math.round(v) : v; store.set('cfg', cfg); if (!S.hand && S.mags.length) place(); });
const spread = pts => commit(() => { S.hand = true; const g = cur(), at = (x, y) => seen().some(m => Math.hypot(m.x - x, m.y - y) < .05); for (const [x, y] of pts(g)) if (!at(x, y)) S.mags.push(back({ ...g, x, y })); });
$('mx').onclick = () => spread(g => [[-g.x, g.y]]); $('my').onclick = () => spread(g => [[g.x, -g.y]]); $('four').onclick = () => spread(g => [[-g.x, g.y], [g.x, -g.y], [-g.x, -g.y]]);
$('center').onclick = () => commit(() => edit(g => { g.x = g.y = 0; }));
$('pol').onclick = () => commit(() => edit(g => { g.n = !g.n; }));
const remove = () => cur() && commit(() => { S.hand = true; S.mags.splice(S.sel, 1); S.sel = Math.min(S.sel, S.mags.length - 1); }); $('del').onclick = remove;
$('undo').onclick = () => travel(past, next); $('redo').onclick = () => travel(next, past);
const COUNT = [[1, '1 al centro'], [2, '2'], [3, '3'], [4, '4'], [6, '6'], [8, '8']];
function place(first) {
  if (!D.every(d => d.solid)) return;
  const go = (d, t) => C.autoPlace(M, { solidA: D[0].solid, solidB: D[1]?.solid, al: S.al }, { d, t }, want, cfg), north = S.mags[0]?.n ?? true;
  let d = cfg.d, t = cfg.t, r = go(d, t);
  if (first && !r.pts.length) for (const [a, b] of [...PRE].sort((p, q) => q[0] * q[0] * q[1] - p[0] * p[0] * p[1])) if (a * a * b < cfg.d * cfg.d * cfg.t && (r = go(a, b)).pts.length) { d = a; t = b; break; }
  commit(() => { S.mags = r.pts.map(p => ({ ...p, d, t, n: north })); S.sel = S.mags.length ? 0 : -1; S.hand = false; });
  if (!r.pts.length) hint(`Un magnete ${it(cfg.d)}×${it(cfg.t)} qui non ci sta. Prova una misura più piccola.`);
  else if (d !== cfg.d || t !== cfg.t) hint(`Il ${it(cfg.d)}×${it(cfg.t)} non ci sta: ho usato il ${it(d)}×${it(t)}.`); else hint(want === 1 && r.off > 1 ? 'Al centro non c’è abbastanza materiale: ho scelto il punto valido più vicino.' : '');
}
$('auto').append(...COUNT.map(([n, t]) => row('button', [t], { value: n, onclick: () => { want = n; place(); refresh(); } })));
const flip = k => { act = k; show(); refresh(); look('under'); }; $('p0').onclick = () => flip(0); $('p1').onclick = () => flip(1);
$('turn').onclick = () => commit(() => { const a = (S.al.a + 1) % 4, ca = D[0].solid ? C.centroid(D[0].face) : { x: 0, y: 0 }, was = C.toB(ca, S.al), now = C.toB(ca, { a, x: 0, y: 0 }); S.al = { a, x: +(was.x - now.x).toFixed(3), y: +(was.y - now.y).toFixed(3) }; });
$('realign').onclick = () => arrange();
$('dropb').onclick = () => { D[1].solid?.delete(); D.length = 1; S.al = AL0; arrange(); };
num('ox', v => commit(() => { S.al = { ...S.al, x: v }; })); num('oy', v => commit(() => { S.al = { ...S.al, y: v }; }));
const setTool = t => { tool = t; $('t-mag').setAttribute('aria-pressed', t === 'mag'); $('t-face').setAttribute('aria-pressed', t === 'face'); hint(); };
$('t-mag').onclick = () => setTool('mag'); $('t-face').onclick = () => setTool('face');
$('v-under').onclick = () => look('under'); $('v-top').onclick = () => look('top'); $('v-iso').onclick = () => look('iso');
addEventListener('keydown', e => {
  const typing = e.target.matches?.('input,select');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? travel(next, past) : travel(past, next); }
  if (e.target !== gl || !cur()) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (m) { e.preventDefault(); const s = e.shiftKey ? 5 : .5; commit(() => edit(g => { g.x += m[0] * s; g.y += m[1] * s; })); }
});

/* ---------- puntatore ---------- */
const ray = new THREE.Raycaster(), grab = r => Math.abs(r) < .75 ? 0 : Math.round(r * 2) / 2; let down = null;
const aim = e => { cam.updateMatrixWorld(); const r = gl.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); };
gl.addEventListener('pointerdown', e => {
  if (!D[act] || e.button) return; aim(e); down = { x: e.clientX, y: e.clientY, moved: false };
  const h = tool === 'mag' && ray.intersectObjects(discs.children)[0];
  if (h) { const i = h.object.userData.i, z = plans[i].z0, pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), p = ray.ray.intersectPlane(pl, new THREE.Vector3()); S.sel = i; Object.assign(down, { i, pl, before: snap(), dx: p ? cur().x - p.x : 0, dy: p ? cur().y - p.y : 0 }); refresh(); }
}, true);
// In cattura e prima di OrbitControls: trascinare un magnete non ruota la vista.
gl.addEventListener('pointerdown', e => { if (down?.i !== undefined) { orb.enabled = false; gl.setPointerCapture(e.pointerId); gl.focus({ preventScroll: true }); } }, true);
gl.addEventListener('pointermove', e => {
  if (!down) return; if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true;
  if (down.i === undefined || !down.moved) return; aim(e); const p = ray.ray.intersectPlane(down.pl, new THREE.Vector3()); if (!p) return;
  const g = into(S.mags[down.i]); g.x = grab(p.x + down.dx); g.y = grab(p.y + down.dy); S.mags[down.i] = back(g); S.hand = true; replan(); paint(); fill('x', g.x); fill('y', g.y);
});
const drop = () => { if (down?.i !== undefined && down.moved && down.before !== snap()) { past.push(down.before); next = []; } if (down?.i !== undefined) refresh(); down = null; orb.enabled = true; };
gl.addEventListener('pointercancel', drop);
gl.addEventListener('pointerup', e => {
  const d = down; drop(); if (!d || d.moved || d.i !== undefined) return; aim(e);
  const h = ray.intersectObject(body)[0]; if (!h) return; const n = h.face.normal.clone(); if (n.dot(ray.ray.direction) > 0) n.negate();
  if (tool === 'face') {
    const q = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, 0, -1))).multiply(rotM(S.rots[act])), a = q.elements;
    commit(() => { S.rots[act] = [a[0], a[1], a[2], a[4], a[5], a[6], a[8], a[9], a[10]]; S.mags = []; S.sel = -1; S.hand = false; seat(act); realign(); show(); }); setTool('mag'); place(); look('under'); return;
  }
  if (n.z > -.999) { hint('I magneti vanno sulla faccia sotto. Premi “Da sotto” per vederla.'); return; }
  commit(() => { S.hand = true; S.mags.push(back({ x: grab(h.point.x), y: grab(h.point.y), d: cfg.d, t: cfg.t, n: cur()?.n ?? act === 0 })); S.sel = S.mags.length - 1; });
});
const rotM = r => new THREE.Matrix4().set(r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, 0, 0, 0, 1);

/* ---------- file ---------- */
function useProfile(p) { prof = p; cfg.h = p.h; cfg.h1 = p.h1; store.set('prof', p); store.set('cfg', cfg); }
async function load(f, k) {
  const buf = await f.arrayBuffer(), nm = f.name.replace(/\.(stl|3mf)$/i, ''); let list, p = null;
  if (/\.3mf$/i.test(f.name)) { const r = C.parse3MF(buf, unzipSync); list = r.objects; p = r.profile; if (!list.length) throw Error(`In ${f.name} non ci sono oggetti da stampare.`); }
  else if (/\.stl$/i.test(f.name)) list = [{ name: nm, parts: [{ ...C.parseSTL(buf), kind: 'normal_part' }] }];
  else throw Error('Servono file .stl o .3mf.');
  const m = C.mergeParts(M, list[0].parts); if (p) useProfile(p);
  return () => setBase(k, m, list.length > 1 ? list[0].name : nm, list);
}
// Da zero: uno o due file. Con add=true il file diventa il secondo pezzo.
async function openFiles(files, add) {
  files = [...files]; if (!files.length || !M) return; hint('Preparo tutto…', true); await new Promise(r => setTimeout(r, 40));
  try {
    const from = add ? 1 : 0, ready = []; for (const [i, f] of files.slice(0, 2 - from).entries()) ready.push(await load(f, from + i));
    if (!add) { D.forEach(d => d.solid?.delete()); D = []; } ready.forEach(f => f()); arrange();
    if (files.length > 2 - from) hint('Ho aperto solo i primi due file.');
    else if (pairMode && !D[1]) hint('Ora aggiungi il secondo pezzo dal pannello.');
    else if (D.some(d => d.objects[d.pick || 0]?.parts.length > 1)) hint('Le parti di ogni oggetto vengono unite: i colori diversi non passano nel file finale.');
  } catch (e) { hint(e.message && !/invalid|undefined|null/i.test(e.message) ? e.message : 'Non riesco a leggere questo file. Prova a riesportarlo.'); }
}
let pairMode = false;
const pick = two => { pairMode = two; $('file').multiple = two; $('file').click(); };
$('go2').onclick = () => pick(true); $('go1').onclick = () => pick(false); $('open').onclick = () => location.reload();
$('file').onchange = e => { openFiles([...e.target.files]); e.target.value = ''; };
$('demo').onclick = async () => { hint('Apro l’esempio…', true); try { openFiles(await Promise.all(['A', 'B'].map(async k => { const r = await fetch(`./esempio-${k}.stl`); if (!r.ok) throw 0; return new File([await r.blob()], `balena-${k}.stl`); }))); } catch { hint('Non riesco a scaricare l’esempio. Controlla la connessione.'); } };
$('obj').onchange = e => { const i = +e.target.value, k = act, list = D[k].objects; try { setBase(k, C.mergeParts(M, list[i].parts), list[i].name, list); D[k].pick = i; arrange(); flip(k); } catch (x) { hint(x.message); } };
$('addb').onclick = () => $('bfile').click(); $('bfile').onchange = e => { openFiles([...e.target.files], true); e.target.value = ''; };
$('prof').onclick = () => $('pfile').click();
$('pfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const z = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: q => /project_settings\.config$|3dmodel\.model$/.test(q.name) }), t = k => z[k] ? new TextDecoder().decode(z[k]) : ''; const p = C.readProfile(t('Metadata/project_settings.config'), t('3D/3dmodel.model')); if (!p) throw 0; useProfile(p); if (!S.hand) place(); refresh(); hint('Profilo salvato. I layer ora sono quelli del progetto.'); }
  catch { hint('Questo file non contiene un profilo di Bambu Studio. Salvalo con File > Salva progetto.'); }
};
addEventListener('dragover', e => { e.preventDefault(); $('view').classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('view').classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); $('view').classList.remove('drop'); pairMode = false; openFiles([...e.dataTransfer.files], D.length === 1 && e.dataTransfer.files.length === 1); });

async function save(ext, k) {
  try {
    const { part, solid, name } = D[k], pl = planOf(k), m = C.carve(M, solid, part, seen(k), pl), nm = (name.replace(/[\\/:*?"<>|]/g, '-') || 'pezzo') + '-magneti';
    const data = ext === 'stl' ? C.writeSTL(m) : C.write3MF(m, nm, prof, C.pauses(pl), zipSync);
    await saver(`${nm}.${ext}`, new Blob([data])); hint(ext === 'stl' ? `${nm} scaricato. Ricorda la pausa al layer ${C.pauses(pl).map(p => p.layer).join(', ')}.` : '3MF pronto: aprilo come progetto e controlla la pausa nell’anteprima.');
  } catch (e) { hint('Errore durante l’export: ' + e.message); }
}
$('stl').onclick = () => save('stl', 0); $('stlb').onclick = () => save('stl', 1); $('mf').onclick = () => save('3mf', 0); $('mfb').onclick = () => save('3mf', 1);
async function saver(n, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
// Su iOS "accept" con .stl/.3mf rende i file grigi e non selezionabili.
if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) for (const id of ['file', 'bfile', 'pfile']) $(id).removeAttribute('accept');

/* ---------- avvio ---------- */
try {
  M = await Module({ locateFile: f => new URL('./lib/' + f, import.meta.url).href }); M.setup();
  for (const id of ['go1', 'go2', 'demo']) $(id).disabled = false; $('hint0').textContent = '';
} catch (e) { hint('Il motore 3D non è partito. Ricarica la pagina o prova con un altro browser.', true); console.error(e); }
