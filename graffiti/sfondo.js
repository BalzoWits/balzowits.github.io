// Sfondo della mappa: disegnato da MapLibre con i dati di OpenFreeMap (gratuito, senza chiave), colori nostri in stile Google Maps.
// Gli zoom qui sono quelli di MapLibre: uno in meno di quelli di Leaflet.
const CHIARO = { terra: '#f7f6f2', citta: '#eceae6', verde: '#bfe8c0', bosco: '#a9dcb0', campi: '#eaf3dc', sabbia: '#f6ecc9', acqua: '#8fd3ef', scritteAcqua: '#2a7fa3', casa: '#e2dfd9', bordoCasa: '#d0ccc4', industria: '#e6e4ea', scuola: '#f3ead6', ospedale: '#fbe3e3',
  via: '#c9d0d9', strada: '#b3bdc9', grande: '#98a6b7', autostrada: '#7f93ab', bordo: '#ffffff', sentiero: '#b9b3a6', ferrovia: '#a4a4a8', testo: '#4a5058', paese: '#25282d', alone: '#ffffff', scritteVerde: '#2f7a3f', confine: '#a9a9b0' };
const SCURO = { terra: '#1f262e', citta: '#262d36', verde: '#234536', bosco: '#1f4031', campi: '#26342f', sabbia: '#3b3a2e', acqua: '#17526e', scritteAcqua: '#8fd0ea', casa: '#303842', bordoCasa: '#3b4450', industria: '#2a303b', scuola: '#33332f', ospedale: '#3b2d32',
  via: '#46505c', strada: '#56626f', grande: '#697888', autostrada: '#8193a7', bordo: '#1b2129', sentiero: '#4d5148', ferrovia: '#5d636c', testo: '#c3cad2', paese: '#f0f2f4', alone: '#1b2129', scritteVerde: '#8fd0a0', confine: '#6d7480' };

const fra = (...v) => ['interpolate', ['exponential', 1.5], ['zoom'], ...v];
const una = (campo, ...v) => ['in', ['get', campo], ['literal', v]];
const NOME = ['coalesce', ['get', 'name:it'], ['get', 'name'], ''];

