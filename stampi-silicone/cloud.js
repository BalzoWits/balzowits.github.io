// Stampi salvati online: accesso Google e Firebase Realtime Database, lo stesso progetto Firebase di Officina,
// Pianta e Render Maker. Le regole del database lasciano a ogni utente solo users/<suo uid>.
//
//   users/<uid>/stampi/meta/<id>    = { name, created, updated, json, thumb, model }   model = byte compressi, 0 se manca
//   users/<uid>/stampi/models/<id>  = { n, c: { 0: base64, … } }                       modello compresso, a pezzi da 4 MB
// json = impostazioni e risultati del calcolo: le quantità di uno stampo già stampato non cambiano più.

// Questi valori non sono segreti: l'accesso ai dati lo proteggono le regole del database.
const firebaseConfig = {
  apiKey: 'AIzaSyAL-1FJzLz0u3tZybk4SQiA_9cOJT3-MSg',
  authDomain: 'officina-dee34.firebaseapp.com',
  databaseURL: 'https://officina-dee34-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'officina-dee34',
  storageBucket: 'officina-dee34.firebasestorage.app',
  messagingSenderId: '1067111827646',
  appId: '1:1067111827646:web:22600688832cc5d80cf6ef',
};
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const CHUNK = 4 * 1024 * 1024;
export const MAX_MODEL = 12 * 1024 * 1024; // compresso

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Triangoli -> byte compressi: vertici unici + indici, senza perdere precisione. */
export async function pack(pos) {
  const map = new Map(), verts = [], idx = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length; i += 3) {
    const k = pos[i] + ',' + pos[i + 1] + ',' + pos[i + 2];
    let v = map.get(k);
    if (v === undefined) { map.set(k, v = verts.length / 3); verts.push(pos[i], pos[i + 1], pos[i + 2]); }
    idx[i / 3] = v;
  }
  const out = new Uint8Array(4 + verts.length * 4 + idx.length * 4);
  new Uint32Array(out.buffer, 0, 1)[0] = verts.length;
  new Float32Array(out.buffer, 4, verts.length).set(verts);
  new Uint32Array(out.buffer, 4 + verts.length * 4).set(idx);
  return pipe(out, new CompressionStream('gzip'));
}
export async function unpack(bytes) {
  const b = await pipe(bytes, new DecompressionStream('gzip')), n = new Uint32Array(b.buffer, 0, 1)[0];
  const v = new Float32Array(b.buffer, 4, n), idx = new Uint32Array(b.buffer, 4 + n * 4), pos = new Float32Array(idx.length * 3);
  for (let i = 0; i < idx.length; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = v[idx[i] * 3 + k];
  return pos;
}
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export class Cloud {
  /** onUser(utente | null), onList(elenco dal più recente), onError(errore) */
  constructor({ onUser, onList, onError }) { Object.assign(this, { onUser, onList, onError, user: null, ready: null, off: null }); }

  /** Carica Firebase una volta sola. Va fatto prima del clic su «Accedi», se no Safari blocca la finestra di Google. */
  start() {
    return this.ready ||= (async () => {
      const [{ initializeApp }, A, D] = await Promise.all(['app', 'auth', 'database'].map(m => import(`${SDK}firebase-${m}.js`)));
      const app = initializeApp(firebaseConfig, 'stampi');
      Object.assign(this, { A, D, auth: A.getAuth(app), db: D.getDatabase(app) });
      A.getRedirectResult(this.auth).catch(() => { /* nessun rientro da redirect */ });
      A.onAuthStateChanged(this.auth, u => {
        this.off?.(); this.off = null;
        this.user = u ? { uid: u.uid, name: u.displayName, email: u.email } : null;
        this.onUser(this.user);
        if (!u) return this.onList([]);
        this.off = D.onValue(this.ref('meta'), s => this.onList(Object.entries(s.val() || {}).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.updated - a.updated)), this.onError);
      });
    })().catch(e => { this.ready = null; throw e; });
  }
  ref(p) { return this.D.ref(this.db, `users/${this.user.uid}/stampi/${p}`); }

  async signIn() {
    if (!this.auth) await this.start();
    const g = new this.A.GoogleAuthProvider();
    try { await this.A.signInWithPopup(this.auth, g); } catch (e) {
      if (/popup-blocked|operation-not-supported/.test(e.code)) return this.A.signInWithRedirect(this.auth, g);
      if (!/popup-closed|cancelled/.test(e.code)) throw e;
    }
  }
  signOut() { return this.A.signOut(this.auth); }

  /** bytes = modello compresso da caricare; undefined = lascia quello che c'è già. */
  async save(id, meta, bytes, progress = () => {}) {
    const fresh = !id;
    id ||= this.D.push(this.ref('meta')).key;
    if (bytes) {
      const n = Math.ceil(bytes.length / CHUNK);
      try {
        for (let i = 0; i < n; i++) { progress(i / n); await this.D.set(this.ref(`models/${id}/c/${i}`), b64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK))); }
        await this.D.set(this.ref(`models/${id}/n`), n);
      } catch (e) { if (fresh) this.D.remove(this.ref(`models/${id}`)).catch(() => {}); throw e; }
    }
    await this.D.set(this.ref(`meta/${id}`), meta); // per ultimo: nell'elenco compaiono solo salvataggi completi
    return id;
  }
  async model(id) {
    const v = (await this.D.get(this.ref(`models/${id}`))).val();
    const parts = v?.n ? Array.from({ length: v.n }, (_, i) => v.c?.[i]) : [];
    if (!parts.length || parts.some(p => !p)) throw new Error('Il modello salvato è incompleto.');
    return unpack(await new Blob(parts.map(unb64)).arrayBuffer());
  }
  rename(id, name) { return this.D.update(this.ref(`meta/${id}`), { name }); }
  async remove(id) { await this.D.remove(this.ref(`meta/${id}`)); await this.D.remove(this.ref(`models/${id}`)); }
}
