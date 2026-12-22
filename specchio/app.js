// Pagina: testo -> lettere e mascherina (geometria.js), anteprima three.js, download (progetto.js).
import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import Module from './lib/manifold.js';
import { DEFAULTS, Z, AREA, buildText, blankPlate, buildPlate, letterSolid } from './geometria.js';
import { toSTL, readZip, readMesh, buildProject } from './progetto.js';
import { initI18n, t, isEn } from './i18n.js';
import * as EN from './i18n-en.js';

initI18n(EN);
const $ = (id) => document.getElementById(id);
const fmt = (v, d = 1) => (isEn ? v.toFixed(d) : v.toFixed(d).replace('.', ','));
const radio = (n) => document.querySelector(`input[name=${n}]:checked`);
const UI = { ...DEFAULTS, cBody: '#0086d6', cPlate: '#17171a', cKeys: '#a5a5a5', cW1: '#c9c9cc', cW2: '#e8c27a', rainbow: true };
const RAINBOW = ['#e5484d', '#8e5bd0', '#7cc142', '#f2c12e', '#26a9a5'];
const store = {
  get() { try { return JSON.parse(localStorage.getItem('specchio.params')) || {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem('specchio.params', JSON.stringify(v)); } catch { /* storage bloccato */ } },
};

// ---------------------------------------------------------------- parametri
const FIELDS = { text1: 's', text2: 's', join1: 'c', join2: 'c', twoLines: 'c', rainbow: 'c', size: 'n', gap: 'n', clearance: 'n', cBody: 's', cPlate: 's', cKeys: 's', cW1: 's', cW2: 's' };
function read() {
  const p = {};
  for (const [k, ty] of Object.entries(FIELDS)) p[k] = ty === 'c' ? $(k).checked : ty === 'n' ? +$(k).value : $(k).value;
  p.style1 = +radio('style1').value; p.style2 = +radio('style2').value;
  return p;
}
function write(p) {
  for (const [k, ty] of Object.entries(FIELDS)) if (ty === 'c') $(k).checked = p[k]; else $(k).value = p[k];
  for (const k of ['style1', 'style2']) (document.querySelector(`input[name=${k}][value="${p[k]}"]`) || {}).checked = true;
}

// ---------------------------------------------------------------- scena (piano XY = fronte, Z verso chi guarda)
const viewer = $('viewer');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
viewer.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x26262c);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 4000);
const controls = new OrbitControls(camera, renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x55555f, 1.7));
for (const [x, y, z, i] of [[-120, 160, 220, 2], [140, -40, 160, 0.7]]) { const l = new THREE.DirectionalLight(0xffffff, i); l.position.set(x, y, z); scene.add(l); }
const mat = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.03, ...o });
const M = { body: mat(), plate: mat(), keys: mat(), led: mat({ color: 0xd02a2a }), mirror: mat({ color: 0xb9c6d2, roughness: 0.18, metalness: 0.6 }), w1: mat(), w2: mat(), rb: RAINBOW.map((c) => mat({ color: c })) };
const POS = { plate: [0, 53.87, 3.75] }; // la mascherina nella sua sede
const G = { body: new THREE.Group(), keys: new THREE.Group(), plate: new THREE.Group(), text: new THREE.Group(), marks: new THREE.Group(), mirror: new THREE.Group() };
for (const g of Object.values(G)) scene.add(g);
const mirror = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 1), M.mirror);
mirror.position.set(0, 54.62, 1.7); G.mirror.add(mirror);

function geom({ vertProperties: V, triVerts: T, numProp: np }) {
  const a = new Float32Array(T.length * 3);
  for (let i = 0; i < T.length; i++) for (let k = 0; k < 3; k++) a[3 * i + k] = V[T[i] * np + k];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.computeVertexNormals();
  return g;
}
const add = (grp, mesh, m, at = [0, 0, 0]) => { const o = new THREE.Mesh(geom(mesh), m); o.position.set(...at); grp.add(o); return o; };
const clear = (g) => { for (const c of [...g.children]) { g.remove(c); c.geometry.dispose(); } };

