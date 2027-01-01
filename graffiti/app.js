import * as D from './dati.js?v=13';
import { TIPI, muri, filtra, vicini, annoDi, distanza, metri, nuovoId, trovaLuoghi, trovaFirme, murate, inTesto, giuntaInTesto, disponi, crewDi, crewTesto, crewCampo, tutteLeCrew } from './core.js?v=13';
import { metti as mettiSfondo } from './sfondo.js?v=13';
import { foto, ritaglia, ritocca, inFila, cornice, giuntura, sfuma, riaccosta, aggiusta, riempi as riempiTele } from './collage.js?v=13';
import { prepara, anteprima } from './foto.js?v=13';

const $ = id => document.getElementById(id), L = window.L;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const mem = { leggi: k => { try { return JSON.parse(localStorage.getItem('graffiti.' + k)); } catch { return null; } }, scrivi: (k, v) => { try { localStorage.setItem('graffiti.' + k, JSON.stringify(v)); } catch { /* pieno o vietato */ } } };
const giorno = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const giornoOra = t => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const nome = p => p.tag || crewDi(p.crew).join(', ') || 'Tag non letta';
const luogo = w => [w.via, w.citta].filter(Boolean).join(', ');
const COME = { buffato: 'Buffato', coperto: 'Coperto da un altro pezzo' };

const filtro = { testo: '', stato: '', tipo: '', anno: '', crew: '', miei: '' };
let pezzi = {}, tutti = [], visti = [], caricati = 0, io = null, attivo = false;

let tAvviso;
function avviso(t, ms = 5000) { const a = $('avviso'); a.textContent = t; a.hidden = !t; clearTimeout(tAvviso); if (t && ms) tAvviso = setTimeout(() => { a.hidden = true; }, ms); }

const mini = p => `<span class="im${p.buff ? ' via' : ''}"><img src="${esc(D.immagine('mini', p.id))}" loading="lazy" alt=""></span>`;

/* ---------- mappa ---------- */
const vista = mem.leggi('vista');
const mappa = L.map('mappa', { zoomControl: false, maxZoom: 20, minZoom: 3, worldCopyJump: true }).setView(vista?.c || [42.6, 12.5], vista?.z || 6);
L.control.zoom({ position: 'topright', zoomInTitle: 'Ingrandisci', zoomOutTitle: 'Riduci' }).addTo(mappa);
mappa.attributionControl.setPrefix(false).setPosition('bottomleft');
mappa.attributionControl.addAttribution('<a href="https://www.geonames.org">GeoNames</a>');
mettiSfondo(mappa, L);
const gruppo = L.markerClusterGroup({
  maxClusterRadius: 56, showCoverageOnHover: false, spiderfyOnMaxZoom: true,
  iconCreateFunction: c => L.divIcon({ className: 'grappolo', html: String(c.getChildCount()), iconSize: [46, 46] }),
}).addTo(mappa);
const spillo = w => L.marker([w.lat, w.lng], {
  title: [nome(w.mostra), luogo(w)].filter(Boolean).join(', '), alt: nome(w.mostra),
  icon: L.divIcon({ className: 'spillo', iconSize: [58, 58], iconAnchor: [29, 65], html: mini(w.mostra) + (w.pezzi.length > 1 ? `<span class="n">${w.pezzi.length}</span>` : '') }),
}).on('click', () => apri(w.id, w.mostra.id));
mappa.on('moveend', () => { mem.scrivi('vista', { c: mappa.getCenter(), z: mappa.getZoom() }); if (posa) aggiornaPosa(); else disegnaGalleria(); });

/* ---------- elenco ---------- */
let insiemi = [], conMurate = false; // murate: pezzi affiancati, in ordine da sinistra
const murataDi = id => insiemi.find(m => m.pezzi.includes(id));
const fili = L.layerGroup(); // linea fra gli spilli della stessa murata, solo da vicino
const mostraFili = () => { if (mappa.getZoom() >= 17) fili.addTo(mappa); else fili.remove(); };
mappa.on('zoomend', mostraFili);
function disegnaFili() {
  fili.clearLayers(); mostraFili();
  for (const m of insiemi) {
    const v = m.pezzi.map(id => visti.find(w => w.id === pezzi[id].muro)).filter(Boolean).map(w => [w.lat, w.lng]);
    if (new Set(v.map(String)).size > 1) L.polyline(v, { color: '#17181a', weight: 6, opacity: .75, interactive: false }).addTo(fili);
  }
}
async function ricarica() {
  try {
    const [p, m] = await Promise.all([D.leggi(), D.leggiMurate()]);
    pezzi = p || {}; conMurate = !!m; insiemi = murate(m, pezzi); caricati = Date.now(); attivo = true;
    tutti = muri(pezzi); ridisegna();
  } catch (e) {
    $('conta').textContent = e.negato ? 'La mappa non è ancora attiva.' : e.message;
    avviso($('conta').textContent, 0);
  }
}
function ridisegna() {
  visti = filtra(tutti, filtro);
  gruppo.clearLayers(); gruppo.addLayers(visti.map(spillo)); disegnaFili();
  disegnaGalleria();
  const elenco = k => [...new Set(Object.values(pezzi).map(p => p[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map(v => `<option value="${esc(v)}">`).join('');
  $('elTag').innerHTML = elenco('tag');
  $('bFiltri').classList.toggle('attivo', !!(filtro.stato || filtro.tipo || filtro.anno || filtro.crew || filtro.miei));
}
const scheda = (p, w) => `<button type="button" class="pz" data-m="${esc(w.id)}" data-p="${esc(p.id)}">${mini(p)}<b>${esc(nome(p))}</b><small>${esc([p.anno, w.via || w.citta].filter(Boolean).join(', ') || TIPI[p.tipo])}</small></button>`;
function disegnaGalleria() {
  if (!attivo) return;
  const b = mappa.getBounds(), qui = visti.filter(w => b.contains([w.lat, w.lng]));
  const v = qui.flatMap(w => w.buoni.map(p => [p, w])).sort((x, y) => y[0].creato - x[0].creato);
  const n = v.length, tot = visti.reduce((s, w) => s + w.buoni.length, 0), cerca = Object.values(filtro).some(Boolean);
  $('conta').textContent = n ? `${n} ${n === 1 ? 'pezzo' : 'pezzi'} ${filtro.crew ? `di ${filtro.crew} ` : ''}in questa zona${n > 120 ? ', qui gli ultimi 120' : ''}`
    : tot ? `Qui non c’è niente. ${tot === 1 ? 'C’è 1 pezzo' : `Ci sono ${tot} pezzi`} in altre zone.` : cerca ? 'Nessun pezzo corrisponde alla ricerca.' : 'La mappa è vuota. Aggiungi il primo pezzo.';
  $('griglia').innerHTML = v.slice(0, 120).map(x => scheda(...x)).join('') + (!n && tot ? '<button type="button" id="bTutti">Mostrali sulla mappa</button>' : '');
}
const inquadra = () => { if (visti.length) mappa.fitBounds(L.latLngBounds(visti.map(w => [w.lat, w.lng])), { padding: [60, 60], maxZoom: 17 }); };
$('griglia').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'bTutti') inquadra(); else apri(b.dataset.m, b.dataset.p); });
function mostraVista(v) { document.body.dataset.vista = v; $('viste').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); }
$('viste').addEventListener('click', e => { if (e.target.dataset.v) mostraVista(e.target.dataset.v); });

