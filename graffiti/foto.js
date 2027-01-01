// Foto: data e posizione dall'EXIF, poi tre JPEG: mini 240 px, foto 1400 px, grande a dimensione piena con compressione leggera. Il ricalcolo toglie tutti i dati nascosti della foto.
import exifr from './lib/exifr.js';

const carica = file => new Promise((ok, no) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => ok({ img, url });
  img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Questa foto non si apre. Prova con un JPG o un PNG.')); };
  img.src = url;
});
function disegna(img, w, h, sx, sy, sw, sh) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}

/** Data e punto scritti nella foto, se ci sono. */
async function nascosti(file) {
  const [exif, gps] = await Promise.all([exifr.parse(file, { exif: true, gps: false }).catch(() => null), exifr.gps(file).catch(() => null)]);
  const d = exif?.DateTimeOriginal || exif?.CreateDate;
  return {
    data: d instanceof Date && !isNaN(d) && +d <= Date.now() ? +d : null,
    punto: gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude) && (gps.latitude || gps.longitude) ? { lat: gps.latitude, lng: gps.longitude } : null,
  };
}
/** Solo miniatura, data e punto: per l'elenco di più foto, che si preparano una alla volta al momento di caricarle. */
export async function anteprima(file) {
  const [{ img, url }, n] = await Promise.all([carica(file), nascosti(file)]), W = img.naturalWidth, H = img.naturalHeight, q = Math.min(W, H);
  const tela = disegna(img, 160, 160, (W - q) / 2, (H - q) / 2, q, q); URL.revokeObjectURL(url);
  return { tela, ...n };
}
export async function prepara(file) {
  const [{ img, url }, n] = await Promise.all([carica(file), nascosti(file)]);
  const W = img.naturalWidth, H = img.naturalHeight, q = Math.min(W, H);
  const jpeg = (c, qualita) => new Promise((ok, no) => c.toBlob(b => { c.width = c.height = 0; b ? ok(b) : no(new Error('Non riesco a preparare questa foto: forse è troppo grande.')); }, 'image/jpeg', qualita));
  const scala = (k, qualita) => jpeg(disegna(img, Math.round(W * k), Math.round(H * k), 0, 0, W, H), qualita);
  // tutti i pixel, fino a 16 megapixel (il massimo che regge l'iPhone); la qualità scende solo se il file è enorme
  let grande;
  for (const qualita of [.85, .78, .7, .55]) { grande = await scala(Math.min(1, Math.sqrt(16e6 / (W * H))), qualita); if (grande.size < 5e6) break; }
  if (grande.size > 8e6) throw new Error('Questa foto è troppo pesante. Provane una più piccola.');
  const foto = await scala(Math.min(1, 1400 / Math.max(W, H)), .82);
  const mini = await jpeg(disegna(img, 240, 240, (W - q) / 2, (H - q) / 2, q, q), .7);
  URL.revokeObjectURL(url);
  return { foto, mini, grande, ...n };
}
