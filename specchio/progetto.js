// Export: STL binario, zip e progetto Bambu Studio. Il progetto parte da progetto.3mf (il modello
// originale senza mascherina e senza lettere): si aggiungono la mascherina nuova (piatto 2) e le
// lettere (piatto 3); corpo, tasti e impostazioni di stampa restano identici.

export function toSTL(meshes) {
  let n = 0;
  for (const m of meshes) n += m.triVerts.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  let o = 84;
  for (const { vertProperties: V, triVerts: T, numProp: np, at = [0, 0, 0] } of meshes) for (let t = 0; t < T.length; t += 3) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => V[T[t + k] * np + c] + at[c]));
    const u = p[1].map((v, c) => v - p[0][c]), w = p[2].map((v, c) => v - p[0][c]);
    const N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...N) || 1;
    for (const v of [...N.map((q) => q / l), ...p.flat()]) { dv.setFloat32(o, v, true); o += 4; }
    o += 2;
  }
  return new Uint8Array(buf);
}

// ---------------------------------------------------------------- zip
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pipe = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());

export function readZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dec = new TextDecoder();
  let e = bytes.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('progetto.3mf non valido');
  const files = new Map();
  let o = dv.getUint32(e + 16, true);
  for (let i = dv.getUint16(e + 10, true); i > 0; i--) {
    const method = dv.getUint16(o + 10, true), crc = dv.getUint32(o + 16, true), cs = dv.getUint32(o + 20, true), size = dv.getUint32(o + 24, true);
    const nl = dv.getUint16(o + 28, true), h = dv.getUint32(o + 42, true);
    const name = dec.decode(bytes.subarray(o + 46, o + 46 + nl));
    const d = h + 30 + dv.getUint16(h + 26, true) + dv.getUint16(h + 28, true);
    files.set(name, { method, crc, size, raw: bytes.subarray(d, d + cs) });
    o += 46 + nl + dv.getUint16(o + 30, true) + dv.getUint16(o + 32, true);
  }
  return files;
}
export async function readText(files, name) {
  const f = files.get(name);
  return new TextDecoder().decode(f.method ? await pipe(f.raw, new DecompressionStream('deflate-raw')) : f.raw);
}
async function pack(data) {
  const b = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const z = await pipe(b, new CompressionStream('deflate-raw'));
  return z.length < b.length ? { method: 8, crc: crc32(b), size: b.length, raw: z } : { method: 0, crc: crc32(b), size: b.length, raw: b };
}
function writeZip(files) {
  const enc = new TextEncoder(), out = [], dir = [];
  let off = 0, dl = 0;
  for (const [name, f] of files) {
    const nb = enc.encode(name);
    const head = (sig, extra) => { const b = new Uint8Array((extra ? 46 : 30) + nb.length), d = new DataView(b.buffer); let p = 0;
      const u16 = (v) => { d.setUint16(p, v, true); p += 2; }, u32 = (v) => { d.setUint32(p, v, true); p += 4; };
      u32(sig); if (extra) u16(20); u16(20); u16(0x800); u16(f.method); u16(0); u16(0x5c21); u32(f.crc); u32(f.raw.length); u32(f.size); u16(nb.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(off); } b.set(nb, p); return b; };
    const c = head(0x02014b50, true), l = head(0x04034b50, false);
    dir.push(c); dl += c.length; out.push(l, f.raw); off += l.length + f.raw.length;
  }
  const end = new Uint8Array(22), d = new DataView(end.buffer);
  d.setUint32(0, 0x06054b50, true); d.setUint16(8, dir.length, true); d.setUint16(10, dir.length, true); d.setUint32(12, dl, true); d.setUint32(16, off, true);
  return new Blob([...out, ...dir, end], { type: 'model/3mf' });
}

