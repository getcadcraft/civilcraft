/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * Géoportail de l'Urbanisme zones, layer wfs_du:zone_urba on the Géoplateforme WFS (FX.368, civilcraft#3). GeoJSON out; properties read live 2026-11-26: libelle (zone code), libelong,
 * typezone (U, AU, A, N), destdomi, urlfic, idurba, gpu_timestamp. No key; WFS 30 requests a second per address. Licence Ouverte: the GPU terms (geoportail-urbanisme.gouv.fr/cgu, section 3)
 * put the urban-planning data under it; credit the source.
 */
const BBOX = ({ lat, lon, radius = 150 }) => {
  const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(6)).join(',') + ',EPSG:4326';   // lon,lat order with the short EPSG:4326 name: checked live 2026-11-26
};
const wfs = (typeName, count, p) => 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + encodeURIComponent(typeName) + '&OUTPUTFORMAT=application%2Fjson&SRSNAME=EPSG%3A4326&COUNT=' + count + '&BBOX=' + encodeURIComponent(BBOX(p));
const collection = (text) => { const j = JSON.parse(text); if (!j || j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('not geojson'); };

export const SOURCE = {
  id: 'fr-plu', name: 'PLU zoning (Géoportail de l\'Urbanisme)', licence: 'Géoportail de l\'Urbanisme (IGN et autorités compétentes) – Licence Ouverte – geoportail-urbanisme.gouv.fr', where: 'https://www.geoportail-urbanisme.gouv.fr', kinds: ['zoning'], needs: 'point',
  request: (p) => ({ url: wfs('wfs_du:zone_urba', 60, p) }),
  parse(text) { collection(text); return { geojson: text, kind: 'zoning', name: 'PLU zoning' }; },
};
