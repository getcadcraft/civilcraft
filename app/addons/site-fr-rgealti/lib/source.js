/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data and request text for one open-data service; no sentence a person reads. */
/**
 * IGN RGE ALTI through the Géoplateforme altimetry service (FX.368, civilcraft#3): one point, metres. Endpoint, parameters and the -99999 "no data" value as in
 * cartes.gouv.fr › Calcul altimétrique; resource ign_rge_alti_wld ("RGE Alti - France entière") is listed at data.geopf.fr/altimetrie/1.0/resources. No key; 5 requests a second per address.
 * Licence Ouverte / Open Licence (record IGNF_RGE-ALTI): credit the source.
 */
export const SOURCE = {
  id: 'fr-rgealti', name: 'RGE ALTI ground elevation (IGN)', licence: 'IGN, RGE ALTI – Licence Ouverte / Open License (Etalab) – cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_RGE-ALTI', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_RGE-ALTI', kinds: ['elevation'], needs: 'point',
  request: ({ lat, lon }) => ({ url: 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=' + lon.toFixed(6) + '&lat=' + lat.toFixed(6) + '&resource=ign_rge_alti_wld&zonly=false' }),
  parse(text) {
    const j = JSON.parse(text), e = j && Array.isArray(j.elevations) ? j.elevations[0] : null;
    if (!e) throw new Error('bad answer');
    const v = Number(e.z);
    if (!Number.isFinite(v)) throw new Error('bad value');
    if (v <= -99998) return { info: [{ key: 'noelev' }] };   // -99999 = outside the data
    return { info: [{ key: 'elevation', value: Math.round(v * 100) / 100 }] };
  },
};