/* ---------- ricerca e filtri ---------- */
let tq, giro = 0, arrivo = null; // arrivo = segno sul luogo cercato
function proponi(voci, coda = '') {
  const u = $('proposte');
  u.innerHTML = voci.map((v, i) => `<button type="button" data-i="${i}"><span>${esc(v.nome)}</span>${v.cosa ? `<small>${esc(v.cosa)}${v.n ? `, ${v.n === 1 ? '1 pezzo' : v.n + ' pezzi'}` : ''}</small>` : ''}</button>`).join('') + coda;
  u.hidden = !u.innerHTML;
  u.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i) vaiA(voci[b.dataset.i]); else cercaFuori(); };
}
const nienteProposte = () => { giro++; proponi([]); };
function vaiA(l) {
  nienteProposte(); clearTimeout(tq); $('q').blur();
  if (l.cosa === 'Crew') return soloCrew(l.nome);
  if (l.cosa === 'Tag') { filtro.crew = ''; $('q').value = filtro.testo = l.nome; ridisegna(); return inquadra(); }
  if (posa) { posa.mossa = true; $('q').value = l.nome.split(',')[0]; } else { filtro.testo = ''; $('q').value = ''; ridisegna(); mostraVista('mappa'); }
  // subito e senza animazione: così niente la interrompe a metà (tastiera che si chiude, GPS)
  if (l.limiti) mappa.fitBounds(l.limiti, { maxZoom: 18, animate: false }); else mappa.setView(l, l.zoom || 18, { animate: false });
  arrivo?.remove(); arrivo = null;
  if (!posa) arrivo = L.circleMarker(l, { radius: 9, weight: 3, color: '#fff', fillColor: '#d92f4b', fillOpacity: 1, interactive: false }).bindTooltip(esc(l.nome.split(',')[0]), { permanent: true, direction: 'top', offset: [0, -10], className: 'arrivo' }).addTo(mappa);
}
function soloCrew(c) { Object.assign(filtro, { testo: '', stato: '', tipo: '', anno: '', crew: c, miei: '' }); $('q').value = ''; ridisegna(); inquadra(); avviso(`Solo i pezzi di ${c}. Per rivederli tutti: Filtri, Azzera.`); }
async function paesi(q) { return trovaLuoghi(await D.luoghi(), q).map(l => ({ ...l, zoom: 15, cosa: 'Paese' })); }
async function cercaFuori() {
  const q = $('q').value.trim(), g = ++giro; if (!q) return;
  proponi([], '<p>Cerco…</p>');
  try {
    const v = await D.cercaLuogo(q, mappa.getCenter().wrap()); if (g !== giro) return;
    if (v.length === 1) vaiA(v[0]); else proponi(v, v.length ? '' : '<p>Nessun luogo con questo nome. Prova ad aggiungere la città.</p>');
  } catch { if (g === giro) proponi([], '<p>La ricerca delle vie ora non risponde. Cerca il paese e poi sposta la mappa.</p>'); }
}
$('q').addEventListener('focus', () => D.luoghi());
$('q').addEventListener('input', () => {
  clearTimeout(tq); const g = ++giro;
  tq = setTimeout(async () => {
    const q = $('q').value.trim();
    if (!posa) { filtro.testo = q; ridisegna(); }
    const firme = posa ? [] : trovaFirme(tutti, q), fuori = q.length > 2 ? `<button type="button" class="fuori">Cerca «${esc(q)}» tra vie e luoghi</button>` : '';
    const v = [...firme, ...await paesi(q)]; if (g !== giro) return;
    proponi(v, fuori);
    if (q.length < 4) return;
    // le vie arrivano da internet: si aggiungono in fondo, così quello che si sta per toccare non si sposta
    const vie = await D.suggerisci(q, mappa.getCenter().wrap()); if (g !== giro) return;
    const nuove = vie.filter(l => !v.some(x => x.zoom && distanza(x, l) < 3000 && l.nome.startsWith(x.nome))).map(l => ({ ...l, cosa: 'Via o luogo' })).slice(0, 5);
    if (nuove.length) proponi([...v, ...nuove], fuori);
  }, 250);
});
$('cerca').addEventListener('submit', async e => {
  e.preventDefault(); clearTimeout(tq); $('q').blur();
  const q = $('q').value.trim(), g = ++giro; if (!q) return nienteProposte();
  if (!posa) { filtro.testo = q; ridisegna(); if (visti.length) { nienteProposte(); return inquadra(); } }
  const v = await paesi(q); if (g !== giro) return;
  if (v[0]?.esatto || (v.length === 1 && v[0].err < 1)) vaiA(v[0]); else if (v.length) proponi(v, `<button type="button" class="fuori">Cerca «${esc(q)}» tra vie e luoghi</button>`); else cercaFuori();
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#testa')) nienteProposte(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Escape') nienteProposte(); });
const opzioni = (v, primo) => (primo ? `<option value="">${primo}</option>` : '') + v.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('');
$('modulo').tipo.innerHTML = opzioni(Object.entries(TIPI)); $('filtri').tipo.innerHTML = opzioni(Object.entries(TIPI), 'Tutti');
$('bFiltri').onclick = () => {
  const f = $('filtri'), anni = [...new Set(Object.values(pezzi).map(annoDi))].sort((a, b) => b - a);
  f.anno.innerHTML = opzioni(anni.map(a => [a, a]), 'Tutti');
  f.crew.innerHTML = opzioni(tutteLeCrew(tutti).map(c => [esc(c), c]), 'Tutte'); f.crew.value = filtro.crew;
  f.stato.value = filtro.stato; f.tipo.value = filtro.tipo; f.anno.value = filtro.anno; f.miei.checked = !!filtro.miei; $('lMiei').hidden = !io;
  $('dFiltri').showModal();
};
$('filtri').onsubmit = () => { const f = $('filtri'); Object.assign(filtro, { stato: f.stato.value, tipo: f.tipo.value, anno: f.anno.value, crew: f.crew.value, miei: f.miei.checked && io ? io.uid : '' }); ridisegna(); };
$('bAzzera').onclick = () => { Object.assign(filtro, { testo: '', stato: '', tipo: '', anno: '', crew: '', miei: '' }); $('q').value = ''; $('dFiltri').close(); ridisegna(); };

/* ---------- finestre ---------- */
document.addEventListener('click', e => { const c = e.target.closest('[data-chiudi]'); if (c) c.closest('dialog').close(); });
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d && !['dModulo', 'dMurata', 'dRitaglio', 'dGiunta'].includes(d.id)) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
/** Domanda con pulsanti: restituisce la chiave scelta o null. */
function chiedi(html, pulsanti) {
  const d = $('dPiccolo');
  d.innerHTML = `<div>${html}<p class="errore" role="alert" hidden></p><div class="azioni">${pulsanti.map(([k, t, c]) => `<button type="button" data-k="${k}" class="${c || ''}">${esc(t)}</button>`).join('')}</div></div>`;
  d.showModal();
  return new Promise(ok => {
    d.onclose = () => { if (!d.open) ok(null); }; // la chiusura della finestrella di prima arriva in ritardo
    d.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { const v = b.dataset.k; d.onclose = null; const t = d.querySelector('textarea')?.value; d.close(); ok(v ? (t === undefined ? v : { k: v, t }) : null); }; });
  });
}

/* ---------- i miei pezzi: l'account è facoltativo ---------- */
const ERRORI = { 'email-already-in-use': 'Esiste già un account con questa email: premi «Entra».', 'weak-password': 'La password deve avere almeno 6 caratteri.', 'invalid-email': 'L’indirizzo email non è scritto bene.', 'missing-email': 'Scrivi la tua email.', 'missing-password': 'Scrivi la password.',
  'popup-blocked': 'Il browser ha bloccato la finestra di Google. Consentila e riprova.', 'too-many-requests': 'Troppi tentativi. Riprova tra qualche minuto.', 'network-request-failed': 'Non c’è connessione. Riprova quando torna la rete.' };
const errAccesso = e => ERRORI[String(e.code).slice(5)] || (/invalid-credential|wrong-password|user-not-found/.test(e.code) ? 'Email o password sbagliate.' : e.code ? 'Accesso non riuscito. Riprova.' : e.message);
/** Per l'amministratore: quante segnalazioni aspettano, sul pulsante «I miei». */
let segn = {};
const sparito = v => Object.values(v).map(x => x.testo.match(/^Non c’è più: (coperto|buffato)/)?.[1]).find(Boolean);
async function contaSegn() { segn = io?.admin ? await D.segnalazioni().catch(() => null) || {} : {}; const k = Object.keys(segn).length; $('bIo').innerHTML = `I miei${k ? ` <span class="conto" aria-label="${k === 1 ? '1 pezzo segnalato' : `${k} pezzi segnalati`}">${k}</span>` : ''}`; }
const accendi = () => D.avviaAccesso(u => { io = u; contaSegn(); if (!u && filtro.miei) { filtro.miei = ''; ridisegna(); } if (muro && $('dMuro').open) disegnaInfo(); }).catch(() => null);
const mieiPezzi = () => io ? Object.values(pezzi).filter(p => p.uid === io.uid).length : 0;
/** I miei pezzi ancora senza tag, tranne quelli segnati come illeggibili su questo dispositivo. */
const daCompletare = () => { const no = mem.leggi('illeggibili') || []; return io ? Object.entries(pezzi).filter(([id, p]) => p.uid === io.uid && !p.tag && !no.includes(id)).sort((a, b) => a[1].scattata - b[1].scattata).map(x => x[0]) : []; };
const testoCompleta = k => k === 1 ? 'Completa 1 pezzo senza tag' : `Completa ${k} pezzi senza tag`;
const mostraMiei = () => { Object.assign(filtro, { testo: '', stato: '', tipo: '', anno: '', crew: '', miei: io.uid }); $('q').value = ''; ridisegna(); inquadra(); mostraVista('galleria'); };
$('bIo').onclick = async () => {
  const n = mieiPezzi(), quanti = n === 1 ? '1 pezzo' : `${n} pezzi`, manca = daCompletare(), vedi = n ? [...(manca.length ? [['completa', testoCompleta(manca.length)]] : []), ['miei', 'Mostra i miei pezzi', 'forte']] : [];
  if (!io || io.anonimo) return apriAccesso(n, quanti);
  let rev = '';
  if (io.admin) {
    const [, sp] = await Promise.all([contaSegn(), D.spazio().catch(() => null)]), gb = x => (x / 1e9).toLocaleString('it-IT', { maximumFractionDigits: 2 });
    const ultimi = Object.entries(pezzi).sort((a, b) => b[1].creato - a[1].creato).slice(0, 12);
    rev = `${sp ? `<p>Spazio per le foto: ${gb(sp.byte)} GB usati su ${gb(sp.limite)}.</p>` : ''}<h3>Pezzi segnalati</h3>` + (Object.entries(segn).map(([id, v]) => { const p = pezzi[id] && { ...pezzi[id], id }; return `<div class="segn">${p ? `<div class="chi">${mini(p)}<b>${esc(nome(p))}</b></div>` : '<p><b>Il pezzo è già stato eliminato.</b></p>'}${Object.values(v).map(x => `<p>${esc(x.testo)} <small>${giorno(x.il)}</small></p>`).join('')}<div class="azioni">${p ? `<button type="button" data-vedi="${esc(id)}">Apri</button>${sparito(v) ? `<button type="button" data-sparito="${esc(id)}">Segna che non c’è più</button>` : ''}<button type="button" data-canc="${esc(id)}">Elimina</button>` : ''}<button type="button" data-fatto="${esc(id)}">Va bene così</button></div></div>`; }).join('') || '<p>Nessuno.</p>')
      + `<h3>Ultimi aggiunti</h3><div class="ultimi">${ultimi.map(([id, p]) => `<button type="button" data-vedi="${esc(id)}" aria-label="Apri ${esc(nome(p))}">${mini({ ...p, id })}</button>`).join('')}</div>`;
  }
  const d = $('dPiccolo');
  const r = chiedi(`<h2>I tuoi pezzi</h2><p>${n ? `Hai aggiunto ${quanti}.` : 'Non hai ancora aggiunto pezzi.'}</p><p>${esc(io.email)}<br><small>La vedi solo tu.</small></p>${rev || `<p><small>Codice account: <code>${esc(io.uid)}</code></small></p>`}`, [['esci', 'Esci'], ['', 'Chiudi'], ...vedi]);
  d.querySelectorAll('[data-vedi]').forEach(b => { b.onclick = () => { d.close(); apri(pezzi[b.dataset.vedi].muro, b.dataset.vedi); }; });
  d.querySelectorAll('[data-fatto]').forEach(b => { b.onclick = () => D.chiudiSegnalazione(b.dataset.fatto).then(() => { b.closest('.segn').remove(); contaSegn(); }, e => avviso(e.message)); });
  d.querySelectorAll('[data-sparito]').forEach(b => { b.onclick = async () => { const id = b.dataset.sparito; b.disabled = true; try { await D.segnaBuff(id, sparito(segn[id])); await D.chiudiSegnalazione(id); b.closest('.segn').remove(); await contaSegn(); ricarica(); } catch (e) { b.disabled = false; avviso(e.message); } }; });
  d.querySelectorAll('[data-canc]').forEach(b => { b.onclick = () => { const id = b.dataset.canc, w = tutti.find(x => x.id === pezzi[id].muro); d.close(); apri(w.id, id); AZIONI.elimina({ ...pezzi[id], id }, w).catch(e => avviso2(e.message)); }; });
  const k = await r; if (k === 'esci') D.esci(); if (k === 'miei') mostraMiei(); if (k === 'completa') completa(manca);
};
function apriAccesso(n, quanti) {
  const f = $('accesso'), err = $('errAccesso');
  $('accTesto').textContent = n ? `Da questo dispositivo hai aggiunto ${quanti}. Con un account li ritrovi anche altrove e non li perdi se cancelli i dati del browser.` : 'Per aggiungere pezzi non serve un account. Ti serve solo se vuoi ritrovare i tuoi anche su un altro dispositivo.';
  const manca = daCompletare(); $('bCompleta').hidden = !manca.length; $('bCompleta').textContent = testoCompleta(manca.length); $('bCompleta').onclick = () => { $('dAccesso').close(); completa(manca); };
  $('bMiei').hidden = !n; err.hidden = true; f.password.value = ''; $('dAccesso').showModal();
  const prova = async fa => {
    err.hidden = true; f.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      const r = await fa(); if (!r) return;
      $('dAccesso').close(); avviso(r === 'altro' && n ? `Sei nel tuo account. I pezzi aggiunti prima senza account (${n}) restano sulla mappa, ma non tra i tuoi.` : 'Account collegato.', 8000);
    } catch (e) { err.textContent = errAccesso(e); err.hidden = false; } finally { f.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  };
  $('bGoogle').onclick = () => prova(D.entraGoogle);
  f.onsubmit = e => { e.preventDefault(); prova(() => D.entraMail(f.email.value.trim(), f.password.value, false)); };
  $('bCrea').onclick = () => prova(() => D.entraMail(f.email.value.trim(), f.password.value, true));
  $('bScorda').onclick = () => prova(async () => { await D.nuovaPassword(f.email.value.trim()); throw new Error('Se l’account esiste, ti arriva un’email per scegliere una nuova password.'); });
  $('bMiei').onclick = () => { $('dAccesso').close(); mostraMiei(); };
}

