// Nucleo geometrico: lettura file, piano dei layer, tasche, export. Nessuna dipendenza dalla pagina.
export const EPS = 1e-6;
const SEG = 96;

/* ---------- lettura ---------- */
export function parseSTL(buf) {
  const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  if (n > 0 && buf.byteLength >= 84 + n * 50 && !looksAscii(buf, n)) {
    const p = new Float32Array(n * 9);
    for (let i = 0, o = 84; i < n; i++, o += 50)
      for (let k = 0; k < 9; k++) p[i * 9 + k] = dv.getFloat32(o + 12 + k * 4, true);
    return weld(p);
  }
  const t = new TextDecoder().decode(buf), out = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m; (m = re.exec(t));) out.push(+m[1], +m[2], +m[3]);
  if (!out.length || out.length % 9 || out.some(v => !isFinite(v))) throw Error('Questo STL è vuoto o danneggiato.');
  return weld(new Float32Array(out));
}
const looksAscii = (buf, n) => buf.byteLength !== 84 + n * 50 &&
  /^\s*solid[\s\S]*facet/.test(new TextDecoder().decode(buf.slice(0, 600)));

// Unisce i vertici coincidenti e scarta i triangoli degeneri.
export function weld(p) {
  const map = new Map(), pos = [], idx = [];
  const id = i => {
    const k = Math.round(p[i] * 1e5) + ',' + Math.round(p[i + 1] * 1e5) + ',' + Math.round(p[i + 2] * 1e5);
    let v = map.get(k);
    if (v === undefined) { map.set(k, v = pos.length / 3); pos.push(p[i], p[i + 1], p[i + 2]); }
    return v;
  };
  for (let i = 0; i < p.length; i += 9) {
    const a = id(i), b = id(i + 3), c = id(i + 6);
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

const attrs = s => { const o = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = m[2]; return o; };
const unxml = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[k]);
const xml = s => String(s).replace(/[<>&"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const mat = s => { const m = s ? s.trim().split(/\s+/).map(Number) : ID; return m.length === 12 && m.every(isFinite) ? m : ID; };
// Convenzione 3MF: vettore riga per matrice. mul(a,b) applica prima a, poi b.
const mul = (a, b) => {
  const r = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++)
    r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0));
  return r;
};
export function applyMat(pos, m) {
  const o = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) for (let j = 0; j < 3; j++)
    o[i + j] = pos[i] * m[j] + pos[i + 1] * m[3 + j] + pos[i + 2] * m[6 + j] + m[9 + j];
  return o;
}
const det = m => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
const UNIT = { micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

export function parse3MF(buf, unzipSync) {
  const zip = unzipSync(new Uint8Array(buf)), dec = new TextDecoder();
  const text = p => { p = p.replace(/^\//, ''); return zip[p] ? dec.decode(zip[p]) : null; };
  const rels = text('_rels/.rels') || '';
  let root = '3D/3dmodel.model';
  for (const m of rels.matchAll(/<Relationship\b([^>]*)>/g)) { const a = attrs(m[1]); if (/3dmodel$/.test(a.Type || '')) root = a.Target.replace(/^\//, ''); }
  const files = new Map();
  const load = path => {
    path = path.replace(/^\//, '');
    if (files.has(path)) return files.get(path);
    const t = text(path); if (!t) throw Error('Il 3MF non contiene un modello leggibile.');
    const objs = new Map();
    for (const m of t.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const a = attrs(m[1]), body = m[2], o = { name: a.name && unxml(a.name), comps: [] };
      if (body.includes('<mesh')) {
        const pos = [], idx = [];
        for (const v of body.matchAll(/<vertex\b([^>]*)>/g)) { const q = attrs(v[1]); pos.push(+q.x, +q.y, +q.z); }
        for (const v of body.matchAll(/<triangle\b([^>]*)>/g)) { const q = attrs(v[1]); idx.push(+q.v1, +q.v2, +q.v3); }
        o.mesh = { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
      }
      for (const c of body.matchAll(/<component\b([^>]*)>/g)) { const q = attrs(c[1]); o.comps.push({ id: q.objectid, path: q['p:path'] || path, m: mat(q.transform) }); }
      objs.set(a.id, o);
    }
    const f = { t, objs, unit: UNIT[attrs((t.match(/<model\b([^>]*)>/) || [])[1] || '').unit] || 1 };
    files.set(path, f); return f;
  };
  const top = load(root);
  // Nomi e tipo delle parti dalle impostazioni di Bambu Studio
  const names = {}, kinds = {}, ms = text('Metadata/model_settings.config') || '';
  for (const o of ms.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = attrs(o[1]).id, first = o[2].split('<part')[0].match(/key="name"\s+value="([^"]*)"/);
    if (first) names[id] = unxml(first[1]);
    for (const p of o[2].matchAll(/<part\b([^>]*)>/g)) { const a = attrs(p[1]); kinds[id + '/' + a.id] = a.subtype; }
  }
  const objects = [];
  const items = (top.t.match(/<build\b[\s\S]*?<\/build>/) || [''])[0];
  for (const it of items.matchAll(/<item\b([^>]*)>/g)) {
    const a = attrs(it[1]), parts = [];
    const walk = (path, id, m, kind, depth) => {
      if (depth > 12) throw Error('Struttura del 3MF non valida.');
      const f = load(path), o = f.objs.get(id); if (!o) return;
      if (o.mesh && o.mesh.idx.length) {
        const pos = applyMat(o.mesh.pos, m).map(v => v * f.unit), idx = o.mesh.idx.slice();
        if (det(m) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
        parts.push({ pos, idx, kind: kind || 'normal_part' });
      }
      for (const c of o.comps) walk(c.path, c.id, mul(c.m, m), kind || kinds[id + '/' + c.id], depth + 1);
    };
    walk(a['p:path'] || root, a.objectid, mat(a.transform), kinds[a.objectid + '/' + a.objectid], 0);
    const solid = parts.filter(p => p.kind === 'normal_part' || p.kind === 'negative_part');
    if (solid.some(p => p.kind === 'normal_part'))
      objects.push({ name: names[a.objectid] || top.objs.get(a.objectid)?.name || 'Oggetto ' + (objects.length + 1), parts: solid });
  }
  return { objects, profile: readProfile(text('Metadata/project_settings.config'), top.t) };
}

const one = v => Array.isArray(v) ? v[0] : v;
export function readProfile(json, model) {
  if (!json) return null;
  let c; try { c = JSON.parse(json); } catch { return null; }
  const app = (model.match(/<metadata name="Application">([^<]*)</) || [])[1] || '';
  const h = parseFloat(one(c.layer_height)), h1 = parseFloat(one(c.initial_layer_print_height));
  if (!app.startsWith('BambuStudio-') || !(h > 0) || !(h1 > 0)) return null;
  return { json, app, h, h1, printer: String(one(c.printer_settings_id) || one(c.printer_model) || 'Stampante Bambu'),
    process: String(one(c.print_settings_id) || ''), filaments: Array.isArray(c.filament_colour) ? c.filament_colour.length : 1,
    byObject: one(c.print_sequence) === 'by object', area: c.printable_area };
}

/* ---------- layer ---------- */
const r3 = v => Math.round(v * 1000) / 1000;
export const zOf = (n, c) => n <= 0 ? 0 : r3(c.h1 + (n - 1) * c.h);            // quota superiore del layer n
export const layerAt = (z, c) => z <= 1e-4 ? 0 : z <= c.h1 + 1e-4 ? 1 : 1 + Math.ceil((z - c.h1) / c.h - 1e-4); // primo layer la cui cima è >= z

// c = {h1,h,skin (n. layer),gapZ,gapD}; floor = quota della faccia sotto, 0 se tocca il piatto
export function plan(mag, floor, c) {
  const n0 = layerAt(floor, c) + c.skin, z0 = zOf(n0, c), n1 = layerAt(z0 + mag.t + c.gapZ, c), z1 = zOf(n1, c);
  return { floor, z0, z1, n1, r: (mag.d + c.gapD) / 2, pause: n1 + 1, pauseZ: zOf(n1 + 1, c) };
}
export function pauses(plans) {
  const m = new Map();
  for (const p of plans) { const q = m.get(p.pause) || { layer: p.pause, z: p.pauseZ, done: p.z1, count: 0 }; q.count++; m.set(p.pause, q); }
  return [...m.values()].sort((a, b) => a.layer - b.layer);
}

/* ---------- mesh ---------- */
export function bounds(pos) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < b[k]) b[k] = pos[i]; if (pos[i] > b[k + 3]) b[k + 3] = pos[i]; }
  return b;
}
// Quota della prima superficie incontrata salendo dal piatto in (x,y); null se lì il pezzo non c'è.
export function floorAt({ pos, idx }, x, y) {
  x += 1.37e-5; y += 2.11e-5; // evita spigoli esatti
  let best = null;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ax = pos[a] - x, ay = pos[a + 1] - y, bx = pos[b] - x, by = pos[b + 1] - y, cx = pos[c] - x, cy = pos[c + 1] - y;
    const u = bx * cy - by * cx, v = cx * ay - cy * ax, w = ax * by - ay * bx, s = u + v + w;
    if (Math.abs(s) < 1e-12 || !((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue;
    const z = (u * pos[a + 2] + v * pos[b + 2] + w * pos[c + 2]) / s;
    if (best === null || z < best) best = z;
  }
  return best === null ? null : Math.abs(best) < 1e-3 ? 0 : best;
}

const toMesh = (M, m) => new M.Mesh({ numProp: 3, vertProperties: m.pos, triVerts: m.idx });
const fromSolid = s => { const g = s.getMesh(), n = g.numProp; let pos = g.vertProperties;
  if (n !== 3) { const q = new Float32Array(pos.length / n * 3); for (let i = 0; i < q.length / 3; i++) for (let k = 0; k < 3; k++) q[i * 3 + k] = pos[i * n + k]; pos = q; }
  return { pos: new Float32Array(pos), idx: new Uint32Array(g.triVerts) }; };
export function solidOf(M, m) {
  let s; try { s = new M.Manifold(toMesh(M, m)); } catch { return null; }
  if (s.status() !== 'NoError' || s.isEmpty()) { s.delete(); return null; }
  if (s.volume() < 0) { s.delete(); const idx = m.idx.slice(); for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; return solidOf(M, { pos: m.pos, idx }); }
  return s;
}
// Parti di un oggetto -> una mesh sola. closed=false se la mesh non è chiusa.
export function mergeParts(M, parts) {
  const sol = parts.map(p => solidOf(M, p));
  if (sol.every(Boolean)) {
    const pick = k => sol.filter((_, i) => (parts[i].kind === 'negative_part') === k), neg = pick(true);
    let u = M.Manifold.union(pick(false)); if (neg.length) u = u.subtract(M.Manifold.union(neg));
    const m = fromSolid(u); sol.forEach(s => s.delete()); u.delete(); return { ...m, closed: true };
  }
  sol.forEach(s => s?.delete());
  if (parts.some(p => p.kind === 'negative_part')) throw Error('La mesh non è chiusa e contiene parti negative: riparala in Bambu Studio e riprova.');
  let nv = 0, ni = 0; for (const p of parts) { nv += p.pos.length; ni += p.idx.length; }
  const pos = new Float32Array(nv), idx = new Uint32Array(ni); let a = 0, b = 0;
  for (const p of parts) { pos.set(p.pos, a); for (let i = 0; i < p.idx.length; i++) idx[b + i] = p.idx[i] + a / 3; a += p.pos.length; b += p.idx.length; }
  return { pos, idx, closed: false };
}
// Ruota e appoggia sul piatto, centrato in XY.
export function orient(m, rot) {
  const p = applyMat(m.pos, [...rot, 0, 0, 0]), b = bounds(p), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, b[2]];
  for (let i = 0; i < p.length; i++) p[i] -= c[i % 3];
  return { pos: p, idx: m.idx, closed: m.closed, size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]] };
}

const cyl = (M, x, y, r, z0, z1) => M.Manifold.cylinder(z1 - z0, r / Math.cos(Math.PI / SEG), -1, SEG).translate([x, y, z0]);
// Problemi di un magnete: {level:'err'|'warn', text}
export function check(M, solid, mag, p, others, c) {
  const out = [], roof = 3 * c.h;
  for (const o of others) {
    if (o.p.z0 >= p.z1 || o.p.z1 <= p.z0) continue;
    const g = Math.hypot(o.mag.x - mag.x, o.mag.y - mag.y) - o.p.r - p.r;
    if (g < 0) out.push({ level: 'err', text: 'Si sovrappone a un altro magnete' });
    else if (g < c.wall - 1e-6) out.push({ level: 'warn', text: `Solo ${g.toFixed(1).replace('.', ',')} mm da un altro magnete` });
  }
  if (!solid) return out;
  const miss = (r, a, b) => { const k = cyl(M, mag.x, mag.y, r, a, b), d = k.subtract(solid), v = d.volume() / k.volume(); k.delete(); d.delete(); return v > 1e-4; };
  const f = p.floor + .005;
  if (miss(p.r, f, p.z1)) out.push({ level: 'err', text: 'La tasca buca il pezzo' });
  else {
    if (miss(p.r, p.z1, p.z1 + roof)) out.push({ level: miss(p.r, p.z1, p.z1 + c.h) ? 'err' : 'warn', text: 'Troppo poco materiale sopra il magnete' });
    if (miss(p.r + c.wall, p.z0, p.z1)) out.push({ level: 'warn', text: `Parete laterale sotto ${String(c.wall).replace('.', ',')} mm` });
  }
  return out;
}
// Sottrae le tasche. Con una mesh non chiusa aggiunge i gusci interni invertiti.
export function carve(M, solid, m, mags, plans) {
  if (!mags.length) return { pos: m.pos, idx: m.idx };
  const cs = mags.map((g, i) => cyl(M, g.x, g.y, plans[i].r, plans[i].z0, plans[i].z1));
  const cut = M.Manifold.union(cs); cs.forEach(k => k.delete());
  let out;
  if (solid) { const s = solid.subtract(cut); out = fromSolid(s); s.delete(); }
  else {
    const k = fromSolid(cut), n = m.pos.length / 3, pos = new Float32Array(m.pos.length + k.pos.length), idx = new Uint32Array(m.idx.length + k.idx.length);
    pos.set(m.pos); pos.set(k.pos, m.pos.length); idx.set(m.idx);
    for (let i = 0; i < k.idx.length; i += 3) { idx[m.idx.length + i] = k.idx[i] + n; idx[m.idx.length + i + 1] = k.idx[i + 2] + n; idx[m.idx.length + i + 2] = k.idx[i + 1] + n; }
    out = { pos, idx };
  }
  cut.delete(); return out;
}

/* ---------- export ---------- */
export function writeSTL({ pos, idx }) {
  const n = idx.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf); dv.setUint32(80, n, true);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const [a, b, c] = [0, 1, 2].map(k => idx[i * 3 + k] * 3), e = k => pos[b + k] - pos[a + k], f = k => pos[c + k] - pos[a + k];
    const N = [e(1) * f(2) - e(2) * f(1), e(2) * f(0) - e(0) * f(2), e(0) * f(1) - e(1) * f(0)], l = Math.hypot(...N) || 1;
    N.forEach((v, k) => dv.setFloat32(o + k * 4, v / l, true));
    [a, b, c].forEach((q, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + j * 12 + k * 4, pos[q + k], true); });
  }
  return buf;
}
export function pauseXML(ps, filaments) {
  return `<?xml version="1.0" encoding="utf-8"?>
<custom_gcodes_per_layer>
<plate>
<plate_info id="1"/>
${ps.map(p => `<layer top_z="${p.z}" type="1" extruder="1" color="" extra="" gcode="M400 U1"/>`).join('\n')}
<mode value="${filaments > 1 ? 'MultiAsSingle' : 'SingleExtruder'}"/>
</plate>
</custom_gcodes_per_layer>
`;
}
export function bedCenter(area) {
  const p = (Array.isArray(area) ? area : []).map(s => String(s).split('x').map(Number)).filter(q => q.length === 2 && q.every(isFinite));
  if (p.length < 3) return [128, 128];
  const mid = k => (Math.min(...p.map(q => q[k])) + Math.max(...p.map(q => q[k]))) / 2;
  return [mid(0), mid(1)];
}
export function write3MF({ pos, idx }, name, prof, ps, zipSync) {
  const v = [], t = [], n = xml(name), [cx, cy] = bedCenter(prof.area), f = x => +x.toFixed(5);
  for (let i = 0; i < pos.length; i += 3) v.push(`<vertex x="${f(pos[i])}" y="${f(pos[i + 1])}" z="${f(pos[i + 2])}"/>`);
  for (let i = 0; i < idx.length; i += 3) t.push(`<triangle v1="${idx[i]}" v2="${idx[i + 1]}" v3="${idx[i + 2]}"/>`);
  const H = '<?xml version="1.0" encoding="UTF-8"?>\n', enc = new TextEncoder(), files = {
    '[Content_Types].xml': H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': H + `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
 <metadata name="Application">${xml(prof.app)}</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
  <object id="1" type="model"><mesh><vertices>
${v.join('\n')}
</vertices><triangles>
${t.join('\n')}
</triangles></mesh></object>
  <object id="2" type="model"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object>
 </resources>
 <build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 ${f(cx)} ${f(cy)} 0" printable="1"/></build>
</model>
`,
    'Metadata/model_settings.config': H + `<config>
  <object id="2">
    <metadata key="name" value="${n}"/>
    <metadata key="extruder" value="1"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="${n}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
    </part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
    <model_instance>
      <metadata key="object_id" value="2"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="1"/>
    </model_instance>
  </plate>
</config>
`,
    'Metadata/project_settings.config': prof.json,
    'Metadata/custom_gcode_per_layer.xml': pauseXML(ps, prof.filaments)
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, s]) => [k, enc.encode(s)])), { level: 6 });
}

/* ---------- due pezzi: le facce sotto si toccano ---------- */
// al = {a: quarti di giro, x, y}. Guardando B dal suo lato la x di A risulta specchiata.
const QC = [1, 0, -1, 0], QS = [0, 1, 0, -1];
export const toB = (p, al) => { const x = -p.x, c = QC[al.a], s = QS[al.a]; return { ...p, x: c * x - s * p.y + al.x + 0, y: s * x + c * p.y + al.y + 0, n: !p.n }; };
export const toA = (p, al) => { const u = p.x - al.x, v = p.y - al.y, c = QC[al.a], s = QS[al.a]; return { ...p, x: -(c * u + s * v) + 0, y: -s * u + c * v + 0, n: !p.n }; };
const mapPolys = (ps, f) => ps.map(q => q.map(([x, y]) => { const r = f({ x, y }); return [r.x, r.y]; }));
export const polysToA = (ps, al) => mapPolys(ps, p => toA(p, al)), polysToB = (ps, al) => mapPolys(ps, p => toB(p, al));

// Contorno della faccia che tocca il piatto
export function contact(solid) { const s = solid.slice(.02), p = s.toPolygons(); s.delete(); return p; }
export function centroid(ps) {
  let A = 0, X = 0, Y = 0;
  for (const p of ps) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const k = p[j][0] * p[i][1] - p[i][0] * p[j][1]; A += k; X += (p[j][0] + p[i][0]) * k; Y += (p[j][1] + p[i][1]) * k; }
  return Math.abs(A) < 1e-9 ? { x: 0, y: 0, area: 0 } : { x: X / 3 / A, y: Y / 3 / A, area: Math.abs(A) / 2 };
}
const CS = (M, ps) => new M.CrossSection(ps, 'EvenOdd');
export function common(M, a, b) { const p = CS(M, a), q = CS(M, b), r = p.intersect(q), o = r.toPolygons(); [p, q, r].forEach(s => s.delete()); return o; }
export function overlap(M, a, b, al) { const m = Math.max(centroid(a).area, centroid(b).area); return m ? centroid(common(M, a, polysToA(b, al))).area / m : 0; }
// Centra le due facce e prova i quattro quarti di giro, tenendo quello che combacia meglio.
export function align(M, a, b) {
  const ca = centroid(a), cb = centroid(b); let best = null;
  for (let q = 0; q < 4; q++) {
    const t = toB(ca, { a: q, x: 0, y: 0 }), al = { a: q, x: r3(cb.x - t.x) + 0, y: r3(cb.y - t.y) + 0 }, v = overlap(M, a, b, al);
    if (!best || v > best.v + .002) best = { v, al };
  }
  return best.al;
}

/* ---------- posizionamento automatico ---------- */
// Zona in cui può stare il centro di un magnete, rispettando pareti e materiale sopra.
export function region(M, solid, mag, c) {
  const p = plan(mag, 0, c), b = solid.boundingBox(), g = p.r + c.wall + 5, w = [b.max[0] - b.min[0] + 2 * g, b.max[1] - b.min[1] + 2 * g], at = [b.min[0] - g, b.min[1] - g];
  const shadow = (z0, z1, r) => { const k = M.Manifold.cube([w[0], w[1], z1 - z0]).translate([at[0], at[1], z0]), d = k.subtract(solid), s = d.project(), o = s.offset(r + .02, 'Round', 2, 64); [k, d, s].forEach(q => q.delete()); return o; };
  const s1 = shadow(.005, p.z1 + 3 * c.h - .005, p.r), s2 = shadow(p.z0 + .002, p.z1 - .002, p.r + c.wall), all = M.CrossSection.square(w).translate(at), bad = s1.add(s2), ok = all.subtract(bad).simplify(.005), o = ok.toPolygons();
  [s1, s2, all, bad, ok].forEach(q => q.delete()); return o;
}
const inside = (ps, x, y) => { let r = false; for (const p of ps) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };

// Sceglie n punti nella zona valida: prima disposizioni simmetriche attorno al centro, poi la più distanziata.
export function scatter(zone, center, n, gap) {
  const c = { x: r3(center.x), y: r3(center.y) }; let b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of zone) for (const [x, y] of p) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  if (!isFinite(b[0])) return [];
  const st = Math.max(.25, Math.max(b[2] - b[0], b[3] - b[1]) / 110), i0 = Math.floor((b[0] - c.x) / st), i1 = Math.ceil((b[2] - c.x) / st), j0 = Math.floor((b[1] - c.y) / st), j1 = Math.ceil((b[3] - c.y) / st);
  const ok = new Set(), pts = [], key = (i, j) => i * 1000 + j;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (inside(zone, c.x + i * st, c.y + j * st)) { ok.add(key(i, j)); pts.push([i, j]); }
  const V = (i, j) => ok.has(key(i, j)), D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), P = p => ({ x: r3(c.x + p[0] * st), y: r3(c.y + p[1] * st) });
  if (!pts.length) for (const p of zone) for (const [x, y] of p) pts.push([(x - c.x) / st, (y - c.y) / st]); // zona più stretta della griglia
  const spread = s => { let m = Infinity; for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++) m = Math.min(m, D(s[i], s[j])); return m; };
  const near = pts.reduce((m, p) => Math.hypot(...p) < Math.hypot(...m) ? p : m);
  if (n === 1) return [P(near)];
  let sym = null, val = -1; const tryIt = s => { if (!s.every(p => V(...p))) return; const m = spread(s), v = m + 1e-3 * s.reduce((a, p) => a + Math.hypot(...p), 0); if (v > val) { val = v; sym = s; } };
  if (n === 2) for (let k = 1; k <= Math.max(i1, j1, -i0, -j0); k++) { tryIt([[-k, 0], [k, 0]]); tryIt([[0, -k], [0, k]]); }
  if (n === 3) for (const [i, j] of pts) { if (i > 0) for (let k = j0; k <= j1; k++) if (V(0, k)) tryIt([[-i, j], [i, j], [0, k]]); if (j > 0) for (let k = i0; k <= i1; k++) if (V(k, 0)) tryIt([[i, -j], [i, j], [k, 0]]); }
  if (n === 4 || n === 6) for (const [i, j] of pts) if (i > 0 && j > 0) { const q = [[-i, -j], [i, -j], [-i, j], [i, j]]; if (n === 4) { tryIt(q); if (i === j || i === 1) tryIt([[-i, 0], [i, 0], [0, -j], [0, j]]); } else { tryIt([...q, [0, -j], [0, j]]); tryIt([...q, [-i, 0], [i, 0]]); } }
  // Alternativa generica: ogni punto il più lontano possibile dagli altri, con ritocchi
  const far = s => { let m = null, v = -1; for (const p of pts) { let d = Infinity; for (const q of s) d = Math.min(d, D(p, q)); if (d > v) { v = d; m = p; } } return m; };
  let set = [far([near])]; while (set.length < n) set.push(far(set));
  for (let k = 0; k < 4 * n; k++) { const i = k % n, rest = set.filter((_, j) => j !== i), t = [...rest]; t.splice(i, 0, far(rest)); if (spread(t) > spread(set)) set = t; }
  let out = sym && spread(sym) >= .6 * spread(set) && spread(sym) * st >= gap ? sym : set;
  while (out.length > 1 && spread(out) * st < gap) { if (out === sym) out = set; else { set = [far([near])]; const m = out.length - 1; while (set.length < m) set.push(far(set)); out = set; } }
  return out.length === 1 ? [P(near)] : out.map(P);
}
export function autoPlace(M, { solidA, solidB, al }, mag, n, c) {
  let zone = region(M, solidA, mag, c), face = contact(solidA);
  if (solidB) { zone = common(M, zone, polysToA(region(M, solidB, mag, c), al)); face = common(M, face, polysToA(contact(solidB), al)); }
  const cc = centroid(face), pts = scatter(zone, cc, n, 2 * plan(mag, 0, c).r + c.wall + .02);
  return { pts, center: cc, off: pts.length ? Math.hypot(pts[0].x - cc.x, pts[0].y - cc.y) : 0 };
}

/* ---------- orientamento automatico ---------- */
// Facce piane su cui il pezzo può appoggiare, dalla più grande.
export function flatFaces({ pos, idx }, max = 5) {
  const m = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => idx[i + k] * 3), e = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), f = [0, 1, 2].map(k => pos[c + k] - pos[a + k]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); if (l < 1e-9) continue;
    const u = n.map(v => v / l), d = u[0] * pos[a] + u[1] * pos[a + 1] + u[2] * pos[a + 2], key = u.map(v => Math.round(v * 50)).join() + ',' + Math.round(d * 10);
    const q = m.get(key) || { n: [0, 0, 0], area: 0 }; q.area += l / 2; n.forEach((v, k) => q.n[k] += v); m.set(key, q);
  }
  const out = [];
  for (const q of [...m.values()].sort((a, b) => b.area - a.area).slice(0, 40)) {
    const l = Math.hypot(...q.n), n = q.n.map(v => v / l); let far = -Infinity, sum = 0;
    for (let i = 0; i < pos.length; i += 3) far = Math.max(far, n[0] * pos[i] + n[1] * pos[i + 1] + n[2] * pos[i + 2]);
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => idx[i + k] * 3); if ([a, b, c].every(v => n[0] * pos[v] + n[1] * pos[v + 1] + n[2] * pos[v + 2] > far - .03)) { const e = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), f = [0, 1, 2].map(k => pos[c + k] - pos[a + k]); sum += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2; } }
    if (sum > q.area * .5 && !out.some(o => o.n[0] * n[0] + o.n[1] * n[1] + o.n[2] * n[2] > .999)) out.push({ n, area: sum });
    if (out.length === max) break;
  }
  return out;
}
// Rotazione che porta la normale n verso il piatto (convenzione di applyMat).
export function layDown(n) {
  if (n[2] < -.9999) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const w = n.map(v => -v), k = [0, 1, 2].reduce((a, b) => Math.abs(n[b]) < Math.abs(n[a]) - 1e-6 ? b : a), u = [0, 1, 2].map(i => (i === k ? 1 : 0) - n[k] * n[i]), l = Math.hypot(...u);
  for (let i = 0; i < 3; i++) u[i] /= l;
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  return [0, 1, 2].flatMap(i => [u[i], v[i], w[i]]);
}
export const spin = (r, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [0, 1, 2].flatMap(i => [c * r[i * 3] - s * r[i * 3 + 1], s * r[i * 3] + c * r[i * 3 + 1], r[i * 3 + 2]]); };
// Un pezzo: tiene l'orientamento del file se appoggia bene, altrimenti usa la faccia più grande.
export function bestFace(m) {
  const f = flatFaces(m); if (!f.length) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const now = f.find(q => q.n[2] < -.999); return layDown((now && now.area > f[0].area * .6 ? now : f[0]).n);
}
// Due pezzi: cerca le due facce piane che combaciano, anche se ruotate di un angolo qualsiasi.
export function matchPair(M, A, B) {
  const poses = m => flatFaces(m).map(f => { const rot = layDown(f.n), s = solidOf(M, orient(m, rot)); if (!s) return null; const c = CS(M, contact(s)), d = c.simplify(.05), face = d.toPolygons(); [s, c, d].forEach(q => q.delete()); return { rot, face, area: centroid(face).area, now: f.n[2] < -.999 }; }).filter(Boolean);
  const turn = (ps, d) => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return ps.map(p => p.map(([x, y]) => [c * x - s * y, s * x + c * y])); };
  const fit = (a, b, d) => { const t = turn(b, d); return overlap(M, a, t, align(M, a, t)); };
  const pa = poses(A), pb = poses(B), pairs = pa.flatMap(a => pb.map(b => ({ a, b, k: Math.min(a.area, b.area) / Math.max(a.area, b.area) }))).filter(p => p.k > .02).sort((p, q) => Math.min(q.a.area, q.b.area) - Math.min(p.a.area, p.b.area)).slice(0, 12);
  let best = null, tries = 0;
  for (const p of pairs) {
    let v = fit(p.a.face, p.b.face, 0), d = 0;
    if (v < .97 && p.k > .8 && tries++ < 4) {
      for (let t = 5; t < 90; t += 5) { const q = fit(p.a.face, p.b.face, t); if (q > v + .01) { v = q; d = t; } }
      if (d) for (const st of [2, 1, .5, .2, .1]) for (const t of [d - st, d + st]) { const q = fit(p.a.face, p.b.face, t); if (q > v) { v = q; d = t; } }
    }
    const score = Math.min(p.a.area, p.b.area) * (v > .95 ? 3 : 1) * v * (1 + (p.a.now + p.b.now) * .01);
    if (!best || score > best.score) best = { score, v, rots: [p.a.rot, d ? spin(p.b.rot, d) : p.b.rot] };
  }
  return best;
}
