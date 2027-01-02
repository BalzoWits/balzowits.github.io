// Casa di esempio su due piani: i piani sono scritti nel formato di Pianta e passano dalla stessa conversione.
import * as G from './geom.js';
import { modifichePiano } from './pianta.js';
import { applica, sposta } from './modello.js';
import { daModello, salvaInterno } from './interno.js';

const P = (x, y) => ({ x, y });
function piano(muri, aperture, stanze, mobili) {
  const d = G.emptyDoc();
  const est = [P(0, 0), P(1000, 0), P(1000, 760), P(0, 760)];
  est.forEach((p, i) => G.addWall(d, p, est[(i + 1) % 4], { thickness: 28 }));
  for (const [a, b, c, e] of muri) G.addWall(d, P(a, b), P(c, e), { thickness: 12 });
  for (const [x, y, type, width, swing = 'L', hinge = 'a'] of aperture) {
    for (const w of d.walls) {
      const A = G.nodeById(d, w.a), pr = G.projSeg(P(x, y), A, G.nodeById(d, w.b));
      if (pr.d < 1) { d.openings.push({ id: G.newId('o'), wall: w.id, pos: G.dist(A, pr.p), type, width, swing, hinge }); break; }
    }
  }
  stanze.forEach(([x, y, name], i) => d.rooms.push({ id: 's' + i, x, y, name }));
  for (const [id, kind, x, y, w, dd, rot, name] of mobili) d.items.push({ id, kind, x, y, w, d: dd, rot, name });
  return d;
}
const terra = () => piano(
  [[560, 0, 560, 760], [560, 330, 1000, 330], [0, 480, 560, 480], [760, 330, 760, 760]],
  [[560, 420, 'door', 85, 'L'], [660, 330, 'door', 85], [760, 540, 'door', 75, 'L'], [660, 760, 'door', 95], [300, 480, 'opening', 140],
    [150, 0, 'window', 140], [390, 0, 'french', 150], [800, 0, 'window', 130], [1000, 160, 'window', 110], [0, 620, 'window', 130], [1000, 560, 'window', 70], [200, 760, 'window', 120]],
  [[100, 440, 'Soggiorno'], [60, 740, 'Cucina'], [700, 290, 'Garage'], [660, 700, 'Ingresso'], [880, 700, 'Bagno']],
  [['tap', 'tappeto', 215, 235, 230, 170, 90], ['tv', 'mobileTV', 36, 235, 180, 42, 270, 'Mobile TV'], ['div', 'divano3', 320, 235, 215, 90, 90, 'Divano'], ['ver', 'pianta', 50, 60, 50, 50, 0],
    ['lib', 'libreria', 534, 130, 180, 36, 90, 'Libreria'],
    ['frg', 'frigo', 46, 520, 62, 62, 270, 'Frigorifero'], ['bas', 'baseCucina', 110, 715, 120, 60, 180, 'Cassettiera cucina'], ['lav', 'lavello', 215, 715, 85, 60, 180, 'Lavello'], ['for', 'fornelli', 290, 715, 60, 60, 180, 'Fornelli'], ['pen', 'pensile', 110, 728, 120, 34, 180, 'Pensile'],
    ['tav', 'tavolo', 420, 600, 150, 85, 0, 'Tavolo'], ['s1', 'sedia', 385, 537, 42, 42, 0], ['s2', 'sedia', 455, 537, 42, 42, 0], ['s3', 'sedia', 385, 663, 42, 42, 180], ['s4', 'sedia', 455, 663, 42, 42, 180],
    ['ban', 'scrivania', 800, 50, 190, 68, 0, 'Banco da lavoro'], ['sca', 'libreria', 962, 190, 190, 46, 90, 'Scaffale garage'], ['cas', 'cassettiera', 598, 130, 120, 50, 270, 'Carrello attrezzi'],
    ['cre', 'credenza', 592, 560, 130, 40, 270, 'Mobile ingresso'],
    ['wc', 'wc', 965, 400, 38, 55, 90], ['doc', 'doccia', 938, 695, 95, 95, 0], ['lbo', 'lavabo', 855, 362, 90, 48, 0, 'Mobile del lavabo'], ['lvt', 'lavatrice', 801, 712, 60, 60, 180, 'Lavatrice']]);
const primo = () => piano(
  [[480, 0, 480, 400], [480, 300, 1000, 300], [0, 400, 480, 400], [480, 400, 480, 760], [480, 460, 1000, 460], [700, 460, 700, 760]],
  [[480, 350, 'door', 80, 'R'], [620, 300, 'door', 80], [480, 430, 'opening', 20], [590, 460, 'door', 75, 'L'], [850, 460, 'door', 80, 'R'],
    [180, 0, 'window', 130], [700, 0, 'window', 130], [1000, 150, 'window', 110], [0, 200, 'window', 110], [0, 580, 'window', 130], [1000, 610, 'window', 110], [590, 760, 'window', 70], [1000, 380, 'window', 80]],
  [[240, 370, 'Camera'], [820, 270, 'Studio'], [760, 430, 'Corridoio'], [240, 730, 'Camera ospiti'], [590, 660, 'Bagno'], [850, 720, 'Ripostiglio']],
  [['tp2', 'tappeto', 200, 180, 250, 190, 0], ['let', 'letto2', 200, 122, 170, 205, 0, 'Letto'], ['co1', 'comodino', 82, 38, 46, 40, 0, 'Comodino'], ['co2', 'comodino', 318, 38, 46, 40, 0, 'Comodino destro'], ['arm', 'armadio', 440, 150, 230, 62, 90, 'Armadio'],
    ['scr', 'scrivania', 720, 50, 150, 68, 0, 'Scrivania'], ['sed', 'sediaUfficio', 720, 112, 52, 52, 0], ['li2', 'libreria', 512, 130, 190, 36, 270, 'Libreria studio'], ['arc', 'cassettiera', 955, 262, 60, 50, 180, 'Schedario'],
    ['lo', 'letto1', 62, 655, 95, 200, 180, 'Letto ospiti'], ['ar2', 'armadio', 446, 590, 200, 58, 90, 'Armadio ospiti'],
    ['wc2', 'wc', 515, 560, 38, 55, 270], ['vas', 'vasca', 590, 712, 170, 72, 0], ['lb2', 'lavabo', 666, 590, 85, 46, 90, 'Mobile del bagno'],
    ['rip', 'libreria', 964, 610, 260, 44, 90, 'Scaffale ripostiglio'], ['bau', 'scatola', 760, 705, 90, 60, 180, 'Baule']]);