let dirty = true;
const redraw = () => { dirty = true; };
controls.addEventListener('change', redraw);
renderer.setAnimationLoop(() => { if (dirty) { dirty = false; renderer.render(scene, camera); } });
let view = 'text';
function aim(cam, v) {
  const open = v === 'open';
  const c = v === 'text' ? [0, POS.plate[1] + AREA.cy + 9, 5] : [0, 0, open ? 18 : 0];
  const w = v === 'text' ? 118 : 150, h = v === 'text' ? 52 : 252;
  const f = Math.tan((cam.fov * Math.PI) / 360), d = Math.max(h / 2 / f, w / 2 / f / cam.aspect) * 1.08;
  const dir = v === 'text' ? [0, -0.22, 1] : open ? [-0.75, -0.55, 0.85] : [-0.22, -0.18, 1];
  const n = Math.hypot(...dir);
  cam.position.set(...dir.map((q, i) => c[i] + (q / n) * d));
  return new THREE.Vector3(...c);
}
function setView(v) {
  view = v;
  const o = v === 'open' ? 1 : 0;
  G.mirror.position.z = 14 * o; G.plate.position.set(POS.plate[0], POS.plate[1], POS.plate[2] + 32 * o);
  G.text.position.set(POS.plate[0], POS.plate[1], POS.plate[2] + 48 * o); G.marks.position.copy(G.text.position); G.keys.position.z = 20 * o;
  controls.target.copy(aim(camera, v)); controls.update(); redraw();
}
let first = true;
new ResizeObserver(() => {
  const w = viewer.clientWidth, h = viewer.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (first) { first = false; setView(view); }
  redraw();
}).observe(viewer);

// ---------------------------------------------------------------- costruzione
const S = { wasm: null, font: null, blank: null, template: null, plate: null, pieces: [], busy: false };
const setStatus = (m, err = false) => { $('status').textContent = m; $('status').classList.toggle('err', err); };
function paint(p) {
  M.body.color.set(p.cBody); M.plate.color.set(p.cPlate); M.keys.color.set(p.cKeys); M.w1.color.set(p.cW1); M.w2.color.set(p.cW2);
  let n = 0;
  for (const o of G.text.children) o.material = o.userData.word === 0 ? M.w1 : p.rainbow ? M.rb[n++ % M.rb.length] : M.w2;
  redraw();
}
function labels(p) {
  $('sizeOut').textContent = `${p.size}%`; $('gapOut').textContent = `${fmt(p.gap)} mm`; $('clearanceOut').textContent = `${fmt(p.clearance, 2)} mm`;
}
function build() {
  const p = read();
  labels(p); store.set(p);
  if (!S.blank) return;
  try {
    const r = buildText(S.wasm, S.font, p);
    S.plate = buildPlate(S.blank, r).getMesh();
    S.pieces = [];
    clear(G.plate); clear(G.text);
    add(G.plate, S.plate, M.plate);
    for (const w of r.words) for (const pc of w.pieces) {
      const parts = pc.letters.filter((l) => !l.cs.isEmpty()).map((l) => ({ name: l.ch, mesh: letterSolid(l.cs).getMesh() }));
      const bs = pc.letters.map((l) => l.full.bounds());
      const box = { min: [0, 1].map((k) => Math.min(...bs.map((b) => b.min[k]))), max: [0, 1].map((k) => Math.max(...bs.map((b) => b.max[k]))) };
      S.pieces.push({ name: pc.name, line: w.index, parts, box });
      for (const q of parts) add(G.text, q.mesh, M.w1, [0, 0, Z.floor]).userData.word = w.index;
    }
    paint(p);
    const warn = [...r.warnings];
    if (r.missing.size) warn.unshift(`Caratteri non disponibili, saltati: ${[...r.missing].join(' ')}`);
    $('warnings').replaceChildren(...warn.map((w) => { const li = document.createElement('li'); li.textContent = w; return li; }));
    $('sizeTxt').textContent = r.words.length ? `${fmt(r.width)} mm · ${S.pieces.length} ${t(S.pieces.length === 1 ? 'pezzo' : 'pezzi')}` : '';
    $('dl3mf').disabled = !S.template; $('dlPlate').disabled = false; $('dlText').disabled = !S.pieces.length;
    setStatus(t('Pronto'));
  } catch (e) {
    console.error(e);
    for (const id of ['dl3mf', 'dlPlate', 'dlText']) $(id).disabled = true;
    setStatus(t('Non riesco a costruire questa scritta'), true);
  }
}
let timer = 0;
const later = (ms) => { clearTimeout(timer); timer = setTimeout(build, ms); };
const COL = new Set(['cBody', 'cPlate', 'cKeys', 'cW1', 'cW2', 'rainbow']);
for (const el of document.querySelectorAll('.panel input')) el.addEventListener('input', () => { if (COL.has(el.id)) { const p = read(); store.set(p); paint(p); } else { labels(read()); later(60); } });
for (const el of document.querySelectorAll('input[name=view]')) el.addEventListener('change', () => setView(el.value));

