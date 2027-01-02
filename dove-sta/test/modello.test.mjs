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
test('aggiornare da Pianta: contenuto, mobili spariti, scelte fatte qui', async () => {
  const G = await import('../js/geom.js'); const d = G.emptyDoc(); const q = [[0, 0], [400, 0], [400, 300], [0, 300]].map(([x, y]) => ({ x, y }));
  q.forEach((p, i) => G.addWall(d, p, q[(i + 1) % 4], { thickness: 20 })); d.rooms.push({ id: 'r', x: 50, y: 150, name: 'Studio' });
  const mob = (id, x, y = 40) => ({ id, kind: 'armadio', x, y, w: 100, d: 60, rot: 0 }), o = { nome: 'P', ordine: 0, origine: { progetto: 'x', rev: 1 } }, s = {};
  const agg = () => { const r = modifichePiano(s, 'X', d, o); M.applica(s, r.modifiche); return r; };
  const A = mob('a', 100), B = mob('b', 250), C = mob('c', 100, 200), E = mob('e', 250, 200);
  d.items = [A, B, C, E, { id: 'l', kind: 'lampadario', x: 9, y: 9, w: 9, d: 9 }]; agg(); assert.deepEqual(Object.keys(s.posti), ['X_a', 'X_b', 'X_c', 'X_e']);
  M.applica(s, { 'posti/p1': { nome: 'Cassetto 1', in: 'X_a', ordine: 1 }, 'posti/p2': { nome: 'Cassetto 2', in: 'X_a', ordine: 2 }, 'oggetti/k': { nome: 'k', posto: 'X_a' }, 'oggetti/h': { nome: 'h', posto: 'p1' }, 'oggetti/j': { nome: 'j', posto: 'p2' }, 'posti/X_c/x': 150 });
  M.applica(s, { 'piani/X/disegno': s.piani.X.disegno.replace('"nome":"Studio"', '"nome":"Ufficio"') }); M.applica(s, M.eliminaPosto(s, 'X_e'));
  // tolti a (pieno) e b (vuoto); c spostato qui ma non in Pianta; e eliminato qui
  d.items = [C, E]; let r = agg(); assert.deepEqual(r.spariti, ['X_a']); assert.ok(s.posti.X_a.sparito); assert.ok(!s.posti.X_b); assert.equal(s.posti.X_c.x, 150); assert.ok(!s.posti.X_e);
  assert.equal(M.leggiDisegno(s.piani.X).stanze[0].nome, 'Ufficio'); assert.equal(M.spariti(s)[0].cose.length, 3); assert.equal(M.cerca(s, 'cassetto').posti.length, 0); assert.equal(agg().spariti.length, 0);
  // annulla in Pianta: torna com'era
  d.items = [A, C]; agg(); assert.ok(!s.posti.X_a.sparito); assert.equal(s.oggetti.h.posto, 'p1'); d.items = [{ ...C, x: 180 }]; agg(); assert.equal(s.posti.X_c.x, 180);
  // trasloco: il cassetto omonimo si unisce, l'altro si sposta intero
  const prima = structuredClone(s); M.applica(s, { 'posti/z1': { nome: 'cassetto 1', in: 'X_c', ordine: 1 } }); M.applica(s, M.trasloca(s, 'X_a', 'X_c'));
  assert.deepEqual([s.oggetti.k.posto, s.oggetti.h.posto, s.oggetti.j.posto, s.posti.p2.in, s.posti.p1, s.posti.X_a], ['X_c', 'z1', 'p2', 'X_c', undefined, undefined]);
  // una per una: il mobile se ne va con l'ultima
  M.applica(prima, { ...M.sposta(prima, 'k', 'X_c'), ...M.svuotati(prima, ['k']) }); assert.ok(prima.posti.X_a); M.applica(prima, { ...M.sposta(prima, 'h', 'X_c'), ...M.sposta(prima, 'j', 'X_c'), ...M.svuotati(prima, ['h', 'j']) }); assert.deepEqual(Object.keys(prima.posti), ['X_c']);
  assert.throws(() => converti({}));
});
test('interno: modelli, nomi, riuso e cose sciolte', async () => {
  const I = await import('../js/interno.js'), { TIPI } = await import('../js/tipi.js'); let n = 0; const id = () => 'q' + ++n;
  for (const k of Object.keys(TIPI)) for (const w of [50, 100, 300]) for (const m of I.modelli({ tipo: k, w })) { const b = I.daModello(m); assert.ok(b.col.length || b.sopra || b.sotto, m); for (const x of b.col.flat()) assert.ok('rcav'.includes(x.t), m); }
  assert.equal(I.daModello(I.modelli({ tipo: 'armadio', w: 200, ante: 6 })[0]).col.length, 3);
  const s = { posti: { A: { nome: 'Armadio', tipo: 'armadio', x: 1, w: 100 } }, oggetti: {} }; assert.equal(I.daDescrivere(s).length, 1);
  M.applica(s, I.salvaInterno(s, 'A', I.daModello('^ r a | c c'), id).modifiche); assert.equal(I.daDescrivere(s).length, 0);
  assert.deepEqual(M.figli(s, 'A').map(p => p.nome), ['Sopra', 'Ripiano a sinistra', 'Appeso a sinistra', 'Cassetto 1 a destra', 'Cassetto 2 a destra']);
  const c2 = M.figli(s, 'A')[4].id, rip = M.figli(s, 'A')[1].id;
  M.applica(s, { 'oggetti/x': { nome: 'x', posto: c2 }, 'oggetti/y': { nome: 'y', posto: rip }, 'posti/SC': { nome: 'Scatola', tipo: 'scatola', in: rip }, 'oggetti/z': { nome: 'z', posto: 'SC' } });
  assert.deepEqual(I.salvaInterno(s, 'A', I.interno(s, 'A'), id).modifiche, {}); // salvare senza cambiare non scrive niente
  // tre cassetti in una colonna: i due che c'erano restano con quello che contengono; via ripiano e appendiabiti
  const r = I.salvaInterno(s, 'A', I.riusa(I.interno(s, 'A'), I.daModello('c c c')), id), inv = structuredClone(s); M.applica(s, r.modifiche);
  assert.equal(s.oggetti.x.posto, c2); assert.equal(s.posti[c2].nome, 'Cassetto 2'); assert.equal(s.oggetti.y.posto, 'A'); assert.equal(s.posti.SC.in, 'A'); assert.equal(s.oggetti.z.posto, 'SC'); assert.equal(r.sciolte, 1);
  assert.deepEqual(I.daPrecisare(s).map(o => o.nome), ['y']); assert.deepEqual(I.scatole(s, 'A').map(p => p.id), ['SC']);
  const a = structuredClone(inv), back = M.applica(a, r.modifiche); M.applica(a, back); assert.deepEqual(a, inv);
  { const w = structuredClone(inv), q = I.interno(w, 'A'); q.col[1].lar = 1.537; q.col[1][0].alt = .4; M.applica(w, I.salvaInterno(w, 'A', q, id).modifiche); const z = I.interno(w, 'A'); assert.deepEqual([z.col[0].lar, z.col[1].lar, z.col[1][0].alt], [1, 1.54, .4]); assert.deepEqual(I.salvaInterno(w, 'A', z, id).modifiche, {}); }
  // parti create con la prima versione
  const v = { posti: { B: { nome: 'B', tipo: 'credenza', x: 1 }, b1: { nome: 'Anta 1', tipo: 'anta', in: 'B', ordine: 1 }, b2: { nome: 'Anta 2', tipo: 'anta', in: 'B', ordine: 2 } } };
  assert.equal(I.interno(v, 'B').col.length, 2); M.applica(v, I.salvaInterno(v, 'B', I.interno(v, 'B'), id).modifiche); assert.equal(v.posti.b1.nome, 'Sportello a sinistra');
});
