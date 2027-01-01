import test from 'node:test'; import assert from 'node:assert/strict';
import { casaDiEsempio } from '../js/esempio.js'; import * as M from '../js/modello.js'; import { modifichePiano, converti } from '../js/pianta.js';
test('casa di esempio: stanze e mobili al loro posto', () => {
  const s = casaDiEsempio();
  assert.deepEqual(M.leggiDisegno(s.piani.T).stanze.map(x => x.nome).sort(), ['Bagno', 'Cucina', 'Garage', 'Ingresso', 'Soggiorno']);
  assert.deepEqual(M.leggiDisegno(s.piani.P).stanze.map(x => x.nome).sort(), ['Bagno', 'Camera', 'Camera ospiti', 'Corridoio', 'Ripostiglio', 'Studio']);
  for (const [id, p] of Object.entries(s.posti)) if (!p.in) assert.ok(M.stanzaDi(s, p), id + ' fuori dalle stanze');
  for (const o of Object.values(s.oggetti)) if (o.posto) assert.ok(s.posti[o.posto], o.nome);
  assert.deepEqual(M.percorso(s, 'T_sca-2'), ['Piano terra', 'Garage', 'Scaffale garage', 'Ripiano 2']);
});
test('ricerca: accenti, plurali, errori, etichette', () => {
  const s = casaDiEsempio(), primo = q => M.cerca(s, q).oggetti[0]?.nome;
  assert.equal(primo('trapano'), 'Trapano avvitatore'); assert.equal(primo('trpaano'), 'Trapano avvitatore'); assert.equal(primo('passaporti'), 'Passaporto');
  assert.equal(primo('notaio'), 'Rogito della casa'); assert.equal(primo('cavo usb'), 'Cavi USB'); assert.equal(primo('zzz'), undefined);
  assert.equal(M.cerca(s, 'schedario').posti[0].nome, 'Schedario');
  assert.ok(M.cerca(s, 'documenti').oggetti.length >= 6);
});
test('applica e annulla riportano allo stato di prima', () => {
  const s = casaDiEsempio(), prima = structuredClone(s);
  for (const m of [M.eliminaPosto(s, 'T_cas'), M.sposta(s, 'e1', 'P_arc'), { 'oggetti/nuovo': { nome: 'x' }, 'posti/T_ban/nome': 'y' }]) { const inv = M.applica(s, m); M.applica(s, inv); assert.deepEqual(s, prima); }
});
test('eliminare un mobile non elimina le cose', () => {
  const s = casaDiEsempio(), n = Object.keys(s.oggetti).length; M.applica(s, M.eliminaPosto(s, 'T_cas'));
  assert.equal(Object.keys(s.oggetti).length, n); assert.equal(M.cose(s, null).length, 6);
});
test('la storia tiene le ultime 8 posizioni', () => {
  const s = casaDiEsempio(); for (let i = 0; i < 15; i++) M.applica(s, M.sposta(s, 'e1', i % 2 ? 'T_ban' : 'T_sca', 2e12 + i));
  assert.equal(Object.keys(s.oggetti.e1.storia).length, 8);
});
test('aggiornare da Pianta conserva contenuto e mobili pieni', async () => {
  const G = await import('../js/geom.js'); const d = G.emptyDoc(); const q = [[0, 0], [400, 0], [400, 300], [0, 300]].map(([x, y]) => ({ x, y }));
  q.forEach((p, i) => G.addWall(d, p, q[(i + 1) % 4], { thickness: 20 }));
  d.items.push({ id: 'a', kind: 'armadio', x: 100, y: 40, w: 100, d: 60, rot: 0 }, { id: 'b', kind: 'armadio', x: 250, y: 40, w: 100, d: 60, rot: 0 }, { id: 'c', kind: 'lampadario', x: 9, y: 9, w: 9, d: 9 });
  const s = {}; const o = { nome: 'P', ordine: 0, origine: { progetto: 'x', rev: 1 } };
  M.applica(s, modifichePiano(s, 'X', d, o).modifiche); assert.deepEqual(Object.keys(s.posti), ['X_a', 'X_b']);
  M.applica(s, { 'oggetti/k': { nome: 'k', posto: 'X_a' }, 'posti/X_a/nome': 'Mio' });
  d.items = [{ id: 'z', kind: 'armadio', x: 100, y: 200, w: 100, d: 60, rot: 0 }];
  const r = modifichePiano(s, 'X', d, o); M.applica(s, r.modifiche);
  assert.equal(r.tenuti, 1); assert.deepEqual(Object.keys(s.posti).sort(), ['X_a', 'X_z']); assert.equal(s.posti.X_a.nome, 'Mio');
  assert.throws(() => converti({}));
});