// ---------------------------------------------------------------- download
function save(data, name, type) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const words = () => [read().text1, read().text2].map((s) => s.trim().toUpperCase()).filter(Boolean).join(' ');
const slug = () => words().normalize('NFD').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'liscio';
async function thumb() { // miniatura quadrata per il file
  const rt = 512, r2 = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const cam = camera.clone(), v = view;
  try {
    r2.setSize(rt, rt, false); cam.aspect = 1; cam.updateProjectionMatrix();
    setView('all'); cam.lookAt(aim(cam, 'all')); r2.render(scene, cam);
    const b = await new Promise((ok) => r2.domElement.toBlob(ok, 'image/png'));
    return new Uint8Array(await b.arrayBuffer());
  } finally { r2.dispose(); r2.forceContextLoss(); setView(v); }
}
$('dl3mf').onclick = async () => {
  if (S.busy) return;
  clearTimeout(timer); build();
  if ($('dl3mf').disabled) return;
  S.busy = true; $('dl3mf').disabled = true; setStatus(t('Preparo il file…'));
  try {
    const blob = await buildProject(S.template, S.plate, S.pieces, { title: `${t('Specchio')} ${words()}`.trim(), thumb: await thumb() });
    save(blob, `specchio-${slug()}.3mf`); setStatus(t('Pronto'));
  } catch (e) { console.error(e); setStatus(t('Non riesco a creare il file'), true); }
  S.busy = false; $('dl3mf').disabled = false;
};
$('dlPlate').onclick = () => { clearTimeout(timer); build(); save(toSTL([{ ...pick(S.plate), at: [0, 0, 1.5] }]), `mascherina-${slug()}.stl`, 'model/stl'); };
$('dlText').onclick = () => { clearTimeout(timer); build(); save(toSTL(S.pieces.flatMap((q) => q.parts.map((x) => pick(x.mesh)))), `lettere-${slug()}.stl`, 'model/stl'); };
const pick = (m) => ({ vertProperties: m.vertProperties, triVerts: m.triVerts, numProp: m.numProp });

// ---------------------------------------------------------------- avvio
write({ ...UI, ...store.get() }); labels(read()); paint(read());
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; };
(async () => {
  const [wasm, font, plate] = await Promise.all([Module(), get('glifi.json').then((r) => r.json()), get('mascherina.json').then((r) => r.json())]);
  wasm.setup();
  S.wasm = wasm; S.font = font; S.blank = blankPlate(wasm, plate);
  build(); setStatus(t('Carico il modello…'));
  const zip = readZip(new Uint8Array(await (await get('progetto.3mf')).arrayBuffer()));
  const put = async (g, n, m, at) => add(g, await readMesh(zip, n), m, at);
  await Promise.all([
    put(G.body, 53, M.body, [0, 0, 0]), put(G.keys, 30, M.keys, [-39, -39.38, 2.25]), put(G.keys, 25, M.keys, [50, -34.38, 2.25]),
    put(G.keys, 26, M.keys, [24.98, -42.88, 2.25]), put(G.keys, 38, M.keys, [-9.01, -79.32, 2.25]), put(G.keys, 39, M.keys, [9.01, -79.32, 2.25]),
    put(G.marks, 35, M.led, [-55.3, 20.95, Z.floor + 0.775]), ...[-51, -47.5, -44].map((x) => put(G.marks, 37, M.keys, [x, 20.95, Z.floor + 0.775])),
  ]);
  S.template = zip; build();
})().catch((e) => { console.error(e); setStatus(t('Errore nel caricamento, ricarica la pagina'), true); });
