import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { STLLoader } from './lib/STLLoader.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { initI18n } from './i18n.js';
import * as EN from './i18n-en.js';

initI18n(EN); // prima di tutto: traduce anche quello che il codice scrive dopo

/* ---------- Da personalizzare: colori e combinazioni ---------- */

const PALETTE = [
  ['Bianco', '#f5f5f2'], ['Grigio', '#9a9da1'], ['Nero', '#1e1e20'], ['Marrone', '#7a4a2b'],
  ['Rosso', '#d3261b'], ['Arancione', '#ff5a13'], ['Giallo', '#f7c81e'], ['Crema', '#f3e3b8'],
  ['Verde scuro', '#1d6b45'], ['Verde', '#3bab4a'], ['Lime', '#b4d92f'], ['Menta', '#94dcc0'],
  ['Turchese', '#12a5a8'], ['Celeste', '#8fcdf0'], ['Azzurro', '#2f8fe0'], ['Blu', '#24469c'],
  ['Viola', '#6a3fa8'], ['Lilla', '#b9a1e3'], ['Magenta', '#c42a80'], ['Rosa', '#f6a5c4'],
  ['Pesca', '#fbb48c'], ['Beige', '#d3bfa2'], ['Sabbia', '#d9d6cf'], ['Antracite', '#45484d'],
];

// scocca, cornice, tasto sinistro, centrale, destro, parete
const COMBOS = [
  ['Azzurro', ['#2f8fe0', '#c42a80', '#f7c81e', '#f7c81e', '#f7c81e', '#d9d6cf']],
  ['Arancio', ['#ff5a13', '#2f6db0', '#f5f5f2', '#f5f5f2', '#f5f5f2', '#d9d6cf']],
  ['Menta', ['#94dcc0', '#f5f5f2', '#f6a5c4', '#f6a5c4', '#f6a5c4', '#fbe4d3']],
  ['Notte', ['#1e1e20', '#6a3fa8', '#b4d92f', '#b4d92f', '#b4d92f', '#b9a1e3']],
  ['Fragola', ['#f6a5c4', '#d3261b', '#f5f5f2', '#f5f5f2', '#f5f5f2', '#cfe6dc']],
  ['Semaforo', ['#f7c81e', '#1e1e20', '#d3261b', '#f5f5f2', '#3bab4a', '#8fcdf0']],
  ['Uva', ['#6a3fa8', '#b4d92f', '#ff5a13', '#ff5a13', '#ff5a13', '#e5dcf5']],
  ['Latte', ['#f5f5f2', '#8fcdf0', '#d3261b', '#f7c81e', '#24469c', '#9fb7a4']],
];

/* ---------- Montaggio: misure in mm ricavate dal file 3MF ---------- */

const MOUNT = {
  body: [0, 0, 0],
  face: [-2.3, 0.45, 13.8],                                    // appoggiata nella sede, a z 11,6
  keys: [[-35, -86.7, 15.1], [-0.85, -95.3, 15.1], [33.35, -86.7, 15.1]], // appoggiati a z 8,8
  mirror: [0, 0, -7.5],                                        // 150 x 150 x 3, contro la battuta a z -6
};
const EXPLODE = { body: 80, face: 160, keys: 215, mirror: 0 }; // spostamento in avanti
const WALL_Z = -36;
const LOOK_Y = -8; // punto inquadrato: un po' sotto il centro, per lasciare posto ai pulsanti

/* ---------- Stato ---------- */

const PARTS = [['body', 'Scocca'], ['face', 'Cornice'], ['keys', 'Tasti'], ['wall', 'Parete']];
const SLOTS = { body: [0], face: [1], keys: [2, 3, 4], wall: [5] };
const KEY_NAMES = ['Tutti', 'Sinistro', 'Centrale', 'Destro'];
const STORE = 'tamagotchi-mirror-colors';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Il link è #scocca-cornice-tasto-tasto-tasto-parete, sei codici esadecimali
const encode = c => c.map(x => x.slice(1)).join('-');
const decode = s => /^#?([0-9a-f]{6}-){5}[0-9a-f]{6}$/i.test(s || '') ? s.replace('#', '').toLowerCase().split('-').map(x => '#' + x) : null;
const stored = () => { try { return localStorage.getItem(STORE); } catch { return null; } };

let colors = decode(location.hash) || decode(stored()) || [...COMBOS[0][1]];
let part = 'body', key = 0;
const past = [];

