// Schede dei pezzi: Firebase Realtime Database (progetto solo della mappa), sotto graffiti/pezzi/<id>.
// Foto: Cloudflare R2 attraverso archivio/worker.js, in tre misure (mini, foto, grande), mai modificate dopo il caricamento.
// Si legge e si scrive con richieste semplici (REST), senza connessione fissa: il piano gratuito ne regge solo 100 insieme.
// L'SDK serve solo per l'identità: anonima per tutti, Google o email per chi vuole. Chi può fare cosa lo decidono le regole (regole.json) e il Worker.
import { firebaseConfig, ARCHIVIO } from './config.js?v=4';
const DB = firebaseConfig && `${firebaseConfig.databaseURL.replace(/\/$/, '')}/graffiti`;
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ORA = { '.sv': 'timestamp' };

let A, auth, pronto, avvisa = () => {};
/** { uid, email, anonimo, admin } oppure null se da questo dispositivo non si è ancora aggiunto niente */
export let utente = null;

async function aggiorna(u) {
  const io = utente = u ? { uid: u.uid, email: u.email, anonimo: u.isAnonymous, admin: false, token: () => u.getIdToken() } : null;
  avvisa(io);
  if (!u || u.isAnonymous) return;
  const ok = await chiama('GET', `admin/${u.uid}`, undefined, true).catch(() => null);
  if (ok === true && io === utente) { io.admin = true; avvisa(io); }
}
export function avviaAccesso(cambia) {
  if (cambia) avvisa = cambia;
  if (!DB) return Promise.resolve();
  return pronto ||= (async () => {
    const [{ initializeApp }, mod] = await Promise.all(['app', 'auth'].map(m => import(`${SDK}firebase-${m}.js`)));
    A = mod; auth = A.getAuth(initializeApp(firebaseConfig, 'graffiti'));
    await new Promise(ok => A.onAuthStateChanged(auth, u => { aggiorna(u); ok(); }));
  })().catch(() => { pronto = null; throw new Error('Non riesco a collegarmi. Controlla la rete e riprova.'); });
}
/** Nessun accesso richiesto: la prima volta che si scrive, il dispositivo riceve un'identità anonima. */
async function identita() {
  await avviaAccesso();
  if (!utente) aggiorna((await A.signInAnonymously(auth)).user);
}
/** Collega l'account all'identità anonima, così i pezzi già aggiunti restano propri. Se l'account esiste già ci entra:
    restituisce 'altro' perché i pezzi anonimi non si possono spostare. */
export async function entraGoogle() {
  if (!auth) throw new Error('L’accesso si sta ancora caricando. Riprova tra un attimo.');
  const g = new A.GoogleAuthProvider();
  try {
    const u = auth.currentUser?.isAnonymous ? (await A.linkWithPopup(auth.currentUser, g)).user : (await A.signInWithPopup(auth, g)).user;
    await u.getIdToken(true); await aggiorna(u); return 'ok';
  } catch (e) {
    if (/popup-closed|cancelled-popup/.test(e.code)) return null;
    if (e.code !== 'auth/credential-already-in-use') throw e;
    await aggiorna((await A.signInWithCredential(auth, A.GoogleAuthProvider.credentialFromError(e))).user); return 'altro';
  }
}
export async function entraMail(mail, password, nuova) {
  await avviaAccesso();
  const anonimo = auth.currentUser?.isAnonymous && auth.currentUser;
  const u = !nuova ? (await A.signInWithEmailAndPassword(auth, mail, password)).user
    : anonimo ? (await A.linkWithCredential(anonimo, A.EmailAuthProvider.credential(mail, password))).user : (await A.createUserWithEmailAndPassword(auth, mail, password)).user;
  await u.getIdToken(true); await aggiorna(u);
  return !nuova && anonimo ? 'altro' : 'ok';
}
export const nuovaPassword = async mail => { await avviaAccesso(); auth.languageCode = 'it'; return A.sendPasswordResetEmail(auth, mail); };
export const esci = async () => { await A.signOut(auth); await aggiorna(null); };

