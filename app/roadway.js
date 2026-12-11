/* SPDX-License-Identifier: Apache-2.0 */
/**
 * roadway.js — is this alignment a roadway? (0.13 FX.846, s-2488). No DOM.
 *   isRoadway(a) → boolean
 * Alignments are not all roads: walls, ditches, general baselines for grading and utilities. `a.roadway` (optional boolean, saved with the
 * project) is the person's choice. An alignment with no choice recorded (every older file, every new alignment) is a roadway when it
 * already carries road design: a design speed or class, a national standard, or an enabled corridor (its road cross-section, templates
 * by station, or more corridors); so nothing changes for existing projects. A railway keeps its own block; the roadway switch is not
 * about it. Only the standards and design speed controls (and the standard's findings in Problems) depend on this.
 */
export function isRoadway(a) {
  if (!a) return false;
  if (a.roadway === true) return true;
  if (a.roadway === false) return false;
  const d = a.design;
  if (d && ((typeof d.speed === 'number' && Number.isFinite(d.speed)) || (typeof d.cls === 'string' && d.cls.trim()))) return true;
  if (a.roadStd) return true;
  const c = a.corridor;
  if (c && (c.on === true || (Array.isArray(c.regions) && c.regions.length) || c.parts)) return true;
  if (Array.isArray(a.corridors) && a.corridors.length) return true;
  return false;
}
