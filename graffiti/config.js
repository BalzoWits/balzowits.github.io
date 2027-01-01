// Collegamenti della mappa. Non sono segreti: proteggono i dati le regole di Firebase (regole.json) e i controlli di archivio/worker.js.
// Finché sono vuoti, il sito dice che la mappa non è ancora attiva.
export const firebaseConfig = null; // { apiKey, authDomain, databaseURL, projectId, appId } del progetto Firebase dei graffiti
export const ARCHIVIO = '';         // indirizzo del Worker di Cloudflare, senza barra finale
