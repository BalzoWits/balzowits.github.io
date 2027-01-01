// Dove vivono i dati. Due archivi con gli stessi metodi:
//  - Prova: casa di esempio, solo in memoria;
//  - Online: Firebase Realtime Database con accesso Google, in dovesta/<casa>/{dati,foto,membri,invito}.
// Le modifiche si vedono subito e restano in una coda salvata nel browser finche' il server non conferma:
// cosi' quello che segni in cantina senza campo parte appena torna la connessione, anche se hai chiuso l'app.
import { applica, nuovoId } from './modello.js';
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const leggi = (k, alt) => { try { return JSON.parse(localStorage.getItem(k)) ?? alt; } catch { return alt; } };
const scrivi = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* spazio pieno o navigazione privata */ } };

export class Prova {
  constructor(stato) { this.stato = stato; this.foto = new Map(); this.prova = true; this.linea = 'prova'; this.cambio = () => {}; }
  modifica(m) { const inv = applica(this.stato, m); this.cambio(); return inv; }
  async leggiFoto(id) { return this.foto.get(id) || null; }
  async salvaFoto(id, url) { this.foto.set(id, url); }
}

export class Online {
  constructor() { this.cambio = () => {}; this.errore = () => {}; this.casa = null; this.stato = {}; this.linea = 'attesa'; this.utente = null; this.cacheFoto = new Map(); this.coda = []; this.stop = []; }