export function stile(scuro) {
  const c = scuro ? SCURO : CHIARO;
  const area = (id, sl, filter, colore, extra = {}) => ({ id, type: 'fill', source: 'm', 'source-layer': sl, ...(filter && { filter }), paint: { 'fill-color': colore }, ...extra });
  const linea = (id, sl, filter, colore, larga, extra = {}, paint = {}) => ({ id, type: 'line', source: 'm', 'source-layer': sl, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colore, 'line-width': larga, ...paint }, ...extra });
  const scritta = (id, sl, filter, colore, corpo, extra = {}, layout = {}) => ({ id, type: 'symbol', source: 'm', 'source-layer': sl, filter, layout: { 'text-field': NOME, 'text-font': ['Noto Sans Regular'], 'text-size': corpo, 'text-max-width': 8, ...layout }, paint: { 'text-color': colore, 'text-halo-color': c.alone, 'text-halo-width': 1.5 }, ...extra });
  // ogni strada ha un bordo chiaro sotto; prima tutti i bordi, poi tutte le strade, così gli incroci restano puliti
  const STRADE = [
    ['via', ['minor', 'service', 'track', 'busway', 'raceway'], c.via, 12, [12, .6, 14, 2, 17, 11, 20, 46]],
    ['strada', ['secondary', 'tertiary'], c.strada, 9, [9, .6, 13, 2.6, 17, 16, 20, 62]],
    ['grande', ['primary', 'trunk'], c.grande, 6, [6, .6, 12, 2.6, 17, 18, 20, 70]],
    ['autostrada', ['motorway'], c.autostrada, 4, [4, .6, 10, 2.2, 14, 6, 17, 20, 20, 74]],
  ];
  const tipo = k => ['all', una('class', ...k), ['!=', ['get', 'brunnel'], 'tunnel'], ['==', ['geometry-type'], 'LineString']];
  return {
    version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { m: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'terra', type: 'background', paint: { 'background-color': c.terra } },
      area('campi', 'landcover', una('class', 'farmland'), c.campi),
      area('citta', 'landuse', una('class', 'residential', 'suburb', 'neighbourhood', 'quarter', 'commercial', 'retail'), c.citta),
      area('industria', 'landuse', una('class', 'industrial', 'railway', 'bus_station', 'garages'), c.industria),
      area('scuola', 'landuse', una('class', 'school', 'university', 'college', 'kindergarten', 'library'), c.scuola),
      area('ospedale', 'landuse', una('class', 'hospital'), c.ospedale),
      area('prati', 'landcover', una('class', 'grass'), c.verde),
      area('bosco', 'landcover', una('class', 'wood'), c.bosco),
      area('sabbia', 'landcover', una('class', 'sand'), c.sabbia),
      area('parchi', 'park', null, c.verde, { minzoom: 10 }),
      area('sport', 'landuse', una('class', 'pitch', 'stadium', 'playground', 'track', 'cemetery', 'zoo', 'theme_park'), c.verde),
      linea('fiumiciattoli', 'waterway', ['!=', ['get', 'brunnel'], 'tunnel'], c.acqua, fra(9, .8, 14, 2.5, 18, 9)),
      area('acqua', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], c.acqua),
      area('piazze', 'transportation', ['all', una('class', 'path', 'minor', 'service', 'pier'), ['==', ['geometry-type'], 'Polygon']], c.sabbia, { minzoom: 13 }),
      area('case', 'building', null, c.casa, { minzoom: 13, paint: { 'fill-color': c.casa, 'fill-outline-color': c.bordoCasa, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } }),
      linea('gallerie', 'transportation', ['all', una('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'), ['==', ['get', 'brunnel'], 'tunnel']], c.via, fra(8, .6, 14, 3, 18, 16), { layout: {} }, { 'line-dasharray': [1.5, 1] }),
      linea('sentieri', 'transportation', ['all', una('class', 'path'), ['==', ['geometry-type'], 'LineString']], c.sentiero, fra(14, .8, 18, 3), { minzoom: 14, layout: {} }, { 'line-dasharray': [2.5, 1.5] }),
      ...STRADE.map(([id, k, , z, l]) => linea(`${id}-bordo`, 'transportation', tipo(k), c.bordo, fra(...l.map((v, i) => i % 2 ? v * 1.1 + 1.4 : v)), { minzoom: z })),
      ...STRADE.map(([id, k, col, z, l]) => linea(id, 'transportation', tipo(k), col, fra(...l), { minzoom: z })),
      linea('ferrovia', 'transportation', una('class', 'rail', 'transit'), c.ferrovia, fra(9, .6, 14, 1.4, 18, 3.5), { minzoom: 9 }),
      linea('traversine', 'transportation', una('class', 'rail'), c.ferrovia, fra(14, 4, 18, 10), { minzoom: 14, layout: {} }, { 'line-dasharray': [.15, 2] }),
      linea('confini', 'boundary', ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], c.confine, fra(3, .6, 10, 1.6), { layout: {} }, { 'line-dasharray': [4, 2] }),
      scritta('n-fiumi', 'waterway', ['has', 'name'], c.scritteAcqua, 12, { minzoom: 12 }, { 'symbol-placement': 'line', 'text-font': ['Noto Sans Italic'], 'text-max-width': 99 }),
      scritta('n-acque', 'water_name', ['has', 'name'], c.scritteAcqua, 13, {}, { 'text-font': ['Noto Sans Italic'] }),
      scritta('n-civici', 'housenumber', ['has', 'housenumber'], c.testo, 11, { minzoom: 17.5 }, { 'text-field': ['get', 'housenumber'] }),
      scritta('n-vie', 'transportation_name', una('class', 'minor', 'service', 'path', 'track'), c.testo, fra(14, 11, 18, 15), { minzoom: 14 }, { 'symbol-placement': 'line', 'text-max-width': 99 }),
      scritta('n-strade', 'transportation_name', una('class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary'), c.testo, fra(12, 11, 18, 16), { minzoom: 12 }, { 'symbol-placement': 'line', 'text-max-width': 99 }),
      scritta('n-luoghi', 'poi', ['all', ['has', 'name'], ['<=', ['get', 'rank'], 14], una('class', 'railway', 'school', 'college', 'hospital', 'museum', 'stadium', 'theatre', 'castle', 'library', 'bus', 'town_hall', 'art_gallery', 'cinema', 'attraction')], c.testo, 12, { minzoom: 15 }),
      scritta('n-parchi', 'poi', ['all', ['has', 'name'], una('class', 'park', 'garden', 'cemetery', 'pitch', 'golf')], c.scritteVerde, 12, { minzoom: 14 }),
      scritta('n-quartieri', 'place', una('class', 'suburb', 'quarter', 'neighbourhood', 'hamlet', 'isolated_dwelling'), c.testo, fra(11, 11, 16, 15), { minzoom: 11, maxzoom: 17 }),
      scritta('n-paesi', 'place', una('class', 'village', 'town'), c.paese, fra(8, 11, 14, 18), { minzoom: 8, maxzoom: 17 }, { 'symbol-sort-key': ['get', 'rank'] }),
      scritta('n-citta', 'place', una('class', 'city'), c.paese, fra(4, 12, 12, 24), { minzoom: 4, maxzoom: 16 }, { 'text-font': ['Noto Sans Bold'], 'symbol-sort-key': ['get', 'rank'] }),
      scritta('n-stati', 'place', ['all', una('class', 'country'), ['!', una('iso_a2', 'SM', 'VA')]], c.paese, fra(2, 12, 6, 20), { maxzoom: 7 }, { 'text-font': ['Noto Sans Bold'] }),
    ],
  };
}

const script = src => new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: no })));
/** Mette lo sfondo; se il telefono non regge il disegno 3D o i dati non arrivano, usa le immagini di OpenStreetMap. */
export async function metti(mappa, L) {
  const riserva = () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, className: 'riserva', attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(mappa);
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('senza WebGL');
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'lib/maplibre-gl.css' }));
    await script('lib/maplibre-gl.js'); await script('lib/leaflet-maplibre-gl.js');
    const buio = matchMedia('(prefers-color-scheme:dark)');
    const s = L.maplibreGL({ style: stile(buio.matches), interactive: false, attributionControl: false }).addTo(mappa);
    const firma = '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    mappa.attributionControl.addAttribution(firma);
    const g = s.getMaplibreMap(); let partita = false;
    g.on('sourcedata', e => { if (e.isSourceLoaded) partita = true; });
    g.on('error', () => { if (!partita) { partita = true; setTimeout(() => { s.remove(); mappa.attributionControl.removeAttribution(firma); riserva(); }); } });
    buio.addEventListener('change', () => g.setStyle(stile(buio.matches)));
  } catch { riserva(); }
}
