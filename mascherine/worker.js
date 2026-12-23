// Calcolo dei solidi fuori dalla pagina: con un retino fitto può durare parecchi secondi.
import Module from './lib/manifold.js';
import { buildPlate, buildFrame, buildColors } from './geometry.js?v=8';
const ready = Module().then((M) => { M.setup(); return M; });
const mesh = (m) => { if (!m) return null; const g = m.getMesh(); return { vertProperties: g.vertProperties.slice(), triVerts: g.triVerts.slice(), numProp: g.numProp }; };
onmessage = async ({ data }) => {
  const { id, kind, mask, text } = data;
  try {
    const M = await ready;
    const r = kind === 'plate' ? buildPlate(M, mask) : kind === 'colors' ? buildColors(M, mask) : buildFrame(M, text);
    const out = {};
    for (const k in r) out[k] = mesh(r[k]);
    postMessage({ id, out });
  } catch (e) { postMessage({ id, error: String(e && e.message || e) }); }
};