/* ---------- posizione ---------- */
let gps = null, segnoGps = null, guardia = null;
function trovami() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('Questo browser non dà la posizione.'));
    navigator.geolocation.getCurrentPosition(p => ok(ricevi(p)), e => no(new Error(e.code === 1 ? 'La posizione è bloccata: consentila nelle impostazioni del browser.' : 'Non riesco a trovare la posizione.')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
  });
}
function ricevi({ coords: c }) {
  gps = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: Date.now() };
  segnoGps ||= L.marker([0, 0], { interactive: false, keyboard: false, zIndexOffset: -500, icon: L.divIcon({ className: 'iosono', iconSize: [18, 18] }) }).addTo(mappa);
  segnoGps.setLatLng(gps);
  return gps;
}
async function tornaQui(b) {
  const vai = g => { if (posa) { posa.mossa = false; $('q').value = ''; } nienteProposte(); mappa.setView(g, posa ? 19 : Math.max(mappa.getZoom(), 17)); if (posa) aggiornaPosa(); };
  // subito l'ultima posizione nota, se è di poco fa; mentre si sceglie il punto ci pensa già il GPS acceso ad affinarla
  if (gps && Date.now() - gps.t < 6e4) { vai(gps); if (guardia != null) return; }
  b.disabled = true; if (b.id === 'posaQui') b.textContent = 'Cerco dove sei…';
  try { vai(await trovami()); }
  catch (e) { avviso(e.message); }
  finally { b.disabled = false; $('posaQui').textContent = 'Torna dove sono'; }
}
$('bQui').onclick = e => tornaQui(e.currentTarget); $('posaQui').onclick = e => tornaQui(e.currentTarget);

/** Scelta del punto: il segno resta al centro e si muove la mappa. fine({punto, muro}) */
let posa = null;
function scegliPunto({ titolo, partenza, vicino, fine, annulla }) {
  arrivo?.remove(); arrivo = null;
  posa = { fine, annulla, vicino, muro: null, mossa: !!partenza };
  document.body.classList.add('inposa'); mappa.getContainer().classList.add('posa');
  mostraVista('mappa'); $('posaTitolo').textContent = titolo; $('posa').hidden = false; $('mirino').hidden = false;
  $('q').value = ''; $('q').placeholder = 'Cerca una via o una città';
  aggiornaPosa(); misura();
  if (partenza) mappa.setView(partenza, Math.max(mappa.getZoom(), 19), { animate: false });
  else {
    if (gps) mappa.setView(gps, 19, { animate: false });
    // il GPS si affina nei primi secondi: il punto lo segue finché la mappa non viene spostata a mano
    guardia = navigator.geolocation?.watchPosition(p => { const g = ricevi(p); if (posa && !posa.mossa) mappa.setView(g, 19, { animate: false }); if (posa) aggiornaPosa(); },
      () => { if (posa && !gps) avviso('Posizione non disponibile: sposta la mappa o cerca la via.'); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
  }
}
const misura = () => { document.body.style.setProperty('--hp', $('posa').offsetHeight + 'px'); const c = mappa.getCenter(); mappa.invalidateSize({ animate: false, pan: false }); mappa.setView(c, mappa.getZoom(), { animate: false }); };
mappa.on('dragstart', () => { if (posa) posa.mossa = true; });
function aggiornaPosa() {
  const c = mappa.getCenter(), lontano = mappa.getZoom() < 16;
  $('posaTesto').textContent = lontano ? 'Avvicinati con lo zoom per mettere il punto sul muro.'
    : !posa.mossa && gps ? `Sei qui, con precisione di circa ${metri(gps.acc)}. Sposta la mappa per correggere il punto.` : 'Sposta la mappa finché il segno è sul muro.';
  $('posaOk').disabled = lontano;
  const v = posa.vicino && !lontano ? vicini(tutti, c).slice(0, 2) : [];
  if (posa.muro && !v.some(w => w.id === posa.muro)) posa.muro = null;
  const k = v.map(w => w.id).join();
  if (k !== posa.k) {
    posa.k = k;
    $('posaVicini').innerHTML = v.map(w => `<button type="button" class="vic" data-m="${esc(w.id)}" aria-pressed="false">${mini(w.pezzi[0])}<span>È sullo stesso muro di ${esc(nome(w.pezzi[0]))}, a ${metri(w.dist)}</span></button>`).join('');
    requestAnimationFrame(() => posa && misura());
  }
  $('posaVicini').querySelectorAll('.vic').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === posa.muro));
}
$('posaVicini').onclick = e => { const b = e.target.closest('.vic'); if (b) { posa.muro = posa.muro === b.dataset.m ? null : b.dataset.m; aggiornaPosa(); } };
function chiudiPosa() {
  nienteProposte();
  if (guardia != null) navigator.geolocation.clearWatch(guardia); guardia = null; posa = null;
  document.body.classList.remove('inposa'); mappa.getContainer().classList.remove('posa');
  $('posa').hidden = $('mirino').hidden = true; $('q').placeholder = 'Tag, crew, via o città'; $('q').value = filtro.testo;
  mappa.invalidateSize({ pan: false }); disegnaGalleria();
}
$('posaNo').onclick = () => { const p = posa; chiudiPosa(); p.annulla?.(); };
$('posaOk').onclick = () => { const p = posa, c = mappa.getCenter().wrap(); chiudiPosa(); p.fine({ punto: { lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }, muro: p.muro }); };