const slots = () => part === 'keys' && key ? [SLOTS.keys[key - 1]] : SLOTS[part];
const current = () => colors[slots()[0]];
const nameOf = hex => (PALETTE.find(p => p[1] === hex) || [])[0] || hex.toUpperCase();

let lastTag = null;
function setColors(next, tag = null) {
  if (encode(next) === encode(colors)) return;
  // trascinando il selettore colore si crea un solo passo di "Annulla"
  if (!tag || tag !== lastTag) past.push(colors);
  lastTag = tag;
  colors = next;
  refresh(true);
}
const paint = (hex, tag) => { const s = slots(); setColors(colors.map((c, i) => s.includes(i) ? hex : c), tag); };

/* ---------- Pannello ---------- */

const partButtons = PARTS.map(([id, label]) => {
  const dot = el('i'), name = el('span');
  const b = el('button', { id: 'part-' + id, onclick: () => select(id) }, dot, el('b', { textContent: label }), name);
  $('parts').append(b);
  return { id, b, dot, name };
});
const keyButtons = KEY_NAMES.map((n, i) => {
  const b = el('button', { textContent: n, onclick: () => { key = i; lastTag = null; refresh(); } });
  $('keys').append(b);
  return b;
});
const swatches = PALETTE.map(([name, hex]) => {
  const b = el('button', { title: name, ariaLabel: name, onclick: () => paint(hex) });
  b.style.background = hex;
  $('palette').append(b);
  return b;
});
for (const [name, c] of COMBOS) {
  const b = el('button', { onclick: () => setColors([...c]) });
  b.innerHTML = `<svg viewBox="0 0 80 64" aria-hidden="true"><rect width="80" height="64" rx="10" fill="${c[5]}"/>
    <path d="M40 5C53 5 62 20 62 36S52 60 40 60 18 52 18 36 27 5 40 5Z" fill="${c[0]}"/>
    <path d="M27 20l7-2 4-2 7 2 4-1 4 4-1 5 3 6-3 11-6-1-5 3-4-3-4 1-4-3 1-3-3-5 3-7Z" fill="${c[1]}"/>
    <rect x="30" y="21" width="20" height="17" rx="2" fill="#dfe7ec"/>
    <circle cx="33" cy="51" r="2.6" fill="${c[2]}"/><circle cx="40" cy="53" r="2.6" fill="${c[3]}"/><circle cx="47" cy="51" r="2.6" fill="${c[4]}"/></svg>`;
  b.append(name);
  $('combos').append(b);
}

function select(id) { part = id; lastTag = null; refresh(); }

function refresh(save) {
  for (const p of partButtons) {
    const cs = [...new Set(SLOTS[p.id].map(i => colors[i]))];
    p.b.setAttribute('aria-pressed', p.id === part);
    p.dot.style.background = cs.length > 1
      ? `conic-gradient(${SLOTS[p.id].map((i, n) => `${colors[i]} ${n * 120}deg ${n * 120 + 120}deg`).join(',')})` : cs[0];
    p.name.textContent = cs.length > 1 ? 'Colori diversi' : nameOf(cs[0]);
  }
  $('keys').hidden = part !== 'keys';
  keyButtons.forEach((b, i) => b.setAttribute('aria-pressed', i === key));
  $('pal-title').textContent = 'Colore: ' + PARTS.find(p => p[0] === part)[1].toLowerCase();
  const same = slots().every(i => colors[i] === current());
  swatches.forEach((b, i) => b.setAttribute('aria-pressed', same && PALETTE[i][1] === current()));
  $('picker').value = current();
  if (document.activeElement !== $('hex')) { $('hex').value = current().toUpperCase(); $('hex').removeAttribute('aria-invalid'); }
  $('undo').disabled = !past.length;
  if (save) {
    try { localStorage.setItem(STORE, encode(colors)); } catch { /* memoria non disponibile */ }
    try { history.replaceState(null, '', '#' + encode(colors)); } catch { /* pagina incorporata */ }
  }
  applyColors();
}

let toastTimer;
const toast = t => { $('toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').textContent = '', 6000); };

