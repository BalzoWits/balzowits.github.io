// Prove online con gli emulatori di Firebase (vedi CLAUDE.md): accesso, regole, inviti, sincronizzazione, coda offline, Pianta.
const pagine = []; const { chromium } = require('playwright'), fs = require('fs'), assert = require('assert/strict');
const SITO = process.env.SITO || 'http://localhost:8123/', NS = 'officina-dee34-default-rtdb', DB = 'http://127.0.0.1:9000';
const capo = { Authorization: 'Bearer owner' }, api = (v, o = {}) => fetch(`${DB}/${v}.json?ns=${NS}`, { ...o, headers: capo }).then(r => r.json());
(async () => {
  const r = await api('.settings/rules', { method: 'PUT', body: fs.readFileSync(__dirname + '/../database.rules.json', 'utf8') }); assert.equal(r.status, 'ok', JSON.stringify(r)); await api('', { method: 'DELETE' });
  const b = await chromium.launch(), errori = [];
  const persona = async (sub, nome, url = '') => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); p.setDefaultTimeout(9000); pagine.push(p); p.on('pageerror', e => errori.push(nome + ': ' + e.message));
    await p.goto(SITO + '?emulatore' + url); await p.waitForFunction(() => window.__archivio);
    await p.evaluate(([sub, name]) => { const a = window.__archivio; return a.A.signInWithCredential(a.auth, a.A.GoogleAuthProvider.credential(JSON.stringify({ sub, email: sub + '@esempio.it', email_verified: true, name }))).then(() => {}); }, [sub, nome]);
    return p;
  };
  const ok = t => console.log('ok  ' + t);
  const ana = await persona('ana', 'Ana'); await ana.locator('dialog input').fill('Casa prova'); await ana.click('dialog .primo'); await ana.getByText('Com’è fatta la tua casa?').waitFor(); ok('primo accesso e creazione della casa');
  const casa = await ana.evaluate(() => window.__archivio.casa), uid = await ana.evaluate(() => window.__archivio.utente.uid);
  // progetto di Pianta nello stesso account
  const doc = await ana.evaluate(async () => { const G = await import('./js/geom.js'), d = G.emptyDoc('Casa mia'); [[0, 0], [600, 0], [600, 400], [0, 400]].map(([x, y]) => ({ x, y })).forEach((p, i, q) => G.addWall(d, p, q[(i + 1) % 4], { thickness: 20 })); d.rooms.push({ id: 'r', x: 50, y: 50, name: 'Studio' }); d.items.push({ id: 'i1', kind: 'armadio', x: 200, y: 45, w: 200, d: 60, h: 240, rot: 0 }); return d; });
  await api(`users/${uid}/pianta`, { method: 'PUT', body: JSON.stringify({ meta: { pp: { name: 'Casa mia', rev: 1, updated: Date.now() } }, data: { pp: { rev: 1, json: JSON.stringify(doc) } } }) });
  await ana.click('text=Prendila da Pianta'); await ana.click('dialog .cosa'); await ana.fill('dialog input', 'Piano terra'); await ana.click('dialog .primo'); await ana.locator('#mappa .nome-stanza', { hasText: 'Studio' }).waitFor(); ok('piano importato da Pianta');
  await ana.locator('#mappa [data-t=posto]').click(); await ana.fill('#nuova', 'Passaporto'); await ana.press('#nuova', 'Enter'); await ana.locator('#pannello .cosa', { hasText: 'Passaporto' }).waitFor();
  // estraneo
  const ciro = await persona('ciro', 'Ciro'); await ciro.locator('dialog').waitFor();
  const nega = (p, via, v) => p.evaluate(([via, v]) => { const a = window.__archivio; return (v === undefined ? a.get(via) : a.D.set(a.rif(via), v)).then(() => 'PERMESSO', () => 'negato'); }, [via, v]);
  const cu = await ciro.evaluate(() => window.__archivio.utente.uid), D = `dovesta/${casa}/`;
  for (const [via, v] of [[D + 'dati'], [D + 'membri'], [D + 'invito'], [D + 'foto/x'], ['dovesta'], [`users/${uid}/pianta/meta`], [D + 'dati/info/nome', 'x'], [D + 'foto/x', 'x'], [D + 'membri/' + cu, { nome: 'C', ruolo: 'proprietario' }], [D + 'membri/' + cu, { nome: 'C', ruolo: 'membro' }], [D + 'membri/' + cu, { nome: 'C', ruolo: 'membro', codice: 'a'.repeat(32) }]]) assert.equal(await nega(ciro, via, v), 'negato', via);
  ok('un estraneo non legge e non scrive niente');
  // invito
  await ana.click('#menu'); await ana.click('text=Invita qualcuno'); const link = await ana.locator('[aria-label="Link di invito"]').inputValue(); const inv = link.split('#')[1];
  const bea = await persona('bea', 'Bea', '#' + inv); await bea.locator('#mappa .nome-stanza', { hasText: 'Studio' }).waitFor(); await bea.fill('#cerca', 'passaporto'); await bea.locator('#pannello .cosa', { hasText: 'Passaporto' }).waitFor(); ok('chi è invitato entra e trova le cose');
  const bu = await bea.evaluate(() => window.__archivio.utente.uid);
  for (const [via, v] of [[D + 'membri/' + bu + '/ruolo', 'proprietario'], [D + 'membri/' + uid, null], [D + 'membri/' + cu, { nome: 'C', ruolo: 'membro' }], [D + 'invito'], [D + 'foto/grande', 'x'.repeat(400001)]]) assert.equal(await nega(bea, via, v), 'negato', via);
  assert.equal(await nega(bea, D + 'foto/f1', 'data:image/jpeg;base64,AA'), 'PERMESSO'); ok('un membro non si promuove, non toglie altri, non invita');
  // sincronizzazione nei due sensi
  await bea.fill('#cerca', ''); await bea.waitForTimeout(200); await bea.locator('#mappa [data-t=posto]').click(); await bea.fill('#nuova', 'Martello'); await bea.press('#nuova', 'Enter');
  await ana.fill('#cerca', 'martello'); await ana.locator('#pannello .cosa', { hasText: 'Martello' }).waitFor(); ok('quello che aggiunge uno compare all’altro');
  // senza rete, poi pagina chiusa e riaperta
  await ana.evaluate(() => window.__archivio.D.goOffline(window.__archivio.db)); await ana.fill('#cerca', ''); await ana.waitForTimeout(200); await ana.fill('#nuova', 'Torcia'); await ana.press('#nuova', 'Enter'); await ana.click('text=Decido dopo');
  assert.equal(Object.values((await api(D + 'dati/oggetti'))).some(o => o.nome === 'Torcia'), false); await ana.goto('about:blank'); await ana.goto(SITO + '?emulatore');
  for (let i = 0; i < 40 && !Object.values(await api(D + 'dati/oggetti')).some(o => o.nome === 'Torcia'); i++) await new Promise(r => setTimeout(r, 200));
  assert.ok(Object.values(await api(D + 'dati/oggetti')).some(o => o.nome === 'Torcia')); ok('le modifiche fatte senza rete partono alla riapertura');
  // aggiornamento da Pianta: il contenuto resta
  doc.items[0].x = 300;
  const salva = async rev => { await api(`users/${uid}/pianta/meta/pp`, { method: 'PUT', body: JSON.stringify({ name: 'Casa mia', rev, updated: Date.now() }) }); await new Promise(r => setTimeout(r, 700)); await api(`users/${uid}/pianta/data/pp`, { method: 'PUT', body: JSON.stringify({ rev, json: JSON.stringify(doc) }) }); };
  await salva(2); await ana.locator('#avviso', { hasText: 'aggiornato da Pianta' }).waitFor(); await ana.waitForTimeout(300);
  const dati = await api(D + 'dati'); assert.equal(Object.values(dati.posti)[0].x, 300); assert.equal(Object.values(dati.oggetti).filter(o => dati.posti[o.posto]).length, 2); ok('salvando in Pianta la casa si aggiorna da sola e il contenuto resta');
  doc.items = [{ ...doc.items[0], id: 'i2', kind: 'cassettiera', x: 120, y: 340, w: 100, d: 50 }]; await salva(3); await ana.locator('dialog.mancano').waitFor(); if (process.env.SCATTI) await ana.screenshot({ path: process.env.SCATTI + '/m1.png' });
  await bea.getByText('Non c’è più nella pianta').waitFor(); await bea.click('[aria-label=Indietro]'); await bea.locator('.allarme').waitFor(); await bea.waitForTimeout(500); if (process.env.SCATTI) await bea.screenshot({ path: process.env.SCATTI + '/m3.png' });
  await ana.click('.mancano .primo'); await ana.waitForTimeout(500); if (process.env.SCATTI) await ana.screenshot({ path: process.env.SCATTI + '/m2.png' });
  await ana.click('text=Sposta tutto in un mobile'); await ana.waitForTimeout(600); await ana.locator('#mappa [aria-label=Cassettiera]').click({ force: true }); await ana.getByText('Com’è fatto Cassettiera?').waitFor(); await ana.click('.modelli >> text=4 cassetti'); await ana.click('.pz >> text=Cassetto 2'); await ana.waitForTimeout(400);
  const d3 = await api(D + 'dati'); assert.equal(Object.values(d3.posti).filter(p => !p.in).length, 1); assert.equal(Object.values(d3.posti).length, 5); assert.equal(Object.values(d3.oggetti).filter(o => d3.posti[o.posto]).length, 2); ok('mobile pieno tolto in Pianta: avviso a tutti e cose riposizionate');
  // foto
  await ana.fill('#cerca', 'martello'); await ana.waitForTimeout(250); await ana.click('#pannello .cosa'); const [fc] = await Promise.all([ana.waitForEvent('filechooser'), ana.click('[aria-label="Aggiungi una foto"]')]); await fc.setFiles(__dirname + '/../icone/icona-512.png'); await ana.locator('.foto img').waitFor(); ok('foto ridotta, salvata e mostrata');
  // rimozione di un membro, poi eliminazione
  await ana.click('#menu'); await ana.click('.persone button'); await ana.click('dialog .pericolo'); await bea.getByText('Come si chiama la casa?').waitFor(); assert.equal(await nega(bea, D + 'dati'), 'negato'); ok('chi viene tolto perde subito l’accesso');
  const A2 = ana.locator('#pannello >> text=Elimina la casa'); await A2.click(); await ana.click('dialog .pericolo'); await ana.getByText('Come si chiama la casa?').waitFor(); assert.equal(await api('dovesta/' + casa), null); ok('casa eliminata senza lasciare resti');
  assert.deepEqual(errori, []); await b.close();
})().catch(async e => { console.error('ERRORE', e); for (const [i, p] of pagine.entries()) await p.screenshot({ path: `${process.env.SCATTI || '/tmp'}/e2e-${i}.png` }).catch(() => {}); process.exit(1); });