/* ---------- nuovo pezzo e modifica ---------- */
let bozza = null; // { id?, punto, muro, foto }
const perCampo = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
$('bNuovo').onclick = async () => {
  if (!attivo) return avviso('La mappa non è ancora attiva.');
  scegliPunto({ titolo: 'Dov’è il muro?', vicino: true, fine: r => apriModulo(r) });
};
/** Crew già sulla mappa da toccare: si aggiungono a quelle scritte, senza cancellarle. */
function suggerisciCrew() {
  const i = $('modulo').crew, t = i.value, u = $('crewPronte'), sep = t.includes(',') ? ',' : ' ', k = t.lastIndexOf(sep) + 1;
  const ultima = t.slice(k).trim().toLowerCase(), prese = crewDi(t.slice(0, k)).map(x => x.toLowerCase());
  const v = tutteLeCrew(tutti).filter(c => !prese.includes(c.toLowerCase()) && c.toLowerCase() !== ultima && c.toLowerCase().startsWith(ultima)).slice(0, 6);
  u.innerHTML = v.map(c => `<button type="button">${esc(c)}</button>`).join(''); u.hidden = !v.length;
  u.querySelectorAll('button').forEach((b, n) => { b.onclick = () => { const x = crewCampo([...crewDi(t.slice(0, k)), v[n]].join(',') + ','); i.value = x.includes(',') && !x.endsWith(',') ? `${x}, ` : `${x} `; i.focus(); suggerisciCrew(); }; });
}
$('modulo').crew.addEventListener('input', suggerisciCrew);
function apriModulo({ punto, muro: m, pezzo, coda }) {
  const f = $('modulo'), w = m && tutti.find(x => x.id === m);
  f.reset(); bozza = { id: pezzo?.id, punto: w && !pezzo ? { lat: w.lat, lng: w.lng } : punto, muro: m, foto: null, coda };
  $('modTitolo').textContent = coda ? `Pezzo ${coda.k + 1} di ${coda.ids.length}` : pezzo ? 'Modifica il pezzo' : w ? 'Altro pezzo sullo stesso muro' : 'Nuovo pezzo';
  $('lFoto').hidden = !!pezzo; $('soloNuovo').hidden = !!pezzo; $('antep').hidden = true; $('tFoto').textContent = 'Scatta una foto o scegline una o più'; $('altrove').hidden = $('errModulo').hidden = true;
  f.tipo.value = pezzo?.tipo || 'pezzo'; f.scattata.value = perCampo(pezzo?.scattata || Date.now()); f.scattata.max = perCampo(Date.now());
  if (pezzo) for (const k of ['tag', 'crew', 'anno', 'note']) f[k].value = pezzo[k] ?? '';
  else f.firma.value = mem.leggi('firma') || '';
  f.crew.value = crewCampo(pezzo?.crew); suggerisciCrew();
  const sotto = !pezzo && w?.pezzi.find(p => !p.buff);
  $('lCopre').hidden = !sotto; if (sotto) { bozza.sotto = sotto.id; $('tCopre').textContent = `Ha coperto ${nome(sotto)}, che non si vede più${mioPezzo(sotto) ? '' : ' (avvisa l’amministratore)'}`; }
  // accanto a un pezzo che c'è già: dopo il salvataggio si mettono in ordine
  const qui = bozza.punto, acc = !pezzo && conMurate && tutti.flatMap(x => x.pezzi.filter(p => !p.buff)).map(p => ({ p, m: distanza(p, qui) }))
    .filter(x => x.m <= 60 && mioPezzo(x.p) && (!murataDi(x.p.id) || puoMurata(murataDi(x.p.id)))).sort((a, b) => a.m - b.m)[0];
  $('lAccanto').hidden = !acc; if (acc) { bozza.accanto = acc.p.id; $('tAccanto').textContent = `È accanto a ${nome(acc.p)}, sulla stessa murata`; }
  $('lotto').hidden = $('lInsieme').hidden = true; $('lTag').hidden = $('lData').hidden = false; $('passi').hidden = !coda;
  $('modFoto').hidden = !pezzo; if (pezzo) { $('modFoto').src = D.immagine('foto', pezzo.id); $('modFoto').alt = `Foto di ${nome(pezzo)}`; } else $('modFoto').removeAttribute('src');
  $('bSalva').textContent = testoSalva();
  if (!$('dModulo').open) $('dModulo').showModal();
  $('dModulo').scrollTop = 0;
}
const testoSalva = () => bozza?.lotto ? `Carica ${bozza.lotto.length} foto` : bozza?.coda && bozza.coda.k < bozza.coda.ids.length - 1 ? 'Salva e vai al prossimo' : 'Salva';
/** Un pezzo dopo l'altro, per scrivere le tag con calma. */
function completa(ids, k = 0) {
  while (k < ids.length && !pezzi[ids[k]]) k++;
  if (k >= ids.length) { bozza = null; $('dModulo').close(); ricarica(); return avviso('Finito. Per ritagliare le foto apri la murata e premi «Modifica la murata».', 8000); }
  const p = { ...pezzi[ids[k]], id: ids[k] }; apriModulo({ pezzo: p, muro: p.muro, coda: { ids, k } });
}
$('bSalta').onclick = () => completa(bozza.coda.ids, bozza.coda.k + 1);
$('bIllegg').onclick = () => { mem.scrivi('illeggibili', [...new Set([...(mem.leggi('illeggibili') || []), bozza.id])]); completa(bozza.coda.ids, bozza.coda.k + 1); };

