/* SPDX-License-Identifier: Apache-2.0 */
/**
 * network-sources.js — live external data for the needs-network add-ons (ТЗ-003).
 * Every endpoint comes from the installed CivilCraft 0.16 add-ons' own source files.
 * Host allowlist + timeout keep this a controlled connector, not an arbitrary proxy.
 */

export const ALLOWED_HOSTS = new Set([
  'getcadcraft.com',
  'nominatim.openstreetmap.org',
  'overpass-api.de',
  'overpass.kumi.systems',
  'data.geopf.fr',
  'api-adresse.data.gouv.fr',
  'archive-api.open-meteo.com',
  'api.open-meteo.com',
  's3.amazonaws.com',
  'energyplus-weather.s3.amazonaws.com',
]);

const UA = 'CivilCraft-addon-bridge/0.16 (assistant tools)';
const json = (text) => { try { return JSON.parse(text); } catch { return { text }; } };
const bboxOf = (a) => {
  const b = a.bbox || [2.35, 48.85, 2.36, 48.86];   // west, south, east, north
  return { south: b[1], west: b[0], north: b[3], east: b[2] };
};
const pointOf = (a) => ({
  lat: Number(a.lat ?? 48.8566), lon: Number(a.lon ?? a.lng ?? 2.3522),
});

