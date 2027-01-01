// Tipi di mobile: nome, misure iniziali (cm), come si chiamano le parti interne e disegno visto dall'alto.
// Il disegno ha l'origine al centro e il fronte verso +y, come in Pianta.
export const TIPI = {
  armadio: { nome: 'Armadio', w: 180, d: 60, parti: 'Ripiano', n: 4, tinta: 'chiaro' },
  cassettiera: { nome: 'Cassettiera', w: 100, d: 50, parti: 'Cassetto', n: 4, tinta: 'legno' },
  libreria: { nome: 'Libreria', w: 120, d: 35, parti: 'Ripiano', n: 5, tinta: 'legno' },
  scaffale: { nome: 'Scaffale', w: 120, d: 45, parti: 'Ripiano', n: 4, tinta: 'metallo' },
  banco: { nome: 'Banco da lavoro', w: 160, d: 65, parti: 'Cassetto', n: 2, tinta: 'legno' },
  scrivania: { nome: 'Scrivania', w: 130, d: 65, parti: 'Cassetto', n: 3, tinta: 'legno' },
  archivio: { nome: 'Schedario', w: 45, d: 60, parti: 'Cassetto', n: 3, tinta: 'metallo' },
  credenza: { nome: 'Credenza', w: 160, d: 45, parti: 'Anta', n: 3, tinta: 'legno' },
  comodino: { nome: 'Comodino', w: 45, d: 40, parti: 'Cassetto', n: 2, tinta: 'legno' },
  base: { nome: 'Base cucina', w: 60, d: 60, parti: 'Cassetto', n: 3, tinta: 'chiaro' },
  pensile: { nome: 'Pensile', w: 60, d: 35, parti: 'Ripiano', n: 2, tinta: 'chiaro', alto: true },
  frigo: { nome: 'Frigorifero', w: 60, d: 65, parti: 'Ripiano', n: 4, tinta: 'metallo' },
  lavello: { nome: 'Lavello', w: 80, d: 60, parti: 'Anta', n: 1, tinta: 'chiaro' },
  fornelli: { nome: 'Fornelli e forno', w: 60, d: 60, parti: 'Cassetto', n: 1, tinta: 'chiaro' },
  lavabo: { nome: 'Mobile del lavabo', w: 80, d: 48, parti: 'Cassetto', n: 2, tinta: 'chiaro' },
  lavatrice: { nome: 'Lavatrice', w: 60, d: 60, parti: 'Ripiano', n: 1, tinta: 'chiaro' },
  mobiletv: { nome: 'Mobile TV', w: 160, d: 42, parti: 'Anta', n: 3, tinta: 'legno' },
  mensola: { nome: 'Mensola', w: 90, d: 25, parti: 'Ripiano', n: 2, tinta: 'legno', alto: true },
  letto: { nome: 'Letto', w: 165, d: 205, parti: 'Cassettone', n: 2, tinta: 'tessuto' },
  divano: { nome: 'Divano', w: 210, d: 90, parti: 'Vano', n: 1, tinta: 'tessuto' },
  tavolo: { nome: 'Tavolo', w: 150, d: 85, parti: 'Cassetto', n: 1, tinta: 'legno' },
  scatola: { nome: 'Scatola o baule', w: 60, d: 45, parti: 'Scomparto', n: 2, tinta: 'cartone' },
  altro: { nome: 'Altro', w: 60, d: 60, parti: 'Ripiano', n: 2, tinta: 'chiaro' },
};
export const tipo = k => TIPI[k] || TIPI.altro;

/** Mobili di Pianta che possono contenere cose. Gli altri restano come arredo disegnato. */
export const DA_PIANTA = {
  mobileBasso: 'credenza', mobileTV: 'mobiletv', libreria: 'libreria', tavolo: 'tavolo', tavoloTondo: 'tavolo', tavolino: 'tavolo',
  baseCucina: 'base', lavello: 'lavello', fornelli: 'fornelli', pensile: 'pensile', frigo: 'frigo', colonna: 'base', isola: 'base',
  letto2: 'letto', letto1: 'letto', letto120: 'letto', comodino: 'comodino', armadio: 'armadio', armadioPonte: 'armadio',
  cassettiera: 'cassettiera', scrivania: 'scrivania', lavabo: 'lavabo', credenza: 'credenza', mensola: 'mensola', vetrina: 'credenza',
  lavatrice: 'lavatrice', divano3: 'divano', divano2: 'divano', divanoAngolare: 'divano', scatola: 'altro', modello: 'altro', panca: 'altro', pouf: 'scatola',
};
/** Arredi di Pianta che si disegnano soltanto: forma semplice. Le lampade e cio' che sta a soffitto non servono. */
export const SFONDO = {
  tappeto: 'tappeto', sedia: 'sedia', poltrona: 'sedia', sediaUfficio: 'tondo', sgabello: 'tondo', pianta: 'verde', wc: 'sanitario', bidet: 'sanitario',
  doccia: 'doccia', vasca: 'vasca', pianoforte: 'sedia', lavastoviglie: 'sedia', cilindro: 'tondo',
};

