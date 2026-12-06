/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * IGN Parcellaire Express (PCI), layer CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle on the Géoplateforme WFS (FX.368, civilcraft#3). GeoJSON out; properties read live 2026-11-26:
 * idu, section, numero, contenance (m²), nom_com, code_insee. No key; WFS 30 requests a second per address. Licence Ouverte / Open Licence (record IGNF_PARCELLAIRE-EXPRESS-PCI): credit the source.
 */
const BBOX = ({ lat, lon, radius = 150 }) => {
  const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(6)).join(',') + ',EPSG:4326';   // lon,lat order with the short EPSG:4326 name: checked live 2026-11-26
};
const wfs = (typeName, count, p) => 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + encodeURIComponent(typeName) + '&OUTPUTFORMAT=application%2Fjson&SRSNAME=EPSG%3A4326&COUNT=' + count + '&BBOX=' + encodeURIComponent(BBOX(p));
const collection = (text) => { const j = JSON.parse(text); if (!j || j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('not geojson'); };

export const SOURCE = {
  id: 'fr-pci', name: 'Parcellaire Express (PCI) parcels (IGN)', licence: 'IGN, Parcellaire Express (PCI) – License Ouverte / Open License (Etalab) – cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PARCELLAIRE-EXPRESS-PCI', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PARCELLAIRE-EXPRESS-PCI', kinds: ['parcels'], needs: 'point',
  request: (p) => ({ url: wfs('CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle', 300, p) }),
  parse(text) { collection(text); return { geojson: text, kind: 'parcels', name: 'PCI parcels' }; },
};
