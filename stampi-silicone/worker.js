import Module from './vendor/manifold.js';
import * as G from './geom.js?v=2';

const ready = Module().then(W => { W.setup(); return W; });

onmessage = async ({ data: { id, job, args } }) => {
  try {
    const W = await ready;
    let out;
    if (job === 'demo') out = G.demo(W);
    if (job === 'mold') out = G.buildMold(W, G.place(args.pos, args.scale, args.sink), args.params);
    postMessage({ id, out });
  } catch (e) {
    postMessage({ id, error: e?.message || String(e) });
  }
};
