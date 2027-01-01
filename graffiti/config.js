// Collegamenti della mappa. Non sono segreti: proteggono i dati le regole di Firebase (regole.json) e i controlli di archivio/worker.js.
export const firebaseConfig = {
  apiKey: 'AIzaSyBsGzylyrZzesG69tiK3uYYPBPJlvxlvB0',
  authDomain: 'graff-map.firebaseapp.com',
  databaseURL: 'https://graff-map-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'graff-map',
  appId: '1:777695675103:web:9d54f51053143bb1cfdf6a',
};
export const ARCHIVIO = 'https://graff-photo.andy98blazo.workers.dev'; // indirizzo del Worker di Cloudflare, senza barra finale