// ---------------------------------------------------------------- 3MF
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const uuid = (n) => `${n.toString(16).padStart(8, '0')}-5bec-4c03-9d28-80fed5dfa1dc`;
function objXml(id, { vertProperties: V, triVerts: T, numProp: np }, dx = 0, dy = 0) {
  const v = [], t = [];
  for (let i = 0; i < V.length; i += np) v.push(`<vertex x="${+(V[i] + dx).toFixed(5)}" y="${+(V[i + 1] + dy).toFixed(5)}" z="${+V[i + 2].toFixed(5)}"/>`);
  for (let i = 0; i < T.length; i += 3) t.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`);
  return `<object id="${id}" p:UUID="${uuid(id)}" type="model"><mesh><vertices>\n${v.join('\n')}\n</vertices><triangles>\n${t.join('\n')}\n</triangles></mesh></object>`;
}
const modelXml = (objs) => `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n${objs.join('\n')}\n </resources>\n <build/>\n</model>\n`;

// pieces: [{ name, line, parts: [{ name, mesh }], box: { min, max } }], mesh appoggiate su z = 0
// Il piatto 3 parte da (0, -307.2); le lettere stanno sotto i tasti, in righe distanziate.
export async function buildProject(template, plate, pieces, { title, thumb }) {
  const files = new Map(template);
  let model = await readText(files, '3D/3dmodel.model');
  let cfg = await readText(files, 'Metadata/model_settings.config');
  let rels = await readText(files, '3D/_rels/3dmodel.model.rels');
  files.set('3D/Objects/object_57.model', await pack(modelXml([objXml(31, plate)])));
  cfg = cfg.replace(/(<object id="32">[\s\S]*?<\/object>)/, (m) => m.replace(/face_count="\d+"/g, `face_count="${plate.triVerts.length / 3}"`));

  const GAP = 3, H = 13, X0 = 14, X1 = 242;
  let res = '', items = '', objCfg = '', inst = '', id = 100, line = null, row = 0, x = 0;
  const rows = [];
  for (const pc of pieces) {
    const w = pc.box.max[0] - pc.box.min[0];
    if (pc.line !== line || x + w > X1 - X0) { rows.push([]); line = pc.line; x = 0; }
    rows[rows.length - 1].push({ pc, x }); x += w + GAP;
  }
  for (const r of rows) {
    const last = r[r.length - 1], len = last.x + last.pc.box.max[0] - last.pc.box.min[0];
    const y = 54 - row++ * H;
    for (const { pc, x: px } of r) {
      const b = pc.box, cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
      const ids = pc.parts.map(() => id++), oid = id++, file = `3D/Objects/lettera_${oid}.model`;
      files.set(file, await pack(modelXml(pc.parts.map((q, i) => objXml(ids[i], q.mesh, -cx, -cy)))));
      rels = rels.replace('</Relationships>', ` <Relationship Target="/${file}" Id="rel-l${oid}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>`);
      const I = '1 0 0 0 1 0 0 0 1 0 0 0';
      res += `  <object id="${oid}" p:UUID="${uuid(oid)}" type="model">\n   <components>\n${ids.map((q) => `    <component p:path="/${file}" objectid="${q}" p:UUID="${uuid(0x10000 + q)}" transform="${I}" />\n`).join('')}   </components>\n  </object>\n`;
      const tx = 128 - len / 2 + px + (b.max[0] - b.min[0]) / 2;
      items += `  <item objectid="${oid}" p:UUID="${uuid(0x20000 + oid)}" transform="1 0 0 0 1 0 0 0 1 ${tx.toFixed(4)} ${(y - 307.2).toFixed(4)} 0" printable="1" />\n`;
      const fc = pc.parts.map((q) => q.mesh.triVerts.length / 3);
      objCfg += `  <object id="${oid}">\n    <metadata key="name" value="${esc(pc.name)}"/>\n    <metadata key="extruder" value="2"/>\n    <metadata face_count="${fc.reduce((a, q) => a + q, 0)}"/>\n${pc.parts.map((q, i) => `    <part id="${ids[i]}" subtype="normal_part">\n      <metadata key="name" value="${esc(q.name)}"/>\n      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n      <metadata key="extruder" value="2"/>\n      <mesh_stat face_count="${fc[i]}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n    </part>\n`).join('')}  </object>\n`;
      inst += `    <model_instance>\n      <metadata key="object_id" value="${oid}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${3000 + oid}"/>\n    </model_instance>\n`;
    }
  }
  model = model.replace(' </resources>', () => res + ' </resources>').replace(' </build>', () => items + ' </build>')
    .replace(/(<metadata name="Title">)[^<]*/, (_, a) => a + esc(title));
  cfg = cfg.replace(/ *<plate>/, (m) => objCfg + m)
    .replace(/(<metadata key="plater_id" value="3"\/>[\s\S]*?)( *<\/plate>)/, (_, a, b) => a + inst + b);
  files.set('3D/3dmodel.model', await pack(model));
  files.set('3D/_rels/3dmodel.model.rels', await pack(rels));
  files.set('Metadata/model_settings.config', await pack(cfg));
  if (thumb) { files.set('Metadata/plate_1.png', await pack(thumb)); files.set('Metadata/plate_1_small.png', await pack(thumb)); }
  return writeZip(files);
}

// mesh di un file del modello, per l'anteprima
export async function readMesh(files, n) {
  const s = await readText(files, `3D/Objects/object_${n}.model`), v = [], t = [];
  for (const m of s.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) v.push(+m[1], +m[2], +m[3]);
  for (const m of s.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) t.push(+m[1], +m[2], +m[3]);
  return { vertProperties: new Float32Array(v), triVerts: new Uint32Array(t), numProp: 3 };
}
