/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * IGN BD TOPO buildings, layer BDTOPO_V3:batiment on the Géoplateforme WFS (FX.368, civilcraft#3). GeoJSON out; properties read live 2026-11-26: hauteur (m), nombre_d_etages,
 * usage_1, nature, date_modification. No key; WFS 30 requests a second per address. Licence Ouverte / Open Licence (record IGNF_BD-TOPO): credit the source.
 */
const BBOX = ({ lat, lon, radius = 150 }) => {
  const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(6)).join(',') + ',EPSG:4326';   // lon,lat order with the short EPSG:4326 name: checked live 2026-11-26
};
const wfs = (typeName, count, p) => 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + encodeURIComponent(typeName) + '&OUTPUTFORMAT=application%2Fjson&SRSNAME=EPSG%3A4326&COUNT=' + count + '&BBOX=' + encodeURIComponent(BBOX(p));
const collection = (text) => { const j = JSON.parse(text); if (!j || j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('not geojson'); };

export const SOURCE = {
  id: 'fr-bdtopo', name: 'BD TOPO buildings (IGN)', licence: 'IGN, BD TOPO – Licence Ouverte / Open Licence (Etalab) – cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-TOPO', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-TOPO', kinds: ['buildings'], needs: 'point',
  request: (p) => ({ url: wfs('BDTOPO_V3:batiment', 400, p) }),
  parse(text) { collection(text); return { geojson: text, kind: 'buildings', name: 'BD TOPO buildings' }; },
};
