import test from 'node:test';
import assert from 'node:assert/strict';
import { muri, filtra, vicini, distanza, nuovoId, annoDi, trovaLuoghi, trovaFirme, crewDi, crewTesto, crewCampo, tutteLeCrew, murate, bordi, daTesto, inTesto, disponi, sovrapposizione, giuntaDaTesto, giuntaInTesto } from '../core.js';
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
test('ritagli e cornici', () => {
  const t = { x0: 1, y0: 2, x1: 900, y1: 800, gradi: -1.5 }; assert.deepEqual(daTesto(inTesto(t)), t);
  for (const x of ['', 'a,b', '5,5,6,6', '-1,0,1000,1000', '0,0,1001,1000']) assert.equal(daTesto(x), null);
  const fai = f => { const d = new Uint8ClampedArray(100 * 60 * 4); for (let y = 0; y < 60; y++) for (let x = 0; x < 100; x++) d.set([...f(x, y), 255], (y * 100 + x) * 4); return bordi(d, 100, 60); };
  const muro = (x, y) => [(x * 37 + y * 11) % 200, (x * 13) % 255, y * 4], azz = [126, 184, 184];
  assert.deepEqual(fai((x, y) => x >= 10 && x < 90 && y >= 15 && y < 45 ? muro(x, y) : azz), { x0: 110, y0: 267, x1: 890, y1: 733, gradi: 0 });
  assert.equal(fai(muro), null); assert.equal(fai(() => azz), null);
  assert.equal(fai((x, y) => y < 20 ? [90, 150, 240] : muro(x, y)), null); // cielo solo in alto
});
test('giunture', () => {
  const g = { da: 'a', s: 150, dy: -6 }; assert.deepEqual(giuntaDaTesto(giuntaInTesto(g)), g); for (const x of ['', 'a', 'a,x,0', 'a,-5,0', 'a,5,900']) assert.equal(giuntaDaTesto(x), null);
  assert.deepEqual(disponi([1, 2, 1], [null, { s: 100, dy: 10 }, { s: 200, dy: -5 }]), [{ x: 0, y: 0, l: 1000 }, { x: 900, y: 10, l: 2000 }, { x: 2700, y: 5, l: 1000 }]);
  // un muro irregolare fotografato in due volte, con 48 punti in comune e la seconda foto più in alto di 4
  let n = 7; const caso = () => (n = n * 16807 % 2147483647) / 2147483647, W = 60, sassi = Array.from({ length: W * 24 }, () => caso() * 255), muro = (x, y) => sassi[(y >> 3) * W + (x >> 3)];
  const scatta = (x0, y0, w) => { const d = new Uint8Array(w * 160); for (let y = 0; y < 160; y++) for (let x = 0; x < w; x++) d[y * w + x] = muro(x + x0, y + y0); return { d, w, h: 160 }; };
  const r = sovrapposizione(scatta(0, 8, 200), scatta(152, 12, 200)); assert.deepEqual([r.s, r.dy], [300, 25]);
  assert.equal(sovrapposizione(scatta(0, 8, 200), scatta(240, 8, 200)), null);
  const liscio = { d: new Uint8Array(200 * 160).fill(90), w: 200, h: 160 }; assert.equal(sovrapposizione(liscio, liscio), null);
  const m = murate({ x: { pezzi: 'a,b', uid: 'u', il: 1, giunte: { b: 'a,150,3', via: 'a,1,1' } } }, { a: {}, b: {} })[0]; assert.deepEqual(m.giunte, { b: { da: 'a', s: 150, dy: 3 } });
});
