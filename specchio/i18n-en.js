// Traduzioni inglesi (la pagina è scritta in italiano). Vedi i18n.js.
export const TEXT = {
  'Specchio 3D': '3D Mirror', 'scrivi quello che vuoi sulla mascherina': 'write anything you like on the faceplate', 'Caricamento…': 'Loading…',
  'Prima parola': 'First word', 'Seconda parola': 'Second word', 'Stile della prima parola': 'First word style', 'Stile della seconda parola': 'Second word style',
  'Inclinato': 'Slanted', 'Pennarello': 'Marker', 'Lettere unite in un pezzo solo': 'Join letters into one piece',
  "Una delle due può restare vuota. Vanno bene lettere, accenti, numeri e . , : ! ? ' - + / & ♥": "Either word can be left empty. Letters, accents, numbers and . , : ! ? ' - + / & ♥ all work.",
  'Misure': 'Size', 'Grandezza': 'Size', 'Spazio tra le lettere': 'Letter spacing', 'Su due righe': 'On two lines', "Gioco dell'incastro": 'Fit clearance',
  '0,15 mm è il gioco del modello originale. Aumentalo se le lettere entrano a fatica.': '0.15 mm is the original model\'s clearance. Increase it if the letters are too tight.',
  "Colori dell'anteprima": 'Preview colors', 'Corpo': 'Body', 'Mascherina': 'Faceplate', 'Tasti': 'Buttons', '1ª parola': '1st word', '2ª parola': '2nd word', 'Seconda parola multicolore': 'Multicolor second word',
  "Servono solo per vedere l'effetto: i filamenti si scelgono in Bambu Studio.": 'These only change the preview: choose the filaments in Bambu Studio.',
  'Scarica': 'Download', 'Progetto completo (.3mf)': 'Full project (.3mf)', 'Mascherina (.stl)': 'Faceplate (.stl)', 'Lettere (.stl)': 'Letters (.stl)',
  'Il progetto contiene corpo, tasti, mascherina e lettere su tre piatti, con le impostazioni del modello originale. Serve uno specchio 10 × 10 cm spesso 1 mm.': 'The project has the body, buttons, faceplate and letters on three plates, with the original model\'s settings. You need a 10 × 10 cm mirror, 1 mm thick.',
  'Vista': 'View', 'Scritta': 'Text', 'Tutto': 'Full', 'Pezzi': 'Parts', 'pezzo': 'piece', 'pezzi': 'pieces', 'Pronto': 'Ready', 'Specchio': 'Mirror',
  'Carico il modello…': 'Loading the model…', 'Preparo il file…': 'Preparing the file…', 'Non riesco a costruire questa scritta': 'Could not build this text', 'Non riesco a creare il file': 'Could not create the file',
  'Errore nel caricamento, ricarica la pagina': 'Loading failed, please reload the page',
  'Le lettere sono molto piccole: i tratti scendono sotto 0,8 mm e si stampano male. Accorcia il testo o mettilo su due righe.': 'The letters are very small: strokes drop below 0.8 mm and print poorly. Shorten the text or use two lines.',
  'Scrivi il tuo nome sullo specchio a forma di console portatile e scarica il progetto pronto da stampare in 3D.': 'Put your name on the handheld-console mirror and download the project, ready to 3D print.',
};
export const PATTERNS = [
  [/^Scritta ridotta al (\d+)% per stare nella mascherina\.$/, 'Text scaled down to $1% to fit the faceplate.'],
  [/^Caratteri non disponibili, saltati: (.*)$/, 'Unavailable characters, skipped: $1'],
];