async function chiama(metodo, dove, corpo, conAccesso) {
  if (!DB || !ARCHIVIO) throw Object.assign(new Error('La mappa non è ancora attiva.'), { negato: true });
  const q = conAccesso ? `?auth=${encodeURIComponent(await utente.token())}` : '';
  let r;
  try { r = await fetch(`${DB}${dove ? '/' + dove : ''}.json${q}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw Object.assign(new Error('Non c’è connessione. Riprova quando torna la rete.'), { rete: true }); }
  if (r.ok) return r.json();
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Il database ha rifiutato la richiesta.'), { negato: true });
  throw new Error(`Il database non risponde (errore ${r.status}). Riprova tra poco.`);
}

export const leggi = () => chiama('GET', 'pezzi');

export const immagine = (tipo, id) => `${ARCHIVIO}/${tipo}/${encodeURIComponent(id)}.jpg`;

const PERCHE = {
  pieno: 'Lo spazio per le foto è finito: per ora non si possono aggiungere pezzi.', troppi: 'Per oggi hai raggiunto il massimo di pezzi. Riprova domani.',
  'giorno-pieno': 'Oggi sono arrivate troppe foto. Riprova domani.', accesso: 'L’accesso è scaduto. Ricarica la pagina e riprova.', occupato: 'In questo momento stanno caricando in tanti. Riprova tra poco.',
};
async function archivio(metodo, dove, corpo, altre = {}) {
  let r;
  try { r = await fetch(`${ARCHIVIO}/${dove}`, { method: metodo, body: corpo, headers: metodo === 'GET' ? {} : { Authorization: `Bearer ${await utente.token()}`, ...altre } }); }
  catch { throw new Error('Non c’è connessione. Riprova quando torna la rete.'); }
  const v = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(PERCHE[v.errore] || `L’archivio delle foto non risponde (errore ${r.status}). Riprova tra poco.`);
  return v;
}
export const spazio = () => archivio('GET', 'stato');

/** Prima le foto, poi la scheda: se la scheda non passa si può riprovare con lo stesso id senza ricaricare le foto.
    `copre` = id dei pezzi che non si vedono più. */
export async function aggiungi(id, scheda, { mini, foto, grande }, copre = []) {
  await identita();
  await archivio('PUT', id, new Blob([mini, foto, grande]), { 'X-Pesi': [mini, foto, grande].map(b => b.size).join() });
  return chiama('PATCH', '', {
    [`pezzi/${id}`]: { ...scheda, uid: utente.uid, creato: ORA }, [`ritmo/${utente.uid}`]: ORA,
    ...Object.fromEntries(copre.map(c => [`pezzi/${c}/buff`, { come: 'coperto', il: ORA, uid: utente.uid }])),
  }, true);
}
/** campi vuoti = null, così vengono tolti */
export const modifica = (id, campi) => chiama('PATCH', `pezzi/${id}`, campi, true);
export const segnaBuff = async (id, come) => { await identita(); return chiama('PUT', `pezzi/${id}/buff`, come ? { come, il: ORA, uid: utente.uid } : null, true); };
export const sposta = (ids, punto) => chiama('PATCH', 'pezzi', Object.fromEntries(ids.flatMap(i => Object.entries(punto).map(([k, v]) => [`${i}/${k}`, v]))), true);
export async function elimina(id) { await chiama('DELETE', `pezzi/${id}`, undefined, true); await archivio('DELETE', id).catch(() => { /* la scheda non c'è più: la foto non si vede */ }); }
export const segnala = async (id, testo) => { await identita(); return chiama('PUT', `segnalazioni/${id}/${utente.uid}`, { testo, il: ORA }, true); };
export const segnalazioni = () => chiama('GET', 'segnalazioni', undefined, true);
export const chiudiSegnalazione = id => chiama('DELETE', `segnalazioni/${id}`, undefined, true);

// Vie e luoghi: Nominatim e, se non risponde o non trova, Photon (stessi dati di OpenStreetMap). Mai mentre si scrive:
// Nominatim lo vieta. I paesi italiani invece sono in luoghi.json (GeoNames) e si cercano sul dispositivo.
const NOM = 'https://nominatim.openstreetmap.org/', PHO = 'https://photon.komoot.io/';
const prendi = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`errore ${r.status}`); return r.json(); };
const taglia = (via, citta) => ({ via: (via || '').slice(0, 120), citta: (citta || '').slice(0, 80) });
export async function indirizzo({ lat, lng }) {
  try {
    const a = (await prendi(`${NOM}reverse?format=jsonv2&zoom=18&accept-language=it&lat=${lat}&lon=${lng}`)).address || {};
    return taglia(a.road || a.pedestrian || a.square || a.neighbourhood || a.suburb, a.city || a.town || a.village || a.municipality);
  } catch { /* si prova l'altro */ }
  try { const p = (await prendi(`${PHO}reverse?lat=${lat}&lon=${lng}`)).features?.[0]?.properties || {}; return taglia(p.street || p.name, p.city || p.town || p.village); } catch { return taglia(); }
}
let elenco;
export const luoghi = () => elenco ||= prendi('luoghi.json?v=4').catch(() => { elenco = null; return []; });
/** [{ nome, lat, lng, limiti? }]. `q` in posizione: prima i risultati vicino alla mappa che si sta guardando. */
export async function cercaLuogo(q, { lat, lng }) {
  q = q.replace(/[’‘`´]/g, "'");
  const prove = [
    async () => (await prendi(`${NOM}search?format=jsonv2&limit=5&accept-language=it&viewbox=${lng - .5},${lat + .4},${lng + .5},${lat - .4}&q=${encodeURIComponent(q)}`))
      .map(l => ({ nome: l.display_name, lat: +l.lat, lng: +l.lon, limiti: [[+l.boundingbox[0], +l.boundingbox[2]], [+l.boundingbox[1], +l.boundingbox[3]]] })),
    async () => (await prendi(`${PHO}api/?limit=5&lat=${lat}&lon=${lng}&q=${encodeURIComponent(q)}`)).features
      .map(({ properties: p, geometry: g }) => ({ nome: [...new Set([p.name || [p.street, p.housenumber].filter(Boolean).join(' '), p.city, p.county, p.country].filter(Boolean))].join(', '), lat: g.coordinates[1], lng: g.coordinates[0] })),
  ];
  let risposte = 0;
  for (const f of prove) try { const v = await f(); risposte++; if (v.length) return v; } catch { /* si prova l'altro */ }
  if (!risposte) throw new Error('nessun servizio risponde');
  return [];
}
