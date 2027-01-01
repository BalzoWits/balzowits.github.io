import test from 'node:test';
import assert from 'node:assert/strict';
import { muri, filtra, vicini, distanza, nuovoId, annoDi, trovaLuoghi, trovaFirme, crewDi, crewTesto, crewCampo, tutteLeCrew, murate } from '../core.js';
import { readFileSync } from 'node:fs';
const L = JSON.parse(readFileSync(new URL('../luoghi.json', import.meta.url)));
const T = y => +new Date(y, 5, 1);
const d = {
  a: { muro: 'm1', lat: 44.8, lng: 10.3, creato: 1, scattata: T(2026), anno: 1998, tag: 'Né', tipo: 'pezzo', buff: { come: 'coperto' }, citta: 'Parma' },
  b: { muro: 'm1', lat: 44.9, lng: 10.3, creato: 2, scattata: T(2025), tag: 'Oca', tipo: 'tag' },
  c: { muro: 'm2', lat: 44.8001, lng: 10.3, creato: 3, scattata: T(2024), tipo: 'murale', buff: { come: 'buffato' } },
};
test('muri: ordine e posizione', () => {
  const m = muri(d); assert.equal(m.length, 2);
  assert.deepEqual(m[0].pezzi.map(p => p.id), ['b', 'a']); assert.equal(m[0].lat, 44.8); assert.equal(annoDi(m[0].pezzi[1]), 1998);
  assert.deepEqual(muri(null), []);
});
test('filtri', () => {
  const m = muri(d), n = f => filtra(m, f).map(w => w.id + ':' + w.mostra.id).join();
  assert.equal(n({}), 'm1:b,m2:c'); assert.equal(n({ stato: 'visibili' }), 'm1:b'); assert.equal(n({ stato: 'spariti' }), 'm1:a,m2:c');
  assert.equal(n({ testo: 'ne parma' }), 'm1:a'); assert.equal(n({ tipo: 'murale' }), 'm2:c'); assert.equal(n({ anno: '1998' }), 'm1:a');
});
test('vicini, distanza, id', () => {
  assert.ok(Math.abs(distanza({ lat: 44.8, lng: 10.3 }, { lat: 44.8001, lng: 10.3 }) - 11.1) < .2);
  assert.deepEqual(vicini(muri(d), { lat: 44.8, lng: 10.3 }).map(w => w.id), ['m1', 'm2']);
  assert.match(nuovoId(), /^[A-Za-z0-9]{20}$/);
});
test('località, anche scritte male', () => {
  const p = q => trovaLuoghi(L, q)[0]?.nome;
  for (const q of ["Sant'Ilario d'Enza", 'Sant’Ilario d’Enza', 'santilario denza', 'sant ilario d enza', 'Santi Ilaria e Denza', "sant'ilario d"]) assert.equal(p(q), "Sant'Ilario d'Enza", q);
  assert.equal(p('parma'), 'Parma'); assert.equal(p('bolog'), 'Bologna'); assert.equal(p('reggio emil'), 'Reggio Emilia'); assert.equal(p('roma'), 'Roma'); assert.equal(p('milano'), 'Milano');
  assert.deepEqual(trovaLuoghi(L, 'pa'), []); assert.deepEqual(trovaLuoghi(L, 'xqzwkjh'), []);
});
test('tag e crew mentre si scrive', () => {
  const m = muri({ ...d, e: { ...d.b, muro: 'm3', tag: 'oca', crew: 'I Neri,' } });
  assert.deepEqual(trovaFirme(m, 'oc'), [{ nome: 'Oca', cosa: 'Tag', n: 2 }]);
  assert.deepEqual(trovaFirme(m, 'ne').map(x => x.cosa + x.nome), ['CrewI Neri', 'TagNé']); assert.deepEqual(trovaFirme(m, ''), []);
});
test('più crew', () => {
  assert.deepEqual(crewDi('wks  tka'), ['wks', 'tka']); assert.deepEqual(crewDi('I Neri, WKS,wks'), ['I Neri', 'WKS']); assert.deepEqual(crewDi(null), []);
  for (const x of ['WKS', 'WKS TKA', 'I Neri,', 'I Neri, WKS']) assert.deepEqual(crewDi(crewTesto(x)), crewDi(x));
  assert.equal(crewTesto('WKS TKA'), 'WKS, TKA'); assert.equal(crewCampo('WKS, TKA'), 'WKS TKA'); assert.equal(crewCampo('I Neri, WKS'), 'I Neri, WKS'); assert.equal(crewCampo('I Neri,'), 'I Neri,'); assert.equal(crewCampo(null), '');
  const m = muri({ x: { ...d.b, muro: 'x', crew: 'WKS, TKA' }, y: { ...d.b, muro: 'y', crew: 'WKS' }, z: { ...d.b, muro: 'z', crew: 'WKSX' } }), n = crew => filtra(m, { crew }).map(w => w.id).join();
  assert.equal(n('WKS'), 'x,y'); assert.equal(n('tka'), 'x'); assert.deepEqual(tutteLeCrew(m), ['TKA', 'WKS', 'WKSX']);
  assert.deepEqual(trovaFirme(m, 'tk'), [{ nome: 'TKA', cosa: 'Crew', n: 1 }]); assert.equal(trovaFirme(m, 'wks')[0].n, 2);
});
test('murate', () => {
  const p = { a: {}, b: {}, c: {}, d: {} };
  assert.deepEqual(murate(null, p), []);
  assert.deepEqual(murate({ x: { pezzi: 'c,a,via,a', uid: 'u', il: 2 }, y: { pezzi: 'b,c', uid: 'v', il: 1 }, z: { pezzi: 'd,via', uid: 'v', il: 3 } }, p).map(m => [m.id, m.pezzi]), [['y', ['b', 'c']]]);
  assert.deepEqual(murate({ x: { pezzi: 'c,a,via', uid: 'u', il: 2 } }, p)[0].pezzi, ['c', 'a']);
});