const TIPO = { T_ban: 'banco', T_sca: 'scaffale', P_rip: 'scaffale', P_arc: 'archivio', P_bau: 'scatola' };
const INTERNI = {
  T_ban: '^ c | c', T_sca: 'r r r r', T_cas: 'c c c c c', T_cre: 'c v | c v', T_tv: 'v | v | v', T_bas: 'c c c', T_lbo: 'c c', T_lib: 'r r r r r', T_pen: 'r r', T_frg: 'r r r c c', T_lav: 'v',
  P_scr: '^ c c c', P_arc: 'c c c', P_li2: 'r r r | r r r', P_arm: 'r a r | r a c c | r r r r r', P_co1: '^ c c', P_rip: 'r r r r', P_lb2: 'c | c',
};
// nome, posto (posto.parte), etichette, quantita', note
const COSE = [
  ['Trapano avvitatore', 'T_sca.2', 'bosch, attrezzi', 1, 'Batterie nel carrello, terzo cassetto'], ['Batterie trapano', 'T_cas.3', 'attrezzi', 2], ['Punte da muro', 'T_cas.2', 'trapano, attrezzi', 1], ['Chiavi a brugola', 'T_cas.1', 'esagonali, attrezzi'],
  ['Cacciaviti', 'T_cas.1', 'attrezzi'], ['Pinza a pappagallo', 'T_cas.2', 'idraulica, attrezzi'], ['Livella', 'T_ban.1', 'bolla, attrezzi'], ['Metro', 'T_ban.2', 'misura, attrezzi'], ['Tasselli assortiti', 'T_ban.3', 'viti, fischer'], ['Seghetto alternativo', 'T_sca.2', 'attrezzi'], ['Nastro isolante', 'T_ban.2', 'elettricista', 3], ['Pittura bianca', 'T_sca.4', 'vernice, muro'],
  ['Passaporto', 'P_arc.1', 'documenti, viaggio'], ['Rogito della casa', 'P_arc.2', 'documenti, atto, notaio'], ['Garanzie elettrodomestici', 'P_arc.3', 'documenti, scontrini'], ['Libretto caldaia', 'P_arc.3', 'documenti, manutenzione'], ['Dichiarazioni dei redditi', 'P_arc.2', 'documenti, 730, tasse'], ['Referti medici', 'P_arc.1', 'documenti, salute'],
  ['Hard disk esterno', 'P_scr.3', 'backup, usb'], ['Cavi USB', 'P_scr.4', 'caricatore, cavo', 6], ['Spillatrice', 'P_scr.2', 'cancelleria'],
  ['Chiavi di scorta', 'T_cre.1', 'auto, casa'], ['Torcia', 'T_cre.3', 'pila, luce'], ['Pile AA', 'T_cre.3', 'batterie', 12], ['Telecomando vecchio', 'T_tv.1', 'tv'], ['Apribottiglie', 'T_bas.1', 'cavatappi'], ['Termometro', 'T_lbo.1', 'salute, febbre'],
  ['Valigia grande', 'P_rip.1', 'viaggio'], ['Luci di Natale', 'P_bau', 'addobbi'], ['Ferro da stiro', 'P_rip.3', 'casa'], ['Tenda da campeggio', 'P_rip.1', 'viaggio'], ['Cappotto invernale', 'P_arm.2', 'giacca, vestiti'], ['Lenzuola matrimoniali', 'P_arm.9', 'biancheria', 2], ['Cinture', 'P_arm.7', 'vestiti', 3], ['Orologio', 'P_co1.2', ''],
];
export function casaDiEsempio() {
  const s = { info: { nome: 'Casa di esempio' } };
  applica(s, modifichePiano(s, 'T', terra(), { nome: 'Piano terra', ordine: 0, origine: null }).modifiche);
  applica(s, modifichePiano(s, 'P', primo(), { nome: 'Primo piano', ordine: 1, origine: null }).modifiche);
  for (const [id, t] of Object.entries(TIPO)) s.posti[id].tipo = t;
  for (const [id, t] of Object.entries(INTERNI)) { let i = 0; applica(s, salvaInterno(s, id, daModello(t), () => `${id}-${++i}`).modifiche); }
  s.oggetti = {};
  const ora = Date.now();
  COSE.forEach(([nome, posto, tag, qta, note], i) => { s.oggetti['e' + i] = { nome, posto: posto.replace('.', '-'), tag: tag || null, qta: qta || 1, note: note || null, agg: ora - i * 7.3e6 }; });
  applica(s, { 'oggetti/e9/prestito': { a: 'Marco', quando: ora - 12 * 864e5 }, 'oggetti/e0/posto': 'T_ban-1', 'oggetti/ex': { nome: 'Scontrino del monitor', tag: 'documenti, garanzia', qta: 1, agg: ora - 9e6 } });
  applica(s, sposta(s, 'e0', 'T_sca-2', ora - 864e5));
  s.oggetti.e0.agg = ora;
  return s;
}
