/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: registry data (service address, layer ids, credit lines); the dialog words the buttons through lang/en.json. */
/**
 * map-presets-fr.js — one-click map layers from the IGN Géoplateforme (FX.368, civilcraft#3 part 3), the DOM-free half. No fetching, no key:
 * https://data.geopf.fr/wmts serves tiles in web Mercator ("PM" tile matrices, 256 px, level 0 = the world) to anyone (cartes.gouv.fr/cgu: WMTS
 * "no limit"; every dataset below is Licence Ouverte / Open Licence, read in its record at data.geopf.fr/csw on 2026-11-26).
 *
 * Each preset is the record gis-map-ui.js adds to state.gis.maps. The grid stops at the deepest level the service serves for that layer
 * (the service's own GetCapabilities: its TileMatrixSet and limits), so zooming in past it stretches the last level instead of asking for tiles that answer 404.
 * `credit` is the Licence Ouverte paternity line (source + a link to the information; the date of last update is on the dataset page the link names).
 *
 *   IGN_LAYERS · ignGrid(min, max) → grid · ignRecord(preset) → flat wmts record fields (no id, no crs: the dialog adds web Mercator)
 */
import { HALF_MERC, gridJson } from './basemap.js';

export const IGN_WMTS = 'https://data.geopf.fr/wmts';
const LO = 'Licence Ouverte / Open Licence (Etalab)';

export const IGN_LAYERS = [
  { id: 'ortho', key: 'mapl.ign.ortho', layer: 'ORTHOIMAGERY.ORTHOPHOTOS', set: 'PM_0_19', min: 0, max: 19, format: 'image/jpeg', style: 'normal',
    credit: 'Source : IGN, BD ORTHO – ' + LO + ' – https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO' },
  { id: 'plan', key: 'mapl.ign.plan', layer: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', set: 'PM_0_19', min: 0, max: 19, format: 'image/png', style: 'normal',
    credit: 'Source : IGN, Plan IGN – ' + LO + ' – https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PLAN-IGN', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PLAN-IGN' },
  { id: 'cadastre', key: 'mapl.ign.cadastre', layer: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS', set: 'PM_0_19', min: 0, max: 19, format: 'image/png', style: 'normal',
    credit: 'Source : IGN, Parcellaire Express (PCI) – ' + LO + ' – https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PARCELLAIRE-EXPRESS-PCI', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_PARCELLAIRE-EXPRESS-PCI' },
  { id: 'contours', key: 'mapl.ign.contours', layer: 'ELEVATION.CONTOUR.LINE', set: 'PM_6_18', min: 6, max: 18, format: 'image/png', style: 'normal',
    credit: 'Source : IGN, Courbes de niveau – ' + LO + ' – https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_COURBES-DE-NIVEAU', where: 'https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_COURBES-DE-NIVEAU' },
];

/** The "PM" tile matrices from `min` to `max`: web Mercator, origin top-left, 256 px, 2^z tiles a side; matrix ids are the level numbers. */
export function ignGrid(min, max) {
  const matrices = [];
  for (let z = min; z <= max; z++) matrices.push({ id: String(z), res: (2 * HALF_MERC) / 256 / 2 ** z, tw: 256, th: 256, mw: 2 ** z, mh: 2 ** z });
  return { code: 3857, origin: [-HALF_MERC, HALF_MERC], matrices };
}

/** Flat fields of a wmts map record for a preset (`name` is the words the dialog gives it). */
export function ignRecord(p, name) {
  return { kind: 'wmts', name, url: IGN_WMTS, layer: p.layer, style: p.style, format: p.format, set: p.set, grid: gridJson(ignGrid(p.min, p.max)), attribution: p.credit };
}