$('picker').oninput = e => paint(e.target.value, 'picker');
$('picker').onchange = () => { lastTag = null; };
$('hex').oninput = e => {
  const v = '#' + e.target.value.trim().replace('#', '').toLowerCase(), ok = /^#[0-9a-f]{6}$/.test(v);
  e.target.setAttribute('aria-invalid', !ok);
  if (ok) paint(v);
};
$('hex').onblur = () => refresh();
$('random').onclick = () => {
  const pick = not => { let c; do c = PALETTE[Math.random() * PALETTE.length | 0][1]; while (not.includes(c)); return c; };
  const b = pick([]), f = pick([b]), k = pick([b, f]);
  setColors([b, f, k, k, k, colors[5]]);
};
$('undo').onclick = () => { colors = past.pop(); lastTag = null; refresh(true); };
$('share').onclick = async () => {
  const url = location.href.split('#')[0] + '#' + encode(colors);
  try { await navigator.clipboard.writeText(url); toast('Link copiato: chi lo apre vede questi colori.'); }
  catch { toast(url); }
};
addEventListener('hashchange', () => { const c = decode(location.hash); if (c) setColors(c); });

/* ---------- Scena 3D ---------- */

let ready = false, dirty = true;
const canvas = $('view'), stage = $('stage');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 10, 6000);
const plastic = () => new THREE.MeshStandardMaterial({ roughness: 0.48 });
const mats = { body: plastic(), face: plastic(), keys: [plastic(), plastic(), plastic()] };
const groups = { body: new THREE.Group(), face: new THREE.Group(), keys: new THREE.Group(), mirror: new THREE.Group() };
scene.add(...Object.values(groups));
const pickable = [];

function applyColors() {
  mats.body.color.set(colors[0]);
  mats.face.color.set(colors[1]);
  mats.keys.forEach((m, i) => m.color.set(colors[2 + i]));
  document.documentElement.style.setProperty('--wall', colors[5]);
  dirty = true;
}

let renderer, controls;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let spread = 0, spreadTo = 0, fly = null;

function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;
  scene.environmentIntensity = 0.5;

  const sun = new THREE.DirectionalLight('#ffffff', 1.75);
  sun.position.set(-260, 420, 620);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 330, bottom: -330, near: 100, far: 1600 });
  sun.shadow.radius = 7;
  sun.shadow.normalBias = 0.8;
  scene.add(sun);
  const rear = new THREE.DirectionalLight('#ffffff', 2);
  rear.position.set(200, 200, -600);
  scene.add(rear);

  // La parete mostra solo l'ombra: il suo colore è lo sfondo della pagina
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.ShadowMaterial({ opacity: 0.26 }));
  wall.position.z = WALL_Z;
  wall.receiveShadow = true;
  scene.add(wall);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !still;
  controls.enablePan = false;
  controls.minDistance = 300;
  controls.maxDistance = 1600;
  controls.addEventListener('change', () => { dirty = true; });
  controls.addEventListener('start', () => { fly = null; });

  new ResizeObserver(resize).observe(stage);
  resize();
  setView(-0.42, 0.1, true);
  requestAnimationFrame(loop);
}

const fit = () => (camera.aspect < 0.9 ? 300 / camera.aspect : 375) / (2 * Math.tan(THREE.MathUtils.degToRad(14))) * (spreadTo ? 1.3 : 1);

function setView(azimuth, elevation, now) {
  const to = { r: fit(), a: azimuth, e: elevation, z: spreadTo ? 85 : 0 };
  const p = camera.position.clone().sub(controls.target), r = p.length() || 1;
  const from = { r, a: Math.atan2(p.x, p.z), e: Math.asin(p.y / r), z: controls.target.z };
  fly = { from, to, t: now || still ? 1 : 0 };
  dirty = true;
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  const before = fit();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  if (!fly && ready) camera.position.sub(controls.target).multiplyScalar(fit() / before).add(controls.target);
  dirty = true;
}

let last = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min((t - last) / 1000, 0.05); last = t;
  if (spread !== spreadTo) {
    spread = still ? spreadTo : THREE.MathUtils.damp(spread, spreadTo, 7, dt);
    if (Math.abs(spread - spreadTo) < 0.002) spread = spreadTo;
    for (const k in groups) groups[k].position.z = EXPLODE[k] * spread;
    dirty = true;
  }
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 0.7);
    const s = 1 - (1 - fly.t) ** 3, m = k => fly.from[k] + (fly.to[k] - fly.from[k]) * s;
    controls.target.set(0, LOOK_Y, m('z'));
    const r = m('r'), a = m('a'), e = m('e');
    camera.position.set(Math.sin(a) * Math.cos(e) * r, LOOK_Y + Math.sin(e) * r, m('z') + Math.cos(a) * Math.cos(e) * r);
    if (fly.t === 1) fly = null;
    dirty = true;
  }
  controls.update();
  if (dirty) { dirty = false; renderer.render(scene, camera); }
}