/* ---------- più foto insieme ---------- */
const MAX_LOTTO = 60; // per volta: l'archivio ne accetta 100 al giorno a persona
async function aggiungiAlLotto(file) {
  const b = bozza, v = b.lotto ||= [], troppe = v.length + file.length - MAX_LOTTO, rotte = [];
  b.foto = null; $('antep').hidden = $('altrove').hidden = $('lTag').hidden = $('lData').hidden = $('lCopre').hidden = true; $('modulo').copre.checked = false;
  if (!b.scelto) { b.scelto = true; $('lInsieme').hidden = !conMurate; $('modulo').insieme.checked = conMurate; }
  $('modTitolo').textContent = 'Più foto insieme'; $('bSalva').disabled = true;
  for (const [i, f] of file.slice(0, MAX_LOTTO - v.length).entries()) {
    $('tFoto').textContent = `Leggo la foto ${i + 1} di ${Math.min(file.length, file.length - Math.max(0, troppe))}…`;
    try { const a = await anteprima(f); if (b !== bozza) return; v.push({ file: f, id: nuovoId(), tag: '', ...a }); } catch { rotte.push(f.name); }
    if (b !== bozza) return;
  }
  v.sort((x, y) => (x.data || Infinity) - (y.data || Infinity) || 0); // nell'ordine in cui sono state scattate
  disegnaLotto();
  if (rotte.length || troppe > 0) errore([troppe > 0 && `Al massimo ${MAX_LOTTO} foto alla volta: le altre ${troppe} vanno caricate dopo.`, rotte.length && `Non si aprono: ${rotte.join(', ')}.`].filter(Boolean).join(' '));
}
function disegnaLotto() {
  const v = bozza.lotto, d = $('lotto'); d.hidden = false;
  d.innerHTML = `<p>Scrivi le tag che sai: le altre le aggiungi dopo, da «I miei». Crew, tipo, anno e note qui sotto valgono per tutte.</p><ul>${v.map((x, i) => `<li><span></span><label><small>Tag della foto ${i + 1}</small><input data-i="${i}" maxlength="60" list="elTag" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(x.tag)}"></label><button type="button" data-no="${i}" aria-label="Togli la foto ${i + 1}">✕</button></li>`).join('')}</ul>`;
  d.querySelectorAll('li>span').forEach((e, i) => e.append(v[i].tela));
  $('tFoto').textContent = v.length ? 'Aggiungi altre foto' : 'Scatta una foto o scegline una o più'; $('bSalva').disabled = !v.length; $('bSalva').textContent = testoSalva();
}
$('lotto').oninput = e => { bozza.lotto[e.target.dataset.i].tag = e.target.value; };
$('lotto').onclick = e => { const b = e.target.closest('[data-no]'); if (!b) return; const [x] = bozza.lotto.splice(+b.dataset.no, 1); if (x.fatto) D.buttaFoto(x.id); disegnaLotto(); };
/** Carica le foto una alla volta, poi salva tutte le schede insieme. Dopo un errore si riprende da dove era rimasto. */
async function salvaLotto(b, comuni, f) {
  const v = b.lotto, insieme = f.insieme.checked, w = b.muro && tutti.find(x => x.id === b.muro), rotte = [];
  const sveglio = await navigator.wakeLock?.request('screen').catch(() => null); // lo schermo spento fermerebbe il caricamento
  try {
    for (const [i, x] of v.entries()) {
      if (x.fatto) continue;
      $('bSalva').textContent = `Carico ${i + 1} di ${v.length}…`;
      let r; try { r = await prepara(x.file); } catch { rotte.push(x); continue; }
      if (b !== bozza) return null;
      await D.caricaFoto(x.id, r); x.fatto = true;
      if (b !== bozza) { D.buttaFoto(x.id); return null; }
    }
  } catch (e) { throw new Error(`${e.message} Premi «Carica» per riprendere da dove era rimasto.`); }
  finally { sveglio?.release().catch(() => null); }
  const buone = v.filter(x => x.fatto); if (!buone.length) throw new Error('Nessuna di queste foto si può caricare.');
  $('bSalva').textContent = 'Salvo…';
  const qui = w ? { via: w.via, citta: w.citta } : b.qui ||= await D.indirizzo(b.punto), m0 = b.muro || (b.m0 ||= nuovoId()), schede = {};
  for (const x of buone) {
    // il punto scritto nella foto è più preciso; nella stessa murata però deve essere lì vicino, se no è sbagliato
    const suo = !b.muro && x.punto && (!insieme || distanza(x.punto, b.punto) <= 150) ? { lat: +x.punto.lat.toFixed(6), lng: +x.punto.lng.toFixed(6) } : null;
    const dove = suo && distanza(suo, b.punto) > 60 ? x.dove ||= await D.indirizzo(suo) : qui;
    schede[x.id] = { ...comuni, tag: x.tag.trim() || null, scattata: x.data || Date.now(), ...(suo || b.punto), muro: b.muro || (insieme && !suo ? m0 : x.muro ||= nuovoId()), via: dove.via || null, citta: dove.citta || null, firma: f.firma.value.trim() || null };
  }
  if (b !== bozza) return null;
  await D.aggiungiSchede(schede); b.salvato = true;
  const ids = buone.map(x => x.id), acc = f.accanto.checked && pezzi[b.accanto] && b.accanto, mia = acc && murataDi(acc);
  let nota = rotte.length ? `${rotte.length === 1 ? 'Una foto non si è aperta' : `${rotte.length} foto non si sono aperte`}. ` : '';
  if (insieme || acc) {
    const tutte = [...(mia ? mia.pezzi : acc ? [acc] : []), ...(insieme ? ids : ids.slice(0, 1))];
    if (tutte.length > 1) await D.salvaMurata(mia?.id || ids[0], tutte, mia?.uid, inTesti(tutte, mia?.tagli || {}, mia?.giunte || {})).catch(e => { nota += `La murata non si è salvata: uniscile dalla scheda di un pezzo. ${e.message} `; });
  }
  return { ids, nota };
}
$('dModulo').addEventListener('close', () => { const b = bozza; if ($('dModulo').open || !b?.lotto) return; bozza = null; if (!b.salvato) b.lotto.forEach(x => { if (x.fatto) D.buttaFoto(x.id); }); });
// lo stesso pezzo non può essere sia coperto sia di fianco
for (const [a, b] of [['copre', 'accanto'], ['accanto', 'copre']]) $('modulo')[a].addEventListener('change', e => { if (e.target.checked && bozza?.sotto === bozza?.accanto) $('modulo')[b].checked = false; });
$('iFoto').onchange = async () => {
  const scelte = [...$('iFoto').files], file = scelte[0], b = bozza; if (!file) return;
  if (b.lotto || scelte.length > 1) { $('errModulo').hidden = true; await aggiungiAlLotto(scelte); $('iFoto').value = ''; return; }
  $('tFoto').textContent = 'Preparo la foto…'; $('bSalva').disabled = true; $('errModulo').hidden = true;
  try {
    const r = await prepara(file); if (b !== bozza) return;
    b.foto = { ...r, id: nuovoId() }; URL.revokeObjectURL($('antep').src); $('antep').src = URL.createObjectURL(r.foto); $('antep').hidden = false; $('antep').alt = 'Anteprima della foto'; $('tFoto').textContent = 'Cambia foto';
    $('modulo').scattata.value = perCampo(r.data || Date.now());
    const d = r.punto && !b.muro ? distanza(r.punto, b.punto) : 0, a = $('altrove'); a.hidden = d < 60;
    if (d >= 60) {
      a.innerHTML = `<p>La foto è stata scattata a ${metri(d)} dal punto che hai scelto.</p><button type="button">Usa il punto della foto</button>`;
      a.querySelector('button').onclick = () => { b.punto = { lat: +r.punto.lat.toFixed(6), lng: +r.punto.lng.toFixed(6) }; a.innerHTML = '<p>Uso il punto in cui è stata scattata la foto.</p>'; };
    }
  } catch (e) { if (b !== bozza) return; b.foto = null; $('antep').hidden = true; $('tFoto').textContent = 'Scegli un’altra foto'; errore(e.message); }
  finally { $('bSalva').disabled = false; $('iFoto').value = ''; }
};
function errore(t) { const e = $('errModulo'); e.textContent = t; e.hidden = false; e.scrollIntoView({ block: 'nearest' }); }
const resta = () => (bozza?.foto || bozza?.lotto?.length) && !confirm(bozza.lotto ? 'Chiudere senza salvare queste foto?' : 'Chiudere senza salvare il pezzo?');
$('dModulo').addEventListener('cancel', e => { if (resta()) e.preventDefault(); });
$('dModulo').addEventListener('click', e => { if (e.target.closest('[data-chiudi]') && resta()) e.stopPropagation(); });
$('modulo').onsubmit = async e => {
  e.preventDefault();
  const f = $('modulo'), b = bozza, anno = f.anno.value.trim(), ora = new Date().getFullYear(), t = k => f[k].value.trim();
  if (!b.id && !b.foto && !b.lotto?.length) return errore('Manca la foto.');
  if (anno && !(/^\d{4}$/.test(anno) && +anno >= 1960 && +anno <= ora)) return errore(`L’anno va scritto con quattro cifre, dal 1960 al ${ora}.`);
  if (crewTesto(t('crew')).length > 60) return errore('Troppe crew: il massimo è 60 caratteri in tutto.');
  const campi = { tag: t('tag') || null, crew: crewTesto(t('crew')) || null, tipo: f.tipo.value, anno: anno ? +anno : null, note: t('note') || null, scattata: Math.min(+new Date(f.scattata.value) || Date.now(), Date.now()) };
  const s = $('bSalva'); s.disabled = true; s.textContent = 'Salvo…'; $('errModulo').hidden = true;
  try {
    if (b.lotto) {
      const bl = $('modulo').querySelectorAll('input,select,textarea,#lotto button'); bl.forEach(x => { x.disabled = true; });
      let r; try { mem.scrivi('firma', t('firma')); const { tag, scattata, ...comuni } = campi; r = await salvaLotto(b, comuni, f); } finally { bl.forEach(x => { x.disabled = false; }); }
      if (!r) return;
      bozza = null; $('dModulo').close(); await ricarica();
      const p = pezzi[r.ids[0]], senza = r.ids.filter(i => pezzi[i] && !pezzi[i].tag); if (!p) return;
      mappa.setView([p.lat, p.lng], Math.max(mappa.getZoom(), 17));
      const k = await chiedi(`<h2>${r.ids.length === 1 ? '1 pezzo aggiunto' : `${r.ids.length} pezzi aggiunti`}</h2><p>${esc(r.nota)}${senza.length ? `${senza.length === 1 ? 'Uno è' : `${senza.length} sono`} senza tag: puoi completarli adesso o più tardi, da «I miei».` : 'Sono già sulla mappa.'}</p>`, senza.length ? [['', 'Più tardi'], ['si', 'Completa adesso', 'forte']] : [['', 'Chiudi', 'forte']]);
      return k ? completa(senza) : apri(p.muro, r.ids[0]);
    }
    let id = b.id, m = b.muro;
    if (id) await D.modifica(id, campi);
    if (b.coda) { for (const [c, x] of Object.entries(campi)) if (x === null) delete pezzi[id][c]; else pezzi[id][c] = x; return completa(b.coda.ids, b.coda.k + 1); }
    if (id) { /* già salvato */ }
    else {
      const w = m && tutti.find(x => x.id === m), dove = w ? { via: w.via, citta: w.citta } : await D.indirizzo(b.punto);
      id = b.foto.id; m = b.muro ||= nuovoId(); mem.scrivi('firma', t('firma'));
      await D.aggiungi(id, { ...campi, ...b.punto, muro: m, via: dove.via || null, citta: dove.citta || null, firma: t('firma') || null }, b.foto, f.copre.checked && b.sotto ? [b.sotto] : [], i => mioPezzo(pezzi[i]));
    }
    bozza = null; $('dModulo').close(); await ricarica(); avviso(b.id ? 'Modifiche salvate.' : 'Pezzo aggiunto alla mappa.');
    if (pezzi[id]) { mappa.setView([pezzi[id].lat, pezzi[id].lng], Math.max(mappa.getZoom(), 17)); apri(pezzi[id].muro, id); if (!b.id && f.accanto.checked && pezzi[b.accanto]) apriMurata(id, b.accanto); }
  } catch (x) { errore(x.negato ? 'Non salvato: il database ha rifiutato il pezzo. Se ne hai appena aggiunto un altro, aspetta dieci secondi e riprova.' : `Non salvato. ${x.message}`); }
  finally { s.disabled = false; s.textContent = testoSalva(); }
};

