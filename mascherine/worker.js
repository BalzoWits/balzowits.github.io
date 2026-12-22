// Calcolo dei solidi fuori dalla pagina: con un retino fitto può durare parecchi secondi.
import Module from './lib/manifold.js';
import { buildPlate, buildFrame, buildMask } from './geometry.js?v=3';
const ready = Module().then((M) => { M.setup(); return M; });
const mesh = (m) => { if (!m) return null; const g = m.getMesh(); return { vertProperties: g.vertProperties.slice(), triVerts: g.triVerts.slice(), numProp: g.numProp }; };
onmessage = async ({ data }) => {
  const { id, kind, mask, text, opts } = data;
  try {
    const M = await ready;
    const r = kind === 'mask' ? buildMask(M, mask, text, opts) : kind === 'plate' ? buildPlate(M, mask, opts) : buildFrame(M, text, opts);
    const out = {};
    for (const k in r) out[k] = mesh(r[k]);
    postMessage({ id, out });
  } catch (e) { postMessage({ id, error: String(e && e.message || e) }); }
};
