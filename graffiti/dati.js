// Dati condivisi: Firebase Realtime Database, lo stesso progetto di Officina, sotto graffiti/.
//   pezzi/<id> = scheda del pezzo · mini/<id> (240 px), foto/<id> (1400 px) e grande/<id> (2560 px,
//   solo per lo zoom; c'è se il pezzo ha grande: true) = JPEG in base64, mai modificati dopo il caricamento
// Si legge e si scrive con richieste semplici (REST), senza connessione fissa: il piano gratuito ne regge solo 100 insieme.
// L'SDK serve solo per l'accesso Google. Chi può fare cosa lo decidono le regole (regole.json).
const firebaseConfig = {
  apiKey: 'AIzaSyAL-1FJzLz0u3tZybk4SQiA_9cOJT3-MSg',
  authDomain: 'officina-dee34.firebaseapp.com',
  projectId: 'officina-dee34',
  appId: '1:1067111827646:web:22600688832cc5d80cf6ef',
};
const DB = 'https://officina-dee34-default-rtdb.europe-west1.firebasedatabase.app/graffiti';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ORA = { '.sv': 'timestamp' };

let A, auth, pronto;
export let utente = null;

export function avviaAccesso(cambia) {
  return pronto ||= (async () => {
    const [{ initializeApp }, mod] = await Promise.all(['app', 'auth'].map(m => import(`${SDK}firebase-${m}.js`)));
    A = mod; auth = A.getAuth(initializeApp(firebaseConfig, 'graffiti'));
    A.getRedirectResult(auth).catch(() => { /* nessun rientro da redirect */ });
    A.onAuthStateChanged(auth, async u => {
      utente = u ? { uid: u.uid, email: u.email, admin: false, token: () => u.getIdToken() } : null;
      cambia(utente);
      if (!u) return;
      const io = utente;
      const ok = await chiama('GET', `admin/${u.uid}`, undefined, true).catch(() => null);
      if (ok === true && io === utente) { utente.admin = true; cambia(utente); }
    });
  })().catch(e => { pronto = null; throw e; });
}
export async function entra() {
  if (!auth) throw new Error('L’accesso Google non si è ancora caricato. Riprova tra un attimo.');
  const g = new A.GoogleAuthProvider();
  try { await A.signInWithPopup(auth, g); return true; } catch (e) {
    if (/popup-blocked|operation-not-supported/.test(e.code)) { await A.signInWithRedirect(auth, g); return false; }
    if (/popup-closed|cancelled/.test(e.code)) return false;
    throw e;
  }
}
export const esci = () => A.signOut(auth);

async function chiama(metodo, dove, corpo, conAccesso) {
  const q = conAccesso ? `?auth=${encodeURIComponent(await utente.token())}` : '';
  let r;
  try { r = await fetch(`${DB}${dove ? '/' + dove : ''}.json${q}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw Object.assign(new Error('Non c’è connessione. Riprova quando torna la rete.'), { rete: true }); }
  if (r.ok) return r.json();
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Il database ha rifiutato la richiesta.'), { negato: true });
  throw new Error(`Il database non risponde (errore ${r.status}). Riprova tra poco.`);
}

export const leggi = () => chiama('GET', 'pezzi');

// Le immagini non cambiano mai: si tengono sul dispositivo per non riscaricarle.
const attesa = new Map();
export function immagine(tipo, id) {
  const k = `${tipo}/${id}`;
  if (!attesa.has(k)) attesa.set(k, (async () => {
    const url = `${DB}/${k}.json`;
    const cassetto = await globalThis.caches?.open('graffiti-foto').catch(() => null);
    const c = await cassetto?.match(url).catch(() => null);
    if (c) return c.json();
    const v = await chiama('GET', k);
    if (typeof v !== 'string' || !v.startsWith('data:image/jpeg;base64,')) throw new Error('Foto mancante');
    cassetto?.put(url, new Response(JSON.stringify(v))).catch(() => { /* spazio finito */ });
    return v;
  })().catch(e => { attesa.delete(k); throw e; }));
  return attesa.get(k);
}

/** Scheda, miniatura e foto in una scrittura sola: o si salva tutto o niente. `copre` = id dei pezzi che non si vedono più. */
export const aggiungi = (id, scheda, { mini, foto, grande }, copre = []) => chiama('PATCH', '', {
  [`pezzi/${id}`]: { ...scheda, uid: utente.uid, creato: ORA, ...(grande && { grande: true }) }, [`mini/${id}`]: mini, [`foto/${id}`]: foto, ...(grande && { [`grande/${id}`]: grande }), [`ritmo/${utente.uid}`]: ORA,
  ...Object.fromEntries(copre.map(c => [`pezzi/${c}/buff`, { come: 'coperto', il: ORA, uid: utente.uid }])),
}, true);
/** campi vuoti = null, così vengono tolti */
export const modifica = (id, campi) => chiama('PATCH', `pezzi/${id}`, campi, true);
export const segnaBuff = (id, come) => chiama('PUT', `pezzi/${id}/buff`, come ? { come, il: ORA, uid: utente.uid } : null, true);
export const sposta = (ids, punto) => chiama('PATCH', 'pezzi', Object.fromEntries(ids.flatMap(i => Object.entries(punto).map(([k, v]) => [`${i}/${k}`, v]))), true);
export const elimina = id => chiama('PATCH', '', { [`pezzi/${id}`]: null, [`mini/${id}`]: null, [`foto/${id}`]: null, [`grande/${id}`]: null }, true);
export const segnala = (id, testo) => chiama('PUT', `segnalazioni/${id}/${utente.uid}`, { testo, il: ORA }, true);
export const segnalazioni = () => chiama('GET', 'segnalazioni', undefined, true);
export const chiudiSegnalazione = id => chiama('DELETE', `segnalazioni/${id}`, undefined, true);

// Indirizzi: OpenStreetMap (Nominatim), solo su azione dell'utente, mai mentre scrive.
const NOM = 'https://nominatim.openstreetmap.org/';
export async function indirizzo({ lat, lng }) {
  try {
    const r = await fetch(`${NOM}reverse?format=jsonv2&zoom=18&accept-language=it&lat=${lat}&lon=${lng}`, { signal: AbortSignal.timeout(6000) });
    const a = (await r.json()).address || {};
    return { via: (a.road || a.pedestrian || a.square || a.neighbourhood || a.suburb || '').slice(0, 120), citta: (a.city || a.town || a.village || a.municipality || '').slice(0, 80) };
  } catch { return { via: '', citta: '' }; }
}
export async function cercaLuogo(q) {
  const r = await fetch(`${NOM}search?format=jsonv2&limit=1&accept-language=it&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000) });
  const [l] = await r.json();
  return l ? { nome: l.display_name, limiti: [[+l.boundingbox[0], +l.boundingbox[2]], [+l.boundingbox[1], +l.boundingbox[3]]] } : null;
}
