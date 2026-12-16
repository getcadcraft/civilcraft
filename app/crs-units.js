/* SPDX-License-Identifier: Apache-2.0 */
/**
 * crs-units.js — the units wall of the Coordinate system dialog (FX.1211). A system in the other unit family than the project's is
 * not just refused: for an EMPTY project nothing needs converting, so the dialog offers to change the project's units and set the
 * system in one undo step. A project with drawing data is never relabeled behind the person's back (the Units list only relabels,
 * it does not convert), so there the message names where the units are changed. DOM-free; the Node test drives it.
 *
 *   unitFlip(crs, units) → 'm' | 'ft' | null   the family the project would have to be in when THAT is the only thing wrong
 *   projectIsEmpty(project) → boolean          nothing drawn, imported or entered: changing units moves no number
 *   familyOf(crs) → 'm' | 'ft'
 */
import { crsProblem } from './crs.js';

export const familyOf = (crs) => (crs?.unit === 'm' ? 'm' : 'ft');

/** The unit family the project would need, when the system's only problem is the unit family (else null). */
export function unitFlip(crs, units) {
  if (!crs) return null;
  const want = familyOf(crs);
  if (want === (units === 'm' ? 'm' : 'ft')) return null;
  return crsProblem(crs, want) === null ? want : null;
}

const NOT_CONTENT = new Set(['name', 'units', 'seq', 'crs', 'display', 'surface', 'gis', 'shell']);
/** True when the project holds no points, drawing objects, GIS layers or entered data. */
export function projectIsEmpty(project) {
  const s = project.state;
  if ((project.points?.length ?? 0) > 0) return false;
  const sf = s.surface || {};
  if ((sf.breaklines || []).length || (sf.boundary || []).length || sf.tin) return false;
  if ((s.gis?.layers || []).length || (s.gis?.maps || []).length) return false;
  for (const [k, v] of Object.entries(s)) {
    if (NOT_CONTENT.has(k) || v == null) continue;
    if (Array.isArray(v)) { if (v.length) return false; continue; }
    if (typeof v === 'object') {
      if (k === 'utilities') { if ((v.runs || []).length || (v.nodes || []).length) return false; continue; }
      if (k === 'network') return false;
      if (Object.values(v).some((x) => (Array.isArray(x) ? x.length > 0 : false))) return false;
    }
  }
  return true;
}