  /** Carica Firebase; quando si sa chi e' collegato chiama suUtente (anche a ogni cambio). */
  async avvia(suUtente) {
    const c = m => import(SDK + m);
    const [{ initializeApp }, A, D] = await Promise.all([c('firebase-app.js'), c('firebase-auth.js'), c('firebase-database.js')]);
    const app = initializeApp(firebaseConfig);
    Object.assign(this, { A, D, auth: A.getAuth(app), db: D.getDatabase(app) });
    // solo per le prove in locale con gli emulatori di Firebase
    if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emulatore')) {
      A.connectAuthEmulator(this.auth, 'http://localhost:9099', { disableWarnings: true }); D.connectDatabaseEmulator(this.db, 'localhost', 9000); window.__archivio = this;
    }
    D.onValue(D.ref(this.db, '.info/connected'), s => { this.connesso = !!s.val(); this.aggiornaLinea(); });
    A.getRedirectResult(this.auth).catch(() => {});
    A.onAuthStateChanged(this.auth, u => {
      this.utente = u && { uid: u.uid, nome: u.displayName || u.email || 'Senza nome', foto: u.photoURL };
      scrivi('dovesta.utente', this.utente); suUtente(this.utente);
    });
  }
  aggiornaLinea() { this.linea = this.connesso ? (this.coda.length ? 'salvo' : 'ok') : 'assente'; this.cambio('linea'); }
  async entra() {
    const p = new this.A.GoogleAuthProvider();
    try { await this.A.signInWithPopup(this.auth, p); } catch (e) {
      if (/popup-blocked|operation-not-supported/.test(e.code)) return this.A.signInWithRedirect(this.auth, p);
      if (!/popup-closed|cancelled/.test(e.code)) throw e;
    }
  }
  async esci() { this.chiudi(); for (const k of Object.keys(localStorage)) if (k.startsWith('dovesta.')) localStorage.removeItem(k); await this.A.signOut(this.auth); }

  rif(via) { return this.D.ref(this.db, via); }
  async get(via) { return (await this.D.get(this.rif(via))).val(); }

  // ---------- case ----------
  async elencoCase() { return Object.entries(await this.get(`users/${this.utente.uid}/dovesta/case`) || {}).map(([id, nome]) => ({ id, nome })); }
  async creaCasa(nome) {
    const id = nuovoId('c'), { uid, nome: io } = this.utente;
    await this.D.set(this.rif(`dovesta/${id}/membri/${uid}`), { nome: io.slice(0, 99), ruolo: 'proprietario' });
    await this.D.set(this.rif(`dovesta/${id}/dati/info`), { nome, creata: Date.now() });
    await this.D.set(this.rif(`users/${uid}/dovesta/case/${id}`), nome);
    return id;
  }
  async creaInvito() {
    const codice = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    await this.D.set(this.rif(`dovesta/${this.casa}/invito`), { codice, scade: Date.now() + 7 * 864e5 });
    return `${location.origin}${location.pathname}#invito=${this.casa}.${codice}`;
  }
  annullaInvito() { return this.D.remove(this.rif(`dovesta/${this.casa}/invito`)); }
  async accettaInvito(testo) {
    const [casa, codice] = testo.split('.'), { uid, nome } = this.utente;
    if (!/^[a-z0-9]+$/.test(casa) || !/^[a-f0-9]+$/.test(codice || '')) throw new Error('Questo link di invito non è completo.');
    const mie = await this.elencoCase();
    if (!mie.some(c => c.id === casa)) {
      try { await this.D.set(this.rif(`dovesta/${casa}/membri/${uid}`), { nome: nome.slice(0, 99), ruolo: 'membro', codice }); }
      catch { throw new Error('Questo invito è scaduto o è stato annullato: chiedine uno nuovo.'); }
      await this.D.set(this.rif(`users/${uid}/dovesta/case/${casa}`), (await this.get(`dovesta/${casa}/dati/info/nome`)) || 'Casa condivisa');
    }
    return casa;
  }
  async togliMembro(uid) {
    await this.D.remove(this.rif(`dovesta/${this.casa}/membri/${uid}`));
    if (uid === this.utente.uid) await this.dimentica(this.casa);
  }
  dimentica(casa) { scrivi('dovesta.dati.' + casa, null); scrivi('dovesta.coda.' + casa, null); return this.D.remove(this.rif(`users/${this.utente.uid}/dovesta/case/${casa}`)); }
  async eliminaCasa() {
    const c = this.casa, altri = Object.keys(this.membri || {}).filter(u => u !== this.utente.uid); this.chiudi();
    for (const p of ['dati', 'foto', 'invito', ...altri.map(u => 'membri/' + u), 'membri/' + this.utente.uid]) await this.D.remove(this.rif(`dovesta/${c}/${p}`));
    await this.dimentica(c);
  }

  // ---------- casa aperta ----------
  /** Mostra subito l'ultima copia salvata nel browser, poi segue il database. */
  apri(casa) {
    this.chiudi(); this.casa = casa; scrivi('dovesta.ultima', casa);
    this.coda = leggi('dovesta.coda.' + casa, []);
    this.stato = leggi('dovesta.dati.' + casa, null) || {}; this.caricata = !!this.stato.info;
    for (const { m } of this.coda) applica(this.stato, m);
    this.cambio();
    if (this.D && this.utente) this.segui();
  }
  segui() {
    const casa = this.casa, perso = () => { if (this.casa === casa) this.errore('accesso', 'Non hai più accesso a questa casa.'); };
    this.stop.push(this.D.onValue(this.rif(`dovesta/${casa}/dati`), s => {
      const v = s.val() || {}; scrivi('dovesta.dati.' + casa, v);
      this.stato = JSON.parse(JSON.stringify(v)); for (const { m } of this.coda) applica(this.stato, m);
      this.caricata = this.fresca = true; this.cambio();
    }, perso));
    // quando un progetto di Pianta viene salvato, i piani che ne derivano si aggiornano da soli (vedi seguiPianta in app.js)
    this.stop.push(this.D.onValue(this.rif(`users/${this.utente.uid}/pianta/meta`), s => { this.pianta = s.val() || {}; this.cambio('pianta'); }, () => {}));
    this.stop.push(this.D.onValue(this.rif(`dovesta/${casa}/membri`), s => { this.membri = s.val() || {}; this.cambio(); }, () => {}));
    for (const v of this.coda) this.invia(v);
  }
  chiudi() { for (const f of this.stop) f(); this.stop = []; this.casa = null; this.stato = {}; this.membri = null; this.coda = []; this.caricata = this.fresca = false; this.pianta = null; this.cacheFoto.clear(); }

  modifica(m) {
    const inv = applica(this.stato, m), voce = { id: nuovoId('m'), m };
    this.coda.push(voce); scrivi('dovesta.coda.' + this.casa, this.coda);
    if (this.stop.length) this.invia(voce);
    this.aggiornaLinea(); this.cambio();
    return inv;
  }
  async invia(voce) {
    const casa = this.casa; let guasto = null;
    try { await this.D.update(this.rif(`dovesta/${casa}/dati`), voce.m); } catch (e) { guasto = e; }
    if (this.casa !== casa) return;
    this.coda = this.coda.filter(v => v !== voce); scrivi('dovesta.coda.' + casa, this.coda); this.aggiornaLinea();
    if (guasto) this.errore('salvataggio', 'Questa modifica non è stata salvata: ' + guasto.message);
  }

  // ---------- foto (fuori dai dati, si scaricano solo quando servono) ----------
  async leggiFoto(id) {
    if (!this.cacheFoto.has(id)) { const v = this.connesso ? await this.get(`dovesta/${this.casa}/foto/${id}`) : null; if (!v) return null; this.cacheFoto.set(id, v); }
    return this.cacheFoto.get(id);
  }
  async salvaFoto(id, url) {
    if (!this.connesso) throw new Error('Per le foto serve la connessione.');
    await this.D.set(this.rif(`dovesta/${this.casa}/foto/${id}`), url); this.cacheFoto.set(id, url);
  }

  // ---------- progetti di Pianta dello stesso utente ----------
  async progettiPianta() {
    return Object.entries(await this.get(`users/${this.utente.uid}/pianta/meta`) || {}).map(([id, m]) => ({ id, nome: m.name || 'Senza nome', rev: m.rev || 0, agg: m.updated || 0 })).sort((a, b) => b.agg - a.agg);
  }
  /** I dati di Pianta possono arrivare un attimo dopo il numero di revisione: se serve si aspetta. */
  async progettoPianta(id, rev = 0) { let d; for (let i = 0; i < 8; i++) { d = await this.get(`users/${this.utente.uid}/pianta/data/${id}`); if (!d || d.rev >= rev) break; await new Promise(r => setTimeout(r, 500)); } if (!d) throw new Error('Il progetto non è più online.'); return { doc: JSON.parse(d.json), rev: d.rev }; }
}
export const ultimaCasa = () => leggi('dovesta.ultima', null);
export const ultimoUtente = () => leggi('dovesta.utente', null);