/* ---------- scheda del muro ---------- */
let muro = null, n = 0;
const collegamento = id => `${location.origin}${location.pathname}#p=${id}`;
function apri(idMuro, idPezzo) {
  muro = tutti.find(w => w.id === idMuro); if (!muro) return;
  n = Math.max(0, muro.pezzi.findIndex(p => p.id === idPezzo));
  const d = $('dMuro'), v = muro.pezzi;
  d.innerHTML = `<div class="testata"><button type="button" data-chiudi aria-label="Chiudi">✕</button></div>
    <div class="nastro">${v.map(p => `<button type="button" aria-label="Ingrandisci la foto di ${esc(nome(p))}"><img src="${esc(D.immagine('foto', p.id))}" loading="lazy" alt="Foto di ${esc(nome(p))}"></button>`).join('')}</div>
    ${v.length > 1 ? `<div class="linea" aria-label="Pezzi su questo muro, dal più recente">${v.map((p, i) => `<button type="button" data-i="${i}">${mini(p)}${annoDi(p)}</button>`).join('')}</div>` : ''}<div class="murata"></div><div class="info"></div>`;
  const nastro = d.querySelector('.nastro');
  if (!d.open) d.showModal();
  d.scrollTop = 0; nastro.scrollLeft = n * nastro.clientWidth; disegnaInfo();
  let t; nastro.onscroll = () => { clearTimeout(t); t = setTimeout(() => { const i = Math.round(nastro.scrollLeft / nastro.clientWidth); if (i !== n && muro?.pezzi[i]) { n = i; disegnaInfo(); } }, 60); };
  nastro.onclick = () => ingrandisci(muro.pezzi[n]);
  const linea = d.querySelector('.linea'); if (linea) linea.onclick = e => { const b = e.target.closest('button'); if (b) { n = +b.dataset.i; nastro.scrollTo({ left: n * nastro.clientWidth, behavior: 'instant' }); disegnaInfo(); } };
}
function disegnaInfo() {
  const p = muro.pezzi[n], d = $('dMuro'), mio = io && (io.uid === p.uid || io.admin), capo = io && (io.uid === muro.capo.uid || io.admin);
  history.replaceState(null, '', `#p=${p.id}`);
  d.querySelectorAll('.linea button').forEach((b, i) => { b.setAttribute('aria-current', i === n); if (i === n) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  const righe = [['Tipo', esc(TIPI[p.tipo] || p.tipo)], ['Crew', crewDi(p.crew).map(c => `<button type="button" class="link" data-crew="${esc(c)}">${esc(c)}</button>`).join(', ')], ['Anno', p.anno], ['Dove', esc(luogo(muro))], ['Foto del', giornoOra(p.scattata)], ['Aggiunto il', giornoOra(p.creato) + (p.firma ? ` da ${esc(p.firma)}` : '')]];
  const mu = murataDi(p.id), bm = d.querySelector('.murata');
  if (bm.dataset.m !== (mu ? JSON.stringify(mu) : '')) {
    bm.dataset.m = mu ? JSON.stringify(mu) : '';
    bm.innerHTML = mu ? `<h3>Murata di ${mu.pezzi.length} pezzi</h3><div class="fila">${mu.pezzi.map(id => `<button type="button" data-vai="${esc(id)}" aria-label="Vai a ${esc(nome(pezzi[id]))}">${tela(id)}</button>`).join('')}</div><div class="azioni"><button type="button" data-a="intera">Guardala intera</button><span></span></div>` : '';
    if (mu) riempi(bm, mu.tagli, mu.giunte);
  }
  if (mu) { bm.querySelector('.azioni span').innerHTML = puoMurata(mu) ? '<button type="button" data-a="murata">Modifica la murata</button>' : ''; bm.querySelectorAll('[data-vai]').forEach(b => { b.setAttribute('aria-current', b.dataset.vai === p.id); }); }
  const accanto = !mu && conMurate && mioPezzo(p) && murataVicina(p);
  const unibile = !mu && conMurate && mioPezzo(p) && affiancabili(p).length > 0;
  const info = d.querySelector('.info');
  info.innerHTML = `<h2>${p.tag ? `<button type="button" class="link" data-cerca="${esc(nome(p))}">${esc(nome(p))}</button>` : esc(nome(p))}</h2>
    ${p.buff ? `<p class="stato no">${COME[p.buff.come] || 'Non c’è più'}, segnato il ${giorno(p.buff.il)}</p>` : ''}
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    <dl>${righe.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <div class="azioni"><button type="button" data-a="altro" class="forte">Altro pezzo su questo muro</button>${mio ? `<button type="button" data-a="buff">${p.buff ? 'C’è ancora' : 'Non c’è più'}</button>` : `<button type="button" data-a="sparito">${p.buff ? 'Segnala che c’è ancora' : 'Segnala che non c’è più'}</button>`}${accanto ? '<button type="button" data-a="entra">Aggiungi alla murata qui vicino</button>' : ''}${unibile ? '<button type="button" data-a="murata">Unisci in una murata</button>' : ''}</div>
    <div class="azioni"><a class="bott" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${muro.lat},${muro.lng}">Portami qui</a><button type="button" data-a="condividi">Condividi</button>${mio ? '<button type="button" data-a="modifica">Modifica</button>' : ''}${capo ? '<button type="button" data-a="sposta">Sposta il punto</button>' : ''}${mio ? '<button type="button" data-a="elimina">Elimina</button>' : '<button type="button" data-a="segnala">Segnala</button>'}</div>`;
}
$('dMuro').addEventListener('close', () => { if (!$('dMuro').open) history.replaceState(null, '', location.pathname); });
/* ---------- murate: più pezzi affiancati ---------- */
/** Riempie le tele `data-tela` con le foto ritagliate. */
/** Ritagli e giunture come si salvano: solo quelli dei pezzi che ci sono, e solo le giunture ancora accanto alla stessa foto. */
const inTesti = (v, tagli, giunte) => ({
  tagli: Object.fromEntries(v.filter(i => tagli[i]).map(i => [i, inTesto(tagli[i])])),
  giunte: Object.fromEntries(v.filter((i, n) => n && aMano(giunte)(i, v[n - 1])).map(i => [i, giuntaInTesto(giunte[i])])),
});
const aMano = giunte => (id, prima) => giunte[id]?.da === prima ? giunte[id] : null; // una correzione vale solo accanto alla stessa foto
const riempi = (dove, tagli, giunte) => riempiTele(dove, id => D.immagine('foto', id), id => tagli[id], aMano(giunte));
const tela = id => `<canvas data-tela="${esc(id)}" width="200" height="150" role="img" aria-label="${esc(nome(pezzi[id]))}"></canvas>`;
const mioPezzo = p => !!io && (io.admin || io.uid === p.uid);
const puoMurata = m => !!io && (io.admin || io.uid === m.uid);
/** Pezzi che si possono affiancare a `p`: entro 150 metri da lui o dalla sua murata, e non già in un'altra. */
const affiancabili = (p, mia, da = [p, ...(mia?.pezzi || []).map(i => pezzi[i])]) => Object.entries(pezzi).filter(([id, x]) => id !== p.id && mioPezzo(x) && (!murataDi(id) || murataDi(id) === mia))
  .map(([id, x]) => ({ p: { ...x, id }, m: Math.min(...da.map(y => distanza(x, y))) })).filter(x => x.m <= 150).sort((a, b) => a.m - b.m);
/** Murata che posso cambiare più vicina a un pezzo sciolto, entro 150 metri: { m, vicino: id }. */
const murataVicina = p => insiemi.filter(puoMurata).map(m => ({ m, ...m.pezzi.map(id => ({ vicino: id, d: distanza(pezzi[id], p) })).sort((a, b) => a.d - b.d)[0] })).filter(x => x.d <= 150).sort((a, b) => a.d - b.d)[0];
/** Scelta e ordine dei pezzi. `conId` = pezzo da mettere subito accanto, con tutta la sua murata. */
function apriMurata(id, conId) {
  const d = $('dMurata'), p = { ...pezzi[id], id }, mia = murataDi(id) || (conId && murataDi(conId)) || null, vic = affiancabili(p, mia);
  const v = mia ? [...mia.pezzi] : [], tagli = { ...mia?.tagli }, giunte = { ...mia?.giunte };
  for (const x of [conId, id]) if (x && !v.includes(x)) v.push(x);
  let sel = id, cambiata = !mia || v.length !== mia.pezzi.length; // sel = pezzo scelto, su cui agiscono i comandi in basso
  const tessera = i => d.querySelector(`.posti [data-id="${i}"]`), sbaglio = t => { const e = d.querySelector('.errore[role]'); e.textContent = t; e.hidden = false; };
  const disegna = () => {
    const y = d.scrollTop, altri = vic.filter(x => !v.includes(x.p.id));
    d.innerHTML = `<div class="capo"><h2 id="muTitolo">Murata</h2><button type="button" data-chiudi aria-label="Chiudi">✕</button></div>
      <div class="fila">${v.map(tela).join('')}</div>
      <p>Trascina i pezzi per metterli nell’ordine in cui si vedono sul muro, da sinistra a destra.</p>
      <div class="posti">${v.map(i => `<button type="button" data-id="${esc(i)}"><canvas data-tela="${esc(i)}" data-max="300" width="100" height="100" aria-hidden="true"></canvas><b></b><span>${esc(nome(pezzi[i]))}</span></button>`).join('')}</div>
      <div class="azioni"><button type="button" data-inverti>Inverti l’ordine</button>${mia ? '<button type="button" data-sciogli>Separa i pezzi</button>' : ''}</div>
      ${altri.length ? `<h3>Pezzi qui vicino</h3><ul class="ordine">${altri.map(x => `<li>${mini(x.p)}<b>${esc(nome(x.p))}</b><small>${metri(x.m)}</small><button type="button" data-piu="${esc(x.p.id)}">Aggiungi</button></li>`).join('')}</ul>` : ''}
      <div class="barra"><p class="errore" role="alert" hidden></p><div class="scelto"><b></b><label><span class="nas">Posto da sinistra</span><select data-posto></select></label></div>
      <div class="azioni"><button type="button" data-su aria-label="Sposta a sinistra">←</button><button type="button" data-giu aria-label="Sposta a destra">→</button><button type="button" data-rit>Ritaglia</button><button type="button" data-giunta>Giuntura</button><button type="button" data-via>Togli</button></div>
      <button type="button" class="forte" data-salva ${v.length < 2 ? 'disabled' : ''}>Salva la murata</button></div>`;
    d.querySelector('[data-posto]').innerHTML = v.map((_, j) => `<option value="${j}">${j + 1}° posto</option>`).join('');
    riempi(d, tagli, giunte); ordina(); d.scrollTop = y;
  };
  /** Rimette tessere e striscia nell'ordine di `v` senza ridisegnare le foto. */
  const ordina = () => {
    if (!v.includes(sel)) sel = v[0];
    const posti = d.querySelector('.posti'), fila = d.querySelector('.fila'), k = v.indexOf(sel);
    v.forEach((i, n) => {
      const t = tessera(i), c = fila.querySelector(`[data-tela="${i}"]`);
      if (posti.children[n] !== t) posti.insertBefore(t, posti.children[n]); if (fila.children[n] !== c) fila.insertBefore(c, fila.children[n]);
      t.querySelector('b').textContent = n + 1; t.setAttribute('aria-pressed', i === sel); t.setAttribute('aria-label', `${nome(pezzi[i])}, posto ${n + 1}`);
    });
    riaccosta(fila, i => D.immagine('foto', i), i => tagli[i], aMano(giunte)); d.querySelector('[data-giunta]').disabled = v.length < 2;
    d.querySelector('.scelto b').textContent = sel ? nome(pezzi[sel]) : ''; d.querySelector('[data-posto]').value = k;
    d.querySelector('[data-su]').disabled = k <= 0; d.querySelector('[data-giu]').disabled = k < 0 || k >= v.length - 1;
  };
  const metti = (i, a) => { const da = v.indexOf(i); if (da === a) return; v.splice(a, 0, ...v.splice(da, 1)); cambiata = true; ordina(); };
  const scrivi = async (fa, detto) => {
    d.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { await fa(); cambiata = false; await ricarica(); d.close(); apri(pezzi[id].muro, id); avviso(detto); }
    catch (x) { disegna(); sbaglio(`Non salvato. ${x.message}`); }
  };
  const resta = () => cambiata && mia && !confirm('Chiudere senza salvare le modifiche alla murata?');
  d.oncancel = e => { if (resta()) e.preventDefault(); };
  d.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const x = b.dataset, k = v.indexOf(sel);
    if ('chiudi' in x) { if (resta()) e.stopPropagation(); return; }
    if (x.id) { sel = x.id; return ordina(); }
    if ('salva' in x) {
      const mio = mia?.id || v.find(i => io?.admin || pezzi[i].uid === io?.uid);
      return scrivi(() => { if (!mio) throw new Error('Nella murata deve esserci almeno un pezzo aggiunto da te.'); return D.salvaMurata(mio, v, mia?.uid, inTesti(v, tagli, giunte)); }, 'Murata salvata.');
    }
    if ('sciogli' in x) return scrivi(() => D.sciogliMurata(mia.id), 'Pezzi separati.');
    if ('inverti' in x) { v.reverse(); cambiata = true; return ordina(); }
    if ('su' in x) { metti(sel, k - 1); if (b.disabled) d.querySelector('[data-giu]').focus(); return; }
    if ('giu' in x) { metti(sel, k + 1); if (b.disabled) d.querySelector('[data-su]').focus(); return; }
    if ('rit' in x) {
      const q = sel;
      return foto(D.immagine('foto', q)).then(i => ritocca($('dRitaglio'), i, tagli[q], `Ritaglia ${nome(pezzi[q])}`)).then(t => { if (t) { tagli[q] = t; delete giunte[q]; delete giunte[v[v.indexOf(q) + 1]]; cambiata = true; riempi(d, tagli, giunte); } b.focus({ preventScroll: true }); }, () => sbaglio('La foto non si carica. Riprova tra poco.'));
    }
    if ('giunta' in x) {
      const voci = v.map(i => ({ url: D.immagine('foto', i), taglio: tagli[i], nome: nome(pezzi[i]) }));
      return aggiusta($('dGiunta'), voci, Math.max(1, k), n => aMano(giunte)(v[n], v[n - 1]), (n, g) => { cambiata = true; if (g) giunte[v[n]] = { da: v[n - 1], ...g }; else delete giunte[v[n]]; }).then(() => { ordina(); b.focus({ preventScroll: true }); });
    }
    if ('via' in x) { if (!v.length) return; v.splice(k, 1); sel = v[Math.min(k, v.length - 1)]; } else if (x.piu) { v.push(x.piu); sel = x.piu; } else return;
    cambiata = true; disegna();
  };
  d.onchange = e => { if ('posto' in e.target.dataset && sel) metti(sel, +e.target.value); };
  // trascinare: la tessera segue il dito e le altre si spostano; vicino ai bordi la pagina scorre
  d.onpointerdown = e => {
    const t = e.target.closest('.posti [data-id]'); if (!t || e.button || !e.isPrimary) return;
    const posti = t.parentElement, i = t.dataset.id, x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0, copia = null, giro = 0;
    const sopra = () => {
      const u = document.elementsFromPoint(x, y).map(n => n.closest?.('.posti [data-id]')).find(n => n && n !== copia);
      if (u && u !== t) metti(i, v.indexOf(u.dataset.id));
    };
    const scorri = () => {
      const r = d.getBoundingClientRect(), fondo = d.querySelector('.barra').getBoundingClientRect().top, s = y < r.top + 50 ? -9 : y > fondo - 30 ? 9 : 0;
      if (s) { d.scrollTop += s; sopra(); } giro = requestAnimationFrame(scorri);
    };
    const muovi = m => {
      if (m.pointerId !== e.pointerId) return; x = m.clientX; y = m.clientY;
      if (!copia) {
        if (Math.hypot(x - x0, y - y0) < 7) return;
        sel = i; ordina();
        const r = t.getBoundingClientRect(); copia = t.cloneNode(true); copia.className = 'copia'; copia.removeAttribute('data-id'); copia.setAttribute('aria-hidden', 'true'); copia.tabIndex = -1;
        Object.assign(copia.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
        copia.querySelector('canvas').getContext('2d').drawImage(t.querySelector('canvas'), 0, 0); // la copia di una tela nasce vuota
        d.append(copia); t.classList.add('presa'); posti.setPointerCapture(e.pointerId); scorri();
      }
      copia.style.transform = `translate(${x - x0}px,${y - y0}px) scale(1.06)`; sopra();
    };
    const fine = m => {
      if (m.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', muovi); removeEventListener('pointerup', fine); removeEventListener('pointercancel', fine);
      cancelAnimationFrame(giro); copia?.remove(); t.classList.remove('presa');
    };
    addEventListener('pointermove', muovi); addEventListener('pointerup', fine); addEventListener('pointercancel', fine);
  };
  disegna(); d.showModal(); if (v.length > 4) tessera(sel).scrollIntoView({ block: 'center' });
}
const AZIONI = {
  murata(p) { apriMurata(p.id); },
  entra(p) { apriMurata(p.id, murataVicina(p).vicino); },
  intera(p) { return vediMurata(murataDi(p.id)); },
  async altro(p, w) { $('dMuro').close(); apriModulo({ muro: w.id }); },
  async buff(p, w) {
    const k = p.buff ? await chiedi('<h2>Il pezzo si vede ancora?</h2><p>Torna tra quelli che si possono andare a vedere.</p>', [['', 'Annulla'], ['si', 'Sì, c’è ancora', 'forte']])
      : await chiedi('<h2>Che fine ha fatto?</h2><p>Il pezzo resta sulla mappa, segnato come non più visibile.</p>', [['', 'Annulla'], ['coperto', 'Coperto da un altro'], ['buffato', 'Buffato', 'forte']]);
    if (!k) return;
    await D.segnaBuff(p.id, p.buff ? null : k); await ricarica(); apri(w.id, p.id);
  },
  // chi non ha pubblicato il pezzo non lo cambia: avvisa l'amministratore
  async sparito(p) {
    const k = p.buff ? await chiedi('<h2>Il pezzo si vede ancora?</h2><p>Lo controlla l’amministratore.</p>', [['', 'Annulla'], ['ancora', 'Sì, segnala', 'forte']])
      : await chiedi('<h2>Che fine ha fatto?</h2><p>Lo controlla l’amministratore, poi la scheda viene aggiornata.</p>', [['', 'Annulla'], ['coperto', 'Coperto da un altro'], ['buffato', 'Buffato', 'forte']]);
    if (!k) return;
    await D.segnala(p.id, k === 'ancora' ? 'C’è ancora' : `Non c’è più: ${k}`); avviso2('Segnalazione inviata. Grazie!');
  },
  async condividi(p) {
    const url = collegamento(p.id);
    if (navigator.share) return navigator.share({ title: nome(p), url }).catch(() => { /* annullato */ });
    try { await navigator.clipboard.writeText(url); avviso2('Collegamento copiato.'); } catch { avviso2(url); }
  },
  modifica(p) { $('dMuro').close(); apriModulo({ pezzo: p, muro: p.muro }); },
  sposta(p, w) {
    $('dMuro').close();
    scegliPunto({ titolo: 'Sposta il punto', partenza: { lat: w.lat, lng: w.lng }, annulla: () => apri(w.id, p.id), fine: async ({ punto }) => {
      try { await D.sposta(w.pezzi.filter(x => io?.admin || x.uid === io?.uid).map(x => x.id), { ...punto, ...Object.fromEntries(Object.entries(await D.indirizzo(punto)).filter(x => x[1])) }); await ricarica(); avviso('Punto spostato.'); } catch (e) { avviso(`Non spostato. ${e.message}`); }
      apri(w.id, p.id);
    } });
  },
  async elimina(p, w) {
    if (!await chiedi(`<h2>Eliminare ${esc(nome(p))}?</h2><p>Foto e scheda vengono cancellate per sempre. Se il pezzo è stato buffato, usa «Non c’è più».</p>`, [['', 'Annulla'], ['si', 'Elimina per sempre', 'forte']])) return;
    await D.elimina(p.id); if (io?.admin) await D.chiudiSegnalazione(p.id).then(contaSegn, () => null);
    await ricarica();
    if (tutti.some(x => x.id === w.id)) apri(w.id); else $('dMuro').close();
    avviso('Pezzo eliminato.');
  },
  async segnala(p) {
    const r = await chiedi('<h2>Segnala un problema</h2><label>Cosa non va?<textarea rows="3" maxlength="500" placeholder="Per esempio: si vede un volto o una targa, la tag è sbagliata"></textarea></label>', [['', 'Annulla'], ['si', 'Invia', 'forte']]);
    if (r?.t?.trim()) { await D.segnala(p.id, r.t.trim()); avviso2('Segnalazione inviata.'); }
  },
};
// gli avvisi stanno sotto le finestre modali: da lì si usa una finestrella
const avviso2 = t => $('dMuro').open ? chiedi(`<p>${esc(t)}</p>`, [['', 'Chiudi', 'forte']]) : avviso(t);
$('dMuro').addEventListener('click', async e => {
  const c = e.target.closest('[data-cerca]'), b = e.target.closest('[data-a]');
  const vai = e.target.closest('[data-vai]'); if (vai) return apri(pezzi[vai.dataset.vai].muro, vai.dataset.vai);
  const cr = e.target.closest('[data-crew]'); if (cr) { $('dMuro').close(); soloCrew(cr.dataset.crew); }
  if (c) { $('dMuro').close(); Object.assign(filtro, { testo: c.dataset.cerca, stato: '', tipo: '', anno: '', crew: '', miei: '' }); $('q').value = c.dataset.cerca; ridisegna(); inquadra(); }
  if (b) { b.disabled = true; try { await AZIONI[b.dataset.a](muro.pezzi[n], muro); } catch (x) { avviso2(x.message); } finally { b.disabled = false; } }
});

/* ---------- foto a tutto schermo, con lo zoom della mappa ---------- */
let lente = null;
const apriLente = (lim, daInizio) => {
  lente = L.map('zoom', { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 0, minZoom: -14, maxZoom: 4, maxBounds: L.latLngBounds(lim).pad(.2) });
  const adatta = () => {
    lente.setMinZoom(-14); lente.fitBounds(lim, { animate: false }); lente.setMinZoom(lente.getZoom());
    // una striscia lunghissima sarebbe alta pochi punti: si parte dall'inizio, a un'altezza che si guarda bene
    const { x, y } = lente.getSize(), alta = y * .55, z = Math.log2(alta / 1000);
    if (daInizio && 1000 * 2 ** lente.getZoom() < y * .25) { lente.setView([(lim[0][0] + lim[1][0]) / 2, x / 2 / 2 ** z], z, { animate: false }); return true; }
    return false;
  };
  lente.on('resize', adatta); return adatta(); // girando il telefono si riadatta
};
/** Tutta la murata in una striscia: foto alla stessa altezza, una di fianco all'altra. */
async function vediMurata(m) {
  const d = $('dZoom'), st = $('zStato'), n = m.pezzi.length, tante = n > 12; d.dataset.id = m.id; d.showModal(); st.textContent = 'Carico la murata…';
  const aperta = () => d.open && d.dataset.id === m.id; let fatte = 0;
  const jpeg = async tela => { const f = { l: tela.width, h: tela.height, b: await new Promise(ok => tela.toBlob(ok, 'image/jpeg', .9)) }; tela.width = tela.height = 0; if (!f.b) throw new Error('foto'); return f; };
  const prendi = (id, tipo, max) => inFila(async () => { if (!aperta()) throw new Error('chiusa'); if (tipo === 'grande' && !m.tagli[id]) ritaglia(await foto(D.immagine('foto', id), !tante), null, 50); // la cornice si cerca sulla foto ridotta
    return jpeg(ritaglia(await foto(D.immagine(tipo, id), tipo === 'foto' && !tante), m.tagli[id] || (tipo === 'grande' && cornice(D.immagine('foto', id))) || null, max)); });
  const v = (await Promise.all(m.pezzi.map(async id => { try { const f = await prendi(id, 'foto', tante ? 1000 : 1400); if (aperta() && n > 4) st.textContent = `Carico la murata… ${++fatte} di ${n}`; return { id, f }; } catch { return null; } }))).filter(Boolean);
  if (!aperta()) return;
  if (!v.length) { st.textContent = 'Le foto non si caricano. Riprova tra poco.'; return; }
  if (v.length > 1) st.textContent = 'Unisco le foto…';
  const url = id => D.immagine('foto', id), mano = aMano(m.giunte), giu = await Promise.all(v.map((p, i) => { const prima = m.pezzi[m.pezzi.indexOf(p.id) - 1]; return i && v[i - 1].id === prima ? mano(p.id, prima) || giuntura(url(prima), m.tagli[prima], url(p.id), m.tagli[p.id]) : null; }));
  if (!aperta()) return;
  disponi(v.map(p => p.f.l / p.f.h), giu).forEach((q, i) => { v[i].lim = [[-q.y - 1000, q.x], [-q.y, q.x + q.l]]; v[i].quota = i && giu[i] ? Math.min(.95, giu[i].s / q.l) : 0; v[i].n = i; });
  const ys = v.flatMap(p => [p.lim[0][0], p.lim[1][0]]), fine = Math.max(...v.map(p => p.lim[1][1]));
  const lunga = apriLente([[Math.min(...ys), 0], [Math.max(...ys), fine]], true), io = lente;
  const metti = (p, f) => { const u = URL.createObjectURL(f.b), o = L.imageOverlay(u, p.lim, { zIndex: p.n + 1 }).addTo(io), via = p.o; sfuma(o.getElement(), p.quota); p.o = o; o.on('load', () => via?.remove()); o.on('remove', () => URL.revokeObjectURL(u)); };
  v.forEach(p => metti(p, p.f));
  const manca = n - v.length; st.textContent = manca ? `${manca === 1 ? 'Una foto non si è caricata' : `${manca} foto non si sono caricate`}.` : lunga ? 'Scorri di lato. Allontana per vederla tutta.' : '';
  // foto grandi solo per i pezzi che si stanno guardando da vicino; quando escono dallo schermo torna quella ridotta
  let giro = 0;
  const nitide = async () => {
    const g = ++giro, b = io.getBounds(), k = 2 ** io.getZoom() * devicePixelRatio, serve = p => b.intersects(p.lim) && 1000 * k > p.f.h * 1.15;
    for (const p of v) if (p.grande && !b.pad(.5).intersects(p.lim)) { p.grande = false; metti(p, p.f); }
    for (const p of v.filter(q => !q.grande && serve(q)).slice(0, 6)) {
      try { const f = await prendi(p.id, 'grande', 2600); if (g !== giro || lente !== io) return; p.grande = true; metti(p, f); } catch { /* resta quella ridotta */ }
      if (g !== giro || lente !== io) return;
    }
  };
  let t; io.on('moveend', () => { clearTimeout(t); t = setTimeout(nitide, 250); }); nitide();
}
async function ingrandisci(p) {
  $('dZoom').showModal(); $('zStato').textContent = '';
  const mostra = async (tipo, prima) => {
    const url = D.immagine(tipo, p.id), i = new Image(); i.src = url; await i.decode();
    if (!$('dZoom').open || $('dZoom').dataset.id !== p.id) return;
    const lim = [[0, 0], [1000 * i.naturalHeight / i.naturalWidth, 1000]];
    if (prima) apriLente(lim);
    L.imageOverlay(url, lim).addTo(lente);
  };
  $('dZoom').dataset.id = p.id;
  try { await mostra('foto', true); if (lente) { $('zStato').textContent = 'Carico la foto grande…'; await mostra('grande'); } $('zStato').textContent = ''; }
  catch { $('zStato').textContent = lente ? 'La foto grande non si carica: questa è quella ridotta.' : 'La foto non si carica. Riprova tra poco.'; }
}
$('dZoom').addEventListener('close', () => { lente?.remove(); lente = null; $('dZoom').dataset.id = ''; });

/* ---------- avvio ---------- */
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - caricati > 120000 && !document.querySelector('dialog[open]') && !posa) ricarica(); });
const daLink = () => { const p = pezzi[location.hash.match(/^#p=([A-Za-z0-9]+)$/)?.[1]]; if (!p) return false; mappa.setView([p.lat, p.lng], 18); apri(p.muro, location.hash.slice(3)); return true; };
addEventListener('hashchange', daLink);
const conLink = location.hash.startsWith('#p=');
// il GPS può rispondere dopo diversi secondi: se intanto si è già toccato qualcosa, la mappa non si sposta da sola
let usata = false;
for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, () => { usata = true; }, { capture: true, once: true, passive: true });
if (!conLink) trovami().then(g => { if (!posa && !usata) mappa.setView(g, 16); }, () => { /* si resta sull'ultima zona vista */ });
await ricarica();
if (conLink && attivo && !daLink()) { history.replaceState(null, '', location.pathname); avviso('Questo pezzo non è più sulla mappa.'); }
accendi();

/* ---------- versione nuova: chi tiene la pagina in memoria (app dalla Home, scheda aperta) la riceve da solo ---------- */
const MIA = new URL(import.meta.url).searchParams.get('v');
async function aggiornata() {
  try {
    const v = (await (await fetch('index.html', { cache: 'reload' })).text()).match(/app\.js\?v=(\d+)/)?.[1];
    if (!v || v === MIA || sessionStorage.getItem('graffiti.v') === v || posa || document.querySelector('dialog[open]')) return;
    sessionStorage.setItem('graffiti.v', v); // una volta sola per versione, mai a ripetizione
    location.reload();
  } catch { /* senza rete si resta così */ }
}
aggiornata();
document.addEventListener('visibilitychange', () => { if (!document.hidden) aggiornata(); });
