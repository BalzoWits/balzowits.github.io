// Foto: data e posizione dall'EXIF, poi ridotta a JPEG. Il ricalcolo toglie tutti i dati nascosti della foto.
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

export async function prepara(file) {
  const [{ img, url }, exif, gps] = await Promise.all([
    carica(file),
    exifr.parse(file, { exif: true, gps: false }).catch(() => null),
    exifr.gps(file).catch(() => null),
  ]);
  const W = img.naturalWidth, H = img.naturalHeight, q = Math.min(W, H);
  const riduci = (lato, qualita, massimo) => {
    for (;;) {
      const k = Math.min(1, lato / Math.max(W, H));
      const s = disegna(img, Math.round(W * k), Math.round(H * k), 0, 0, W, H).toDataURL('image/jpeg', qualita);
      if (s.length <= massimo) return s;
      if (qualita > .75) qualita -= .06; else lato *= .85;
    }
  };
  const foto = riduci(1400, .82, 600000);
  const grande = Math.max(W, H) > 1400 ? riduci(2560, .9, 2500000) : null;
  const mini = disegna(img, 240, 240, (W - q) / 2, (H - q) / 2, q, q).toDataURL('image/jpeg', .7);
  URL.revokeObjectURL(url);
  const d = exif?.DateTimeOriginal || exif?.CreateDate;
  const data = d instanceof Date && !isNaN(d) && +d <= Date.now() ? +d : null;
  const punto = gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude) && (gps.latitude || gps.longitude) ? { lat: gps.latitude, lng: gps.longitude } : null;
  return { foto, mini, grande, data, punto };
}
