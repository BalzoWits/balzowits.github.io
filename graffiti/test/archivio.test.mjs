// Worker delle foto in locale con miniflare (MINIFLARE=percorso del modulo): chiavi e Firebase finti. Salta se manca.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto as wc } from 'node:crypto';
const M = process.env.MINIFLARE && await import(process.env.MINIFLARE);
const b = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
test('archivio', { skip: !M && 'manca miniflare' }, async () => {
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  const vere = await wc.subtle.generateKey(alg, true, ['sign', 'verify']), false_ = await wc.subtle.generateKey(alg, true, ['sign', 'verify']);
  const jwk = { ...await wc.subtle.exportKey('jwk', vere.publicKey), kid: 'k1' };
  const tok = async (uid, extra = {}, k = vere) => { const t = Math.floor(Date.now() / 1000), x = `${b({ alg: 'RS256', kid: 'k1' })}.${b({ sub: uid, aud: 'prova', iss: 'https://securetoken.google.com/prova', iat: t, exp: t + 3600, firebase: { sign_in_provider: 'anonymous' }, ...extra })}`; return `${x}.${Buffer.from(await wc.subtle.sign(alg.name, k.privateKey, Buffer.from(x))).toString('base64url')}`; };
  const script = readFileSync(new URL('../archivio/worker.js', import.meta.url), 'utf8').replace("PROGETTO = 'DA-COMPILARE'", "PROGETTO = 'prova'").replace(/LIMITE = 9.5e9/, 'LIMITE = 20000').replace('AL_GIORNO = 100', 'AL_GIORNO = 3').replace('PER_RETE = 200', 'PER_RETE = 6');
  const mf = new M.Miniflare({ modules: true, script, r2Buckets: ['FOTO'], compatibilityDate: '2025-01-01', outboundService: q => q.url.includes('googleapis') ? M.Response.json({ keys: [jwk] }) : M.Response.json(q.url.includes('/admin/capo.json')) });
  const U = 'http://x/', id = n => `pezzo00000000000000${n}`.padEnd(20, '0').slice(0, 20), J = n => { const x = Buffer.alloc(n, 1); x[0] = 255; x[1] = 216; x[2] = 255; return x; };
  const su = async (i, t, pesi = [200, 300, 500], corpo, dich = pesi) => (await mf.dispatchFetch(U + i, { method: 'PUT', headers: { ...(t && { Authorization: `Bearer ${t}` }), 'X-Pesi': dich.join(), 'CF-Connecting-IP': '1.1.1.1' }, body: corpo || Buffer.concat(pesi.map(J)) })).status;
  const byte = async () => (await (await mf.dispatchFetch(U + 'stato')).json()).byte, via = async (i, t) => (await mf.dispatchFetch(U + i, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } })).status;
  try {
    const a = await tok('anna'), c = await tok('carlo'), capo = await tok('capo');
    assert.equal(await su(id(1)), 401); assert.equal(await su(id(1), await tok('anna', {}, false_)), 401); assert.equal(await su(id(1), await tok('anna', { aud: 'altro' })), 401); assert.equal(await su(id(1), await tok('anna', { exp: 5 })), 401);
    assert.equal(await su(id(1), a, [200, 300, 500], Buffer.alloc(1000)), 400); assert.equal(await su(id(1), a, [200, 300, 500], undefined, [200, 300, 400]), 400); assert.equal(await su(id(1), a, [200, 300, 9e6], J(1000)), 400);
    assert.equal(await byte(), 0);
    assert.equal(await su(id(1), a), 200); assert.equal(await byte(), 1000);
    assert.equal(await su(id(1), a), 200); assert.equal(await byte(), 1000); assert.equal(await su(id(1), c), 403);
    const f = await mf.dispatchFetch(`${U}foto/${id(1)}.jpg`); assert.equal(f.status, 200); assert.equal((await f.arrayBuffer()).byteLength, 300); assert.match(f.headers.get('cache-control'), /immutable/);
    assert.equal((await mf.dispatchFetch(`${U}foto/${id(1)}.jpg`, { headers: { 'If-None-Match': f.headers.get('etag') } })).status, 304);
    assert.equal((await mf.dispatchFetch(U + '_conto.json')).status, 404);
    assert.equal(await via(id(1), c), 403); assert.equal(await via(id(1), a), 200); assert.equal(await byte(), 0);
    assert.equal((await mf.dispatchFetch(`${U}foto/${id(1)}.jpg`)).status, 404);
    // insieme: il conto non perde colpi
    assert.deepEqual(await Promise.all([su(id(2), a), su(id(3), a), su(id(4), c)]), [200, 200, 200]); assert.equal(await byte(), 3000);
    assert.equal(await su(id(5), a), 429); // limite per persona
    assert.equal(await su(id(5), c, [200, 300, 18000]), 507); assert.equal(await byte(), 3000); // spazio finito
    assert.equal(await su(id(5), c), 200); assert.equal(await su(id(6), c), 200); assert.equal(await su(id(7), await tok('nuovo')), 429); // limite per rete
    assert.equal(await via(id(2), capo), 200); assert.equal(await byte(), 4000);
  } finally { await mf.dispose(); }
});
