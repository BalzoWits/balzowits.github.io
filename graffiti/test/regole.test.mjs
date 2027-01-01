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
const ORA = { '.sv': 'timestamp' };
const nuovo = (id, uid, extra = {}, altro = {}) => ({ [`pezzi/${id}`]: { uid, muro: 'muro00000001', lat: 44.8, lng: 10.3, tipo: 'tag', creato: ORA, scattata: 1700000000000, ...extra }, [`ritmo/${uid}`]: ORA, ...altro });
const acceso = await fetch(B).then(() => true, () => false);
const libera = uid => su('PUT', `graffiti/ritmo/${uid}`, 1, null, true);

test('regole', { skip: !acceso && 'emulatore spento' }, async () => {
  const r = await fetch(`${B}/.settings/rules.json?${NS}`, { method: 'PUT', body: readFileSync(new URL('../regole.json', import.meta.url)), headers: { Authorization: 'Bearer owner' } });
  assert.equal(r.status, 200, await r.text());
  await su('DELETE', '', undefined, null, true);
  const a = tok('anna'), c = tok('carlo'), cap = tok('capo');
  await su('PUT', 'graffiti/admin/capo', true, null, true);

  await no('PATCH', 'graffiti', nuovo('pezzo000000000000001', 'anna'));
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000001', 'anna'), c);
  await ok('PATCH', 'graffiti', nuovo('pezzo000000000000009', 'ospite'), tok('ospite', 'anonymous')); // senza accesso
  await no('PATCH', 'graffiti/pezzi/pezzo000000000000009', { tag: 'Y' }, tok('altro', 'anonymous'));
  await ok('PATCH', 'graffiti', nuovo('pezzo000000000000001', 'anna', { tag: 'X' }), a);
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000002', 'anna'), a); // troppo in fretta
  await libera('anna');
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000002', 'anna', { creato: 5 }), a);
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000002', 'anna', { strano: 1 }), a);
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000002', 'anna', { lat: 200 }), a);

  await libera('anna'); // più pezzi in una richiesta sola, e nessuno a nome di altri
  const due = nuovo('pezzo000000000000011', 'anna', {}, { 'pezzi/pezzo000000000000012': nuovo('x', 'anna')['pezzi/x'] });
  await no('PATCH', 'graffiti', { ...due, 'pezzi/pezzo000000000000013': nuovo('x', 'carlo')['pezzi/x'] }, a); await ok('PATCH', 'graffiti', due, a);

  // tutti leggono, nessuno vede email o dati privati
  await ok('GET', 'graffiti/pezzi'); await no('GET', 'graffiti'); await no('GET', 'users/anna');
  // altri: niente, nemmeno il segno di buffato; possono solo segnalare
  await no('PATCH', 'graffiti/pezzi/pezzo000000000000001', { tag: 'Y' }, c); await no('DELETE', 'graffiti/pezzi/pezzo000000000000001', undefined, c);
  await no('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', { come: 'buffato', il: ORA, uid: 'carlo' });
  await no('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', { come: 'buffato', il: ORA, uid: 'carlo' }, c);
  await ok('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', { come: 'buffato', il: ORA, uid: 'anna' }, a); await no('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', null, c);
  await ok('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', { come: 'coperto', il: ORA, uid: 'capo' }, cap);
  await no('PUT', 'graffiti/pezzi/boh/buff', { come: 'buffato', il: ORA, uid: 'carlo' }, c);
  await ok('PUT', 'graffiti/pezzi/pezzo000000000000001/buff', null, a);
  await no('PATCH', 'graffiti', nuovo('pezzo000000000000003', 'carlo', {}, { 'pezzi/pezzo000000000000001/buff': { come: 'coperto', il: ORA, uid: 'carlo' } }), c);
  await ok('PATCH', 'graffiti', nuovo('pezzo000000000000003', 'carlo', {}, { 'segnalazioni/pezzo000000000000001/carlo': { testo: 'Non c’è più: coperto da un pezzo nuovo', il: ORA } }), c);
  // proprietario
  await ok('PATCH', 'graffiti/pezzi/pezzo000000000000001', { tag: 'Y', note: null, anno: 1999 }, a);
  await no('PATCH', 'graffiti/pezzi/pezzo000000000000001', { uid: 'carlo' }, a); await no('PATCH', 'graffiti/pezzi/pezzo000000000000001', { creato: 1 }, a);
  await ok('PATCH', 'graffiti/pezzi', { 'pezzo000000000000001/lat': 45, 'pezzo000000000000001/lng': 9 }, a); await no('PATCH', 'graffiti/pezzi', { 'pezzo000000000000001/lat': 45, 'pezzo000000000000003/lat': 9 }, a);
  // segnalazioni
  await ok('PUT', 'graffiti/segnalazioni/pezzo000000000000001/carlo', { testo: 'targa', il: ORA }, c);
  await no('GET', 'graffiti/segnalazioni', undefined, c); await ok('GET', 'graffiti/segnalazioni', undefined, cap);
  await no('DELETE', 'graffiti/segnalazioni/pezzo000000000000001', undefined, c); await ok('DELETE', 'graffiti/segnalazioni/pezzo000000000000001', undefined, cap);
  // murate: chi ha un pezzo dentro la crea, poi la cambia solo chi l'ha creata o l'amministratore
  const A1 = 'pezzo000000000000001', C3 = 'pezzo000000000000003', mur = (uid, v = [A1, C3], altro = {}) => ({ pezzi: v.join(), uid, il: ORA, ...altro });
  await no('PUT', `graffiti/murate/${A1}`, mur('anna')); await no('PUT', `graffiti/murate/${A1}`, mur('carlo'), c); await no('PUT', `graffiti/murate/${A1}`, mur('carlo'), a);
  await no('PUT', `graffiti/murate/${A1}`, mur('anna', [A1]), a); await no('PUT', `graffiti/murate/${A1}`, mur('anna', [A1, 'x']), a); await no('PUT', `graffiti/murate/${A1}`, mur('anna', [A1, C3], { x: 1 }), a);
  await no('PUT', `graffiti/murate/${A1}`, mur('anna', Array(501).fill(A1)), a); await ok('PUT', `graffiti/murate/${A1}`, mur('anna', Array(500).fill(A1)), a);
  await ok('PUT', `graffiti/murate/${A1}`, mur('anna', [C3, A1]), a); await ok('GET', 'graffiti/murate');
  await no('PUT', `graffiti/murate/${A1}`, mur('carlo'), c); await no('DELETE', `graffiti/murate/${A1}`, undefined, c);
  for (const x of [{ [A1]: 'ciao' }, { [A1]: 5 }, { ['x'.repeat(20)]: '0,0,1000,1000,0' }]) await no('PUT', `graffiti/murate/${A1}`, mur('anna', [A1, C3], { tagli: x }), a);
  await ok('PUT', `graffiti/murate/${A1}`, mur('anna', [A1, C3], { tagli: { [A1]: '12,0,1000,980,-1.5' }, giunte: { [C3]: `${A1},150,-6` } }), a);
  for (const x of [{ [C3]: '150,-6' }, { [C3]: `${A1},a,1` }, { ['x'.repeat(20)]: `${A1},1,1` }]) await no('PUT', `graffiti/murate/${A1}`, mur('anna', [A1, C3], { giunte: x }), a);
  await ok('PUT', `graffiti/murate/${A1}`, mur('anna'), cap); await ok('DELETE', `graffiti/murate/${A1}`, undefined, a); await ok('PUT', `graffiti/murate/${C3}`, mur('capo'), cap);
  // admin
  await no('PUT', 'graffiti/admin/anna', true, a); await ok('GET', 'graffiti/admin/capo', undefined, cap);
  await no('DELETE', 'graffiti/pezzi/pezzo000000000000001', undefined, c); await ok('DELETE', 'graffiti/pezzi/pezzo000000000000003', undefined, cap); await ok('DELETE', 'graffiti/pezzi/pezzo000000000000001', undefined, a);
});
