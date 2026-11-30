/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * Base Adresse Nationale through the IGN Géoplateforme geocoding service (FX.368, civilcraft#3). https://data.geopf.fr/geocodage/search?q=…&limit=1 answers a GeoJSON
 * FeatureCollection (features[0].geometry.coordinates = [lon, lat], properties.label). No key; 50 requests a second per address (cartes.gouv.fr/cgu, Annexe 3).
 * Licence Ouverte 2.0 (data.gouv.fr dataset "Base Adresse Nationale", licence lov2): credit the source. The old api-adresse.data.gouv.fr is retired (end of January 2026).
 */
export const SOURCE = {
  id: 'fr-ban', name: 'Base Adresse Nationale (Géoplateforme)', licence: 'Base Adresse Nationale (BAN), IGN – Licence Ouverte 2.0 – adresse.data.gouv.fr', where: 'https://adresse.data.gouv.fr', kinds: ['point'], needs: 'address',
  request: ({ address }) => ({ url: 'https://data.geopf.fr/geocodage/search?q=' + encodeURIComponent(String(address).trim().slice(0, 200)) + '&limit=1', headers: { Accept: 'application/json' } }),
  parse(text) {
    const j = JSON.parse(text);
    if (!j || j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('bad answer');
    if (!j.features.length) return { info: [{ key: 'nomatch' }] };
    const f = j.features[0], c = f.geometry && f.geometry.type === 'Point' ? f.geometry.coordinates : null;
    const lon = Number(c && c[0]), lat = Number(c && c[1]);
    if (!c || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('bad point');
    return { point: { lat, lon, label: String((f.properties && f.properties.label) || '').slice(0, 200) } };
  },
};
