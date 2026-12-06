/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tables.js — EXAMPLE hose types, end fittings, tube sizes and tube materials for the Fluid power 3D add-on (FX.766).
 * Every row here is a generic example value, NOT any maker's data, and says so (`example: true`, `source`). The person edits or replaces
 * the tables; the host keeps edited copies in add-on storage and copies the rows it used into the model. SI-ish: lengths mm, pressure Pa.
 * Hose classes and tube practice are "not checked against the standard" (SAE J517 / ISO 18752 for hose, SAE J1273 for assemblies).
 */
export const EXAMPLE_NOTE = 'Example values, not any maker\'s data. Not checked against the standard.';

const dashId = (dash) => (dash * 25.4) / 16;                // dash n = n/16 inch inside diameter (nominal)
const row = (dash, od, mbr, rated) => ({ dash, id: Math.round(dashId(dash) * 10) / 10, od, mbr, rated });

// i18n-ignore-start: stored catalog names and thread text; the panel shows each name through fp3d.name.<id> and falls back to the stored English
export const HOSE_TYPES = [
  { id: 'ex-braid2', name: 'Example 2-wire braid', example: true, source: EXAMPLE_NOTE, sizes: [row(4, 14.5, 100, 40e6), row(6, 18.0, 130, 35e6), row(8, 22.0, 180, 28e6), row(12, 29.0, 240, 21e6), row(16, 38.0, 300, 17.5e6)] },
  { id: 'ex-textile', name: 'Example textile low pressure', example: true, source: EXAMPLE_NOTE, sizes: [row(4, 12.5, 65, 2.5e6), row(6, 16.0, 90, 2.2e6), row(8, 19.5, 115, 2.0e6), row(12, 27.0, 160, 1.6e6)] },
  { id: 'ex-thermo', name: 'Example thermoplastic', example: true, source: EXAMPLE_NOTE, sizes: [row(4, 11.0, 50, 28e6), row(6, 14.5, 70, 24e6), row(8, 18.0, 100, 20e6)] },
];

/** kind: straight | 45 | 90 | banjo. cutoff = length of the fitting beyond the hose end (mm); drop = offset of the port face from the hose axis (mm). thread = text only. */
export const FITTINGS = [
  { id: 'ex-straight', name: 'Example straight', kind: 'straight', cutoff: 20, drop: 0, angle: 0, thread: 'example thread', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-45', name: 'Example 45 degree elbow', kind: '45', cutoff: 28, drop: 12, angle: 45, thread: 'example thread', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-90', name: 'Example 90 degree elbow', kind: '90', cutoff: 38, drop: 30, angle: 90, thread: 'example thread', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-banjo', name: 'Example banjo', kind: 'banjo', cutoff: 22, drop: 14, angle: 90, thread: 'example thread', example: true, source: EXAMPLE_NOTE },
];

/** Tube sizes: OD and wall in mm, clr = centre line bend radii on offer (mm). Springback is NOT here: only a value the person enters. */
export const TUBE_SIZES = [
  { od: 6, wall: 1.0, clr: [12, 18] }, { od: 8, wall: 1.0, clr: [16, 24] }, { od: 10, wall: 1.5, clr: [20, 30] }, { od: 12, wall: 1.5, clr: [24, 36] },
  { od: 16, wall: 2.0, clr: [32, 48] }, { od: 20, wall: 2.0, clr: [40, 60] }, { od: 25, wall: 2.5, clr: [50, 75] }, { od: 30, wall: 3.0, clr: [60, 90] }, { od: 38, wall: 3.0, clr: [76, 114] },
].map((t) => ({ ...t, example: true, source: EXAMPLE_NOTE }));

export const TUBE_MATERIALS = [
  { id: 'ex-steel', name: 'Example carbon steel', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-stainless', name: 'Example stainless steel', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-copper', name: 'Example copper', example: true, source: EXAMPLE_NOTE },
  { id: 'ex-aluminium', name: 'Example aluminum', example: true, source: EXAMPLE_NOTE },
];

// i18n-ignore-end
export const defaultTables = () => JSON.parse(JSON.stringify({ hoseTypes: HOSE_TYPES, fittings: FITTINGS, tubeSizes: TUBE_SIZES, tubeMaterials: TUBE_MATERIALS }));

/** { type, size } for a hose type id and dash, or null. */
export function hoseSize(tables, typeId, dash) {
  const t = (tables.hoseTypes || HOSE_TYPES).find((x) => x.id === typeId);
  if (!t) return null;
  const s = t.sizes.find((x) => x.dash === dash);
  return s ? { type: t, size: s } : null;
}
export const fittingById = (tables, id) => (tables.fittings || FITTINGS).find((x) => x.id === id) || null;