export const NETWORK_SOURCES = {
  'osm-geocode': {
    title: 'Address search (OpenStreetMap / Nominatim)', licence: 'ODbL, © OpenStreetMap contributors',
    addons: ['site-geocode-osm'],
    build: (a) => ({
      url: a.proxy ? ('https://getcadcraft.com/api/v1/geocode?q=' + encodeURIComponent(a.query || a.address || 'Paris') + '&format=json&limit=5')
        : ('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(a.query || a.address || 'Paris') + '&format=json&limit=5'),
      headers: { Accept: 'application/json', 'User-Agent': UA },
    }),
    parse: (text) => {
      const j = json(text);
      if (j && j.data && j.data.found) return { results: [{ display: j.data.label, lat: Number(j.data.lat), lon: Number(j.data.lon) }], attribution: j.data.attribution };
      return Array.isArray(j) ? { results: j.map((x) => ({ display: x.display_name, lat: Number(x.lat), lon: Number(x.lon) })) } : j;
    },
  },
  'osm-nominatim': {
    title: 'Nominatim direct geocoder', licence: 'ODbL, © OpenStreetMap contributors',
    addons: ['site-geocode-osm'],
    build: (a) => ({ url: 'https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(a.query || a.address || 'Paris') + '&format=json&limit=5', headers: { Accept: 'application/json', 'User-Agent': UA } }),
    parse: (text) => ({ results: (Array.isArray(json(text)) ? json(text) : []).map((x) => ({ display: x.display_name, lat: Number(x.lat), lon: Number(x.lon) })) }),
  },
  'osm-overpass': {
    title: 'Overpass API (OpenStreetMap buildings / roads / water / green)', licence: 'ODbL, © OpenStreetMap contributors',
    addons: ['site-osm-buildings', 'site-osm-roads'],
    build: (a) => {
      const b = bboxOf(a);
      const kind = a.kind || 'building';
      const q = a.query || `[out:json][timeout:25];way["${kind}"](${b.south},${b.west},${b.north},${b.east});out geom 100;`;
      return {
        url: a.endpoint === 'kumi' ? 'https://overpass.kumi.systems/api/interpreter' : 'https://overpass-api.de/api/interpreter',
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
        body: 'data=' + encodeURIComponent(q),
      };
    },
    parse: (text, args = {}) => {
      const j = json(text);
      const total = (j.elements || []).length;
      const limit = Math.min(Number(args.limit) || 20, 100);
      const features = (j.elements || []).slice(0, limit).map((w) => ({
        type: w.type, id: w.id, tags: w.tags || {},
        geometry: Array.isArray(w.geometry) ? w.geometry.map((p) => [p.lon, p.lat]) : null,
      }));
      return { count: total, returned: features.length, features };
    },
  },
  'ban-geocode': {
    title: 'Base Adresse Nationale (France)', licence: 'Licence Ouverte / Etalab',
    addons: ['site-fr-ban'],
    build: (a) => ({ url: 'https://data.geopf.fr/geocodage/search?q=' + encodeURIComponent(a.query || '10 Rue de la Paix Paris') + '&limit=5', headers: { Accept: 'application/json', 'User-Agent': UA } }),
    parse: (text) => {
      const j = json(text);
      return { results: (j.features || []).map((f) => ({ label: f.properties?.label, lon: f.geometry?.coordinates?.[0], lat: f.geometry?.coordinates?.[1] })) };
    },
  },
  'fr-rgealti': {
    title: 'IGN RGE ALTI ground elevation (France)', licence: 'Licence Ouverte / IGN',
    addons: ['site-fr-rgealti'],
    build: (a) => {
      const p = pointOf(a);
      return { url: 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=' + p.lon.toFixed(6) + '&lat=' + p.lat.toFixed(6) + '&resource=ign_rge_alti_wld&zonly=false', headers: { Accept: 'application/json', 'User-Agent': UA } };
    },
    parse: (text) => {
      const j = json(text), e = j.elevations?.[0];
      return { lat: e?.lat, lon: e?.lon, z: e?.z === -99999 ? null : e?.z, accuracy: e?.acc || null };
    },
  },
  'fr-wfs': {
    title: 'IGN Géoplateforme WFS (BD TOPO / PCI / PLU)', licence: 'Licence Ouverte / IGN',
    addons: ['site-fr-bdtopo', 'site-fr-pci', 'site-fr-plu'],
    layers: { bdtopo: 'BDTOPO_V3:batiment', pci: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle', plu: 'wfs_du:zone_urba' },
    build: (a) => {
      const b = bboxOf(a);
      const layer = NETWORK_SOURCES['fr-wfs'].layers[a.layer] || (a.typenames && /^[A-Z0-9_.:-]+:[a-z_]+$/.test(a.typenames) ? a.typenames : 'BDTOPO_V3:batiment');
      const url = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + encodeURIComponent(layer)
        + '&SRSNAME=EPSG%3A4326&COUNT=20&OUTPUTFORMAT=application%2Fjson&BBOX='
        + encodeURIComponent([b.west, b.south, b.east, b.north].join(',') + ',EPSG:4326');
      return { url, headers: { Accept: 'application/json', 'User-Agent': UA } };
    },
    parse: (text) => {
      const j = json(text);
      return { count: j.features?.length || 0, features: (j.features || []).map((f) => ({ id: f.id, properties: f.properties, geometryType: f.geometry?.type })) };
    },
  },
  'elevation': {
    title: 'Open-Meteo Elevation (global DEM, incl. Germany)', licence: 'Copernicus DEM GLO-90, CC BY 4.0',
    addons: ['site-fr-rgealti', 'pointcloud', 'land-records'],
    build: (a) => {
      let lats, lons;
      if (Array.isArray(a.points) && a.points.length) {
        lats = a.points.map((p) => Number(p.lat));
        lons = a.points.map((p) => Number(p.lon ?? p.lng));
      } else if (Array.isArray(a.latitudes) && Array.isArray(a.longitudes)) {
        lats = a.latitudes.map(Number); lons = a.longitudes.map(Number);
      } else {
        const p = pointOf(a); lats = [p.lat]; lons = [p.lon];
      }
      if (!lats.length || lats.length > 100 || lats.length !== lons.length
        || lats.some((v) => !Number.isFinite(v) || Math.abs(v) > 90)
        || lons.some((v) => !Number.isFinite(v) || Math.abs(v) > 180)) {
        throw new Error('Provide 1 to 100 valid {lat, lon} points (or latitudes/longitudes arrays).');
      }
      return { url: 'https://api.open-meteo.com/v1/elevation?latitude=' + lats.join(',') + '&longitude=' + lons.join(','), headers: { Accept: 'application/json', 'User-Agent': UA } };
    },
    parse: (text, args = {}) => {
      const j = json(text);
      const lats = Array.isArray(args.points) ? args.points.map((p) => Number(p.lat)) : (Array.isArray(args.latitudes) ? args.latitudes.map(Number) : [Number(args.lat ?? 48.8566)]);
      const lons = Array.isArray(args.points) ? args.points.map((p) => Number(p.lon ?? p.lng)) : (Array.isArray(args.longitudes) ? args.longitudes.map(Number) : [Number(args.lon ?? 2.3522)]);
      const zs = Array.isArray(j.elevation) ? j.elevation : [];
      return { count: zs.length, points: zs.map((z, i) => ({ lat: lats[i], lon: lons[i], z })) };
    },
  },
  'terrarium': {
    title: 'AWS Terrain Tiles (Terrarium PNG, global DEM)', licence: 'Mapzen / AWS Open Data, ODbL & CC BY-SA',
    addons: ['pointcloud', 'land-records'],
    build: (a) => {
      const z = Math.max(0, Math.min(15, Number(a.z ?? 12)));
      const lat = Number(a.lat ?? 48.1351), lon = Number(a.lon ?? 11.5820);
      const n = 2 ** z;
      const x = Math.floor((lon + 180) / 360 * n);
      const y = Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n);
      return { url: `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, headers: { Accept: 'image/png', 'User-Agent': UA }, binary: true, meta: { z, x, y } };
    },
    parse: (text, args = {}, meta) => ({ ...meta, decoded: false, formula: '(R * 256 + G + B / 256) - 32768', note: 'PNG tile; pass a decodePng option to decode into elevations.' }),
  },
  'open-meteo': {
    title: 'Open-Meteo historical hourly weather', licence: 'CC BY 4.0',
    addons: ['weather'],
    build: (a) => {
      const p = pointOf(a);
      return { url: 'https://archive-api.open-meteo.com/v1/archive?latitude=' + p.lat + '&longitude=' + p.lon
        + '&start_date=' + encodeURIComponent(a.start_date || '2024-01-01') + '&end_date=' + encodeURIComponent(a.end_date || '2024-01-02')
        + '&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m', headers: { Accept: 'application/json', 'User-Agent': UA } };
    },
    parse: (text) => json(text),
  },
};

/** Check URL against the host allowlist before any request. */
export function allowedUrl(url) {
  try { return ALLOWED_HOSTS.has(new URL(url).hostname); } catch { return false; }
}

/** Fetch one live source and return a structured { ok, source, values, licence, ... } result. */
export async function fetchSource(name, args = {}, opts = {}) {
  const src = NETWORK_SOURCES[name];
  if (!src) return { ok: false, status: 'unsupported', reason: `Unknown network source "${name}". Available: ${Object.keys(NETWORK_SOURCES).join(', ')}` };
  let req;
  try { req = src.build(args || {}); }
  catch (err) { return { ok: false, status: 'invalid_arguments', reason: err.message }; }
  if (!allowedUrl(req.url)) return { ok: false, status: 'host-denied', reason: 'Host is not in the allowlist.' };
  const impl = opts.fetchImpl || globalThis.fetch;
  if (typeof impl !== 'function') return { ok: false, status: 'needs-network', reason: 'fetch is unavailable in this runtime.' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 15000);
  try {
    const r = await impl(req.url, { method: req.method || 'GET', headers: req.headers, body: req.body, signal: ctrl.signal });
    if (!r.ok) return { ok: false, status: 'network-error', reason: `HTTP ${r.status} from ${new URL(req.url).hostname}`, httpStatus: r.status };
    const body = req.binary ? await r.arrayBuffer() : await r.text();
    let values;
    if (req.binary && typeof opts.decodePng === 'function' && req.meta) values = opts.decodePng(body, req.meta);
    else values = src.parse(body, args || {}, req.meta);
    return { ok: true, status: 'ok', source: name, title: src.title, licence: src.licence, url: req.url, values };
  } catch (err) {
    return { ok: false, status: 'network-error', reason: err && err.name === 'AbortError' ? 'Request timed out.' : (err?.message || String(err)) };
  } finally {
    clearTimeout(timer);
  }
}