// Normali morbide sulle curve e nette sugli spigoli. Ogni triangolo pesa quanto la sua
// area, così quelli sottilissimi dell'STL non lasciano righe sulla superficie.
function smooth(geo, crease = 0.5) {
  const p = geo.attributes.position, n = p.count, limit = Math.cos(crease);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const area = [], unit = [], at = new Map(), keys = [];
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const f = b.clone().cross(c);
    area.push(f); unit.push(f.clone().normalize());
    for (let j = i; j < i + 3; j++) {
      const k = [p.getX(j), p.getY(j), p.getZ(j)].map(v => Math.round(v * 100)).join();
      keys.push(k);
      at.has(k) ? at.get(k).push(i / 3) : at.set(k, [i / 3]);
    }
  }
  const out = new Float32Array(n * 3);
  for (let j = 0; j < n; j++) {
    const own = unit[j / 3 | 0];
    a.set(0, 0, 0);
    for (const f of at.get(keys[j])) if (unit[f].dot(own) > limit) a.add(area[f]);
    (a.lengthSq() ? a.normalize() : a.copy(own)).toArray(out, j * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}

async function loadModels() {
  const loader = new STLLoader();
  const load = async f => smooth(await loader.loadAsync(`models/${f}.stl`));
  const [body, face, button] = await Promise.all(['body', 'faceplate', 'button'].map(load));
  const add = (group, geo, mat, pos, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.castShadow = m.receiveShadow = true;
    m.userData.part = name;
    group.add(m);
    if (name) pickable.push(m);
  };
  add(groups.body, body, mats.body, MOUNT.body, 'body');
  add(groups.face, face, mats.face, MOUNT.face, 'face');
  MOUNT.keys.forEach((p, i) => add(groups.keys, button, mats.keys[i], p, 'keys'));
  add(groups.mirror, new THREE.BoxGeometry(150, 150, 3),
    new THREE.MeshStandardMaterial({ color: '#e9f0f4', metalness: 1, roughness: 0.06, envMap: scene.environment, envMapIntensity: 2.4 }), MOUNT.mirror, '');
  ready = true;
  $('status').textContent = '';
  document.documentElement.dataset.ready = 'true';
  dirty = true;
}

$('v-front').onclick = () => setView(0, 0);
$('v-side').onclick = () => setView(-0.6, 0.14);
$('v-back').onclick = () => setView(Math.PI, 0);
$('v-explode').onclick = e => {
  spreadTo = spreadTo ? 0 : 1;
  e.currentTarget.setAttribute('aria-pressed', !!spreadTo);
  spreadTo ? setView(-0.95, 0.22) : setView(-0.42, 0.1);
};

// Un tocco senza trascinare sceglie la parte
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!down || !ready || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
  const hit = ray.intersectObjects([...pickable, ...groups.mirror.children])[0];
  if (!hit) select('wall');
  else if (hit.object.userData.part) select(hit.object.userData.part);
});
canvas.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
  if (!d || !controls) return;
  e.preventDefault();
  const p = camera.position.clone().sub(controls.target);
  setView(Math.atan2(p.x, p.z) + d[0], THREE.MathUtils.clamp(Math.asin(p.y / p.length()) + d[1], -1.4, 1.4), true);
});

// Dentro un riquadro incorporato i download sono bloccati
if (window.top !== window) $('save').hidden = true;
$('save').onclick = () => {
  renderer.setClearColor(colors[5], 1);
  renderer.render(scene, camera);
  canvas.toBlob(b => {
    const a = el('a', { href: URL.createObjectURL(b), download: 'tamagotchi-mirror.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Immagine salvata.');
  });
  renderer.setClearColor(0, 0);
  dirty = true;
};

refresh();
try {
  initScene();
  await loadModels();
} catch (err) {
  console.error(err);
  $('status').textContent = renderer
    ? 'Il modello non si è caricato. Controlla che la cartella "models" sia accanto a index.html e ricarica la pagina.'
    : 'Questo browser non riesce a mostrare il 3D. Attiva l’accelerazione hardware o prova un altro browser.';
}
