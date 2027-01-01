// Regole del database, sull'emulatore Firebase (porta 9000): vedi CLAUDE.md. Salta se l'emulatore è spento.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const B = 'http://127.0.0.1:9000', NS = 'ns=regole-test';
const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const tok = (uid, prov = 'google.com') => { const t = Math.floor(Date.now() / 1000); return `${b({ alg: 'none' })}.${b({ sub: uid, user_id: uid, iat: t, auth_time: t, exp: t + 3600, aud: 'regole-test', iss: 'https://securetoken.google.com/regole-test', firebase: { sign_in_provider: prov, identities: {} } })}.`; };
const su = async (m, p, body, t, owner) => (await fetch(`${B}/${p}.json?${NS}${t ? '&auth=' + t : ''}`, { method: m, body: body === undefined ? undefined : JSON.stringify(body), headers: owner ? { Authorization: 'Bearer owner' } : {} }));
const ok = async (...a) => { const r = await su(...a); assert.equal(r.status, 200, await r.text()); };
const no = async (...a) => { const r = await su(...a); assert.ok([401, 403].includes(r.status), `doveva rifiutare: ${r.status} ${a[0]} ${a[1]}`); };
const ORA = { '.sv': 'timestamp' }, J = 'data:image/jpeg;base64,AAAA';
const nuovo = (id, uid, extra = {}, altro = {}) => ({ [`pezzi/${id}`]: { uid, muro: 'muro00000001', lat: 44.8, lng: 10.3, tipo: 'tag', creato: ORA, scattata: 1700000000000, ...extra }, [`mini/${id}`]: J, [`foto/${id}`]: J, [`ritmo/${uid}`]: ORA, ...altro });
const acceso = await fetch(B).then(() => true, () => false);
const libera = uid => su('PUT', `graffiti/ritmo/${uid}`, 1, null, true);

test('regole', { skip: !acceso && 'emulatore spento' }, async () => {
  const r = await fetch(`${B}/.settings/rules.json?${NS}`, { method: 'PUT', body: readFileSync(new URL('../regole.json', import.meta.url)), headers: { Authorization: 'Bearer owner' } });
  assert.equal(r.status, 200, await r.text());
  await su('DELETE', '', undefined, null, true);
  const a = tok('anna'), c = tok('carlo'), cap = tok('capo');
  await su('PUT', 'graffiti/admin/capo', true, null, true);

  await no('PATCH', 'graffiti', nuovo('p1', 'anna'));
  await no('PATCH', 'graffiti', nuovo('p1', 'anna'), c);
  await no('PATCH', 'graffiti', nuovo('p1', 'anna'), tok('anna', 'anonymous'));
  await ok('PATCH', 'graffiti', nuovo('p1', 'anna', { tag: 'X', grande: true }, { 'grande/p1': J }), a);
  await no('PATCH', 'graffiti', nuovo('p2', 'anna'), a); // troppo in fretta
  await libera('anna');
  await no('PATCH', 'graffiti', nuovo('p2', 'anna', { creato: 5 }), a);
  await no('PATCH', 'graffiti', nuovo('p2', 'anna', { strano: 1 }), a);
  await no('PATCH', 'graffiti', nuovo('p2', 'anna', { lat: 200 }), a);
  await no('PATCH', 'graffiti', nuovo('p2', 'anna', { grande: true }), a);
  await no('PATCH', 'graffiti', nuovo('p2', 'anna', {}, { 'foto/p2': 'data:text/html,ciao' }), a);
  const senza = nuovo('p2', 'anna'); delete senza['foto/p2'];
  await no('PATCH', 'graffiti', senza, a);

  // tutti leggono, nessuno vede email o dati privati
  await ok('GET', 'graffiti/pezzi'); await ok('GET', 'graffiti/foto/p1'); await no('GET', 'graffiti'); await no('GET', 'users/anna'); await no('GET', 'graffiti/foto');
  // altri: solo il segno di buffato
  await no('PATCH', 'graffiti/pezzi/p1', { tag: 'Y' }, c); await no('DELETE', 'graffiti/pezzi/p1', undefined, c);
  await no('PUT', 'graffiti/foto/p1', J, c); await no('PUT', 'graffiti/foto/p1', J, a); await no('DELETE', 'graffiti/foto/p1', undefined, c);
  await no('PUT', 'graffiti/pezzi/p1/buff', { come: 'buffato', il: ORA, uid: 'carlo' });
  await ok('PUT', 'graffiti/pezzi/p1/buff', { come: 'buffato', il: ORA, uid: 'carlo' }, c);
  await no('PUT', 'graffiti/pezzi/boh/buff', { come: 'buffato', il: ORA, uid: 'carlo' }, c);
  await ok('PUT', 'graffiti/pezzi/p1/buff', null, a);
  await ok('PATCH', 'graffiti', nuovo('p3', 'carlo', {}, { 'pezzi/p1/buff': { come: 'coperto', il: ORA, uid: 'carlo' } }), c);
  // proprietario
  await ok('PATCH', 'graffiti/pezzi/p1', { tag: 'Y', note: null, anno: 1999 }, a);
  await no('PATCH', 'graffiti/pezzi/p1', { uid: 'carlo' }, a); await no('PATCH', 'graffiti/pezzi/p1', { creato: 1 }, a);
  await ok('PATCH', 'graffiti/pezzi', { 'p1/lat': 45, 'p1/lng': 9 }, a); await no('PATCH', 'graffiti/pezzi', { 'p1/lat': 45, 'p3/lat': 9 }, a);
  // segnalazioni
  await ok('PUT', 'graffiti/segnalazioni/p1/carlo', { testo: 'targa', il: ORA }, c);
  await no('GET', 'graffiti/segnalazioni', undefined, c); await ok('GET', 'graffiti/segnalazioni', undefined, cap);
  await no('DELETE', 'graffiti/segnalazioni/p1', undefined, c); await ok('DELETE', 'graffiti/segnalazioni/p1', undefined, cap);
  // admin
  await no('PUT', 'graffiti/admin/anna', true, a); await ok('GET', 'graffiti/admin/capo', undefined, cap);
  const via = id => ({ [`pezzi/${id}`]: null, [`mini/${id}`]: null, [`foto/${id}`]: null, [`grande/${id}`]: null });
  await no('PATCH', 'graffiti', via('p1'), c); await ok('PATCH', 'graffiti', via('p3'), cap); await ok('PATCH', 'graffiti', via('p1'), a);
  assert.equal(await (await su('GET', 'graffiti/grande/p1')).json(), null);
  // gli altri siti funzionano come prima
  await ok('PUT', 'users/anna/progetti', { a: 1 }, a); await no('GET', 'users/anna', undefined, c);
});