const R = (x, y, w, h, r = 2, c = '') => `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" rx="${r}"${c && ` class="${c}"`}/>`;
const L = (x1, y1, x2, y2) => `<path class="riga" d="M${x1} ${y1}L${x2} ${y2}"/>`;
const C = (x, y, r, c = 'dett') => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`;

/** Disegno dall'alto di un mobile (stringa SVG). Solo numeri: nessun testo dell'utente passa di qui. */
export function disegno(k, w, d) {
  const x = -w / 2, y = -d / 2;
  let s = R(x, y, w, d, 3, 'corpo');
  const fronte = n => { let o = L(x, -y - 5, -x, -y - 5); for (let i = 1; i < n; i++) o += L(x + w * i / n, -y - 5, x + w * i / n, -y); for (let i = 0; i < n; i++) o += C(x + w * (i + .5) / n, -y - 2.4, 1.4); return o; };
  const ante = Math.max(1, Math.round(w / 55));
  if (k === 'libreria' || k === 'mensola' || k === 'scaffale') {
    // dorsi dei libri, o scatole sullo scaffale
    const passo = k === 'scaffale' ? 24 : 7; let i = 0;
    for (let p = x + 4; p + passo - 2 <= -x - 3; p += passo, i++) s += R(p, y + 4, passo - 2, d - 8 - (k === 'scaffale' ? 0 : (i * 5) % 9), 1, 'dett' + (i * 7 % 3));
  } else if (k === 'letto') {
    const n = w > 130 ? 2 : 1, pw = (w - 16 - (n - 1) * 8) / n;
    s += R(x + 4, y + 52, w - 8, d - 56, 8, 'coperta');
    for (let i = 0; i < n; i++) s += R(x + 8 + i * (pw + 8), y + 12, pw, 34, 9, 'cuscino');
    s += L(x + 4, y + 74, -x - 4, y + 74);
  } else if (k === 'divano') {
    const n = Math.max(2, Math.round(w / 75)), pw = (w - 32) / n;
    for (let i = 0; i < n; i++) s += R(x + 16 + i * pw + 1, y + 24, pw - 2, d - 28, 6, 'cuscino');
  } else if (k === 'scrivania') s += R(-24, y + 7, 48, 7, 2, 'scuro') + R(-20, 2, 40, 13, 2, 'dett') + C(-x - 15, y + 15, 7) + L(x + 5, -y - 5, -x - 5, -y - 5);
  else if (k === 'banco') s += R(x + 12, y + 8, 26, d - 24, 2, 'scuro') + R(-10, y + 12, 44, 5, 2, 'dett') + R(-4, y + 24, 30, 5, 2, 'dett1') + C(-x - 22, y + 20, 8) + fronte(2);
  else if (k === 'fornelli') s += [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => C(a * w / 4.4, b * d / 4.6 - 3, Math.min(w, d) / 8, 'anello')).join('');
  else if (k === 'lavello' || k === 'lavabo') s += R(-w * .3, -d * .28, w * .6, d * .5, 9, 'acqua') + C(0, y + d * .12, 3, 'scuro');
  else if (k === 'lavatrice') s += C(0, 0, w * .32, 'anello') + C(0, 0, w * .2, 'acqua');
  else if (k === 'scatola') s += L(x, 0, -x, 0) + R(-8, y, 16, d, 0, 'dett');
  else if (k === 'tavolo') s += R(x + 5, y + 5, w - 10, d - 10, 3, 'alone');
  else if (k === 'frigo') s += L(x, -y - 7, -x, -y - 7) + R(-x - 12, -y - 5, 7, 3, 1, 'scuro');
  else s += fronte(k === 'comodino' || k === 'archivio' ? 1 : ante);
  return s;
}
export function disegnoSfondo(k, w, d) {
  const x = -w / 2, y = -d / 2;
  if (k === 'tappeto') return R(x, y, w, d, 3, 'tappeto') + R(x + 8, y + 8, w - 16, d - 16, 2, 'tappeto2');
  if (k === 'verde') return [0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="${-w / 4}" rx="${w / 6}" ry="${w / 3.4}" transform="rotate(${a})" class="foglia"/>`).join('');
  if (k === 'tondo') return C(0, 0, w / 2, 'sfondo');
  if (k === 'sanitario') return R(x, y, w, d * .3, 3, 'ceramica') + `<ellipse cx="0" cy="${d * .14}" rx="${w * .44}" ry="${d * .35}" class="ceramica"/>`;
  if (k === 'doccia') return R(x, y, w, d, 3, 'acqua') + L(x, y, -x, -y) + L(-x, y, x, -y);
  if (k === 'vasca') return R(x, y, w, d, 5, 'ceramica') + R(x + 7, y + 7, w - 14, d - 14, 22, 'acqua');
  return R(x, y, w, d, 5, 'sfondo') + R(x + 3, y, w - 6, 7, 3, 'sfondo');
}
