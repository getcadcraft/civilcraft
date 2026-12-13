/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cuts.js — a job of several cuts (MW.506, lib/carve). DOM-free, no dependency.
 *
 * A cut = { name, kind: 'vcarve' | 'engrave' | 'texture', shapes, settings } where `shapes` says which drawing shapes it cuts:
 *   'all' | 'layer:<name>' | 'ids:<n,n,…>'   (a text of at most 80 characters, so it travels in a kept record)
 * and `settings` holds the numbers of that kind (CUT_KEYS: angle, depth, bit …). The list is kept in the drawing like a relief is (kept.js): one record per
 * cut, on that cut's toolpath lines, with { cutJob, cutOrder, cutKind, cutShapes } among its settings, so a reloaded drawing gives the list back in order.
 */
import { packSettings, makeRecord } from './kept.js';

export const CUT_KINDS = ['vcarve', 'engrave', 'texture'];
export const CUT_MAX = 12;
export const CUT_KEYS = ['angle', 'maxDepth', 'clear', 'clearDia', 'clearStep', 'ridgeTol', 'engDepth', 'engPass', 'engTool', 'relDia',
  'txPattern', 'txTool', 'txDia', 'txVAngle', 'txDepth', 'txSpacing', 'txAngle', 'txIrr', 'txSeed', 'txCenter', 'txCx', 'txCy'];
const str = (v, n) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);

/** The shape spec (text of a cut) cleaned, or 'all'. */
export function cleanShapes(s) {
  const v = typeof s === 'string' ? s : '';
  if (/^layer:.{1,74}$/.test(v)) return str(v, 80);
  if (/^ids:\d+(,\d+)*$/.test(v) && v.length <= 80) return v;
  return 'all';
}
/** A selection (ids) → 'ids:…', or null when it does not fit in a kept record (use a layer then). */
export function idsSpec(ids) {
  const l = [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (!l.length) return null;
  const s = 'ids:' + l.join(',');
  return s.length <= 80 ? s : null;
}
/** What shape the host should be asked for: { ids } | { layers: Set } | {} */
export function shapeQuery(spec) {
  const s = cleanShapes(spec);
  if (s.startsWith('ids:')) return { ids: s.slice(4).split(',').map(Number) };
  if (s.startsWith('layer:')) return { layers: new Set([s.slice(6)]) };
  return {};
}
/** A new cut from the panel's settings (S has mode and the CUT_KEYS). */
export function newCut(S, name, shapes) {
  return { name: str(name, 80), kind: CUT_KINDS.includes(S.mode) ? S.mode : 'vcarve', shapes: cleanShapes(shapes), settings: packSettings(S, CUT_KEYS) };
}
/** The depth a cut goes to, in mm. */
export function cutDepth(c) {
  const s = c.settings || {};
  return Number((c.kind === 'engrave' ? s.engDepth : c.kind === 'texture' ? s.txDepth : s.maxDepth)) || 0;
}
/** The bit of a cut: { type: 'v', angle } | { type: 'ball', dia } | { type: 'flat', dia } (the main bit; a V-carve's flat clearing bit comes as `clear`). */
export function cutBit(c) {
  const s = c.settings || {};
  if (c.kind === 'vcarve') return { type: 'v', angle: Number(s.angle) || 60, clear: s.clear === 'endmill' ? Number(s.clearDia) || 6 : null };
  if (c.kind === 'engrave') return s.engTool === 'v' ? { type: 'v', angle: Number(s.angle) || 60 } : { type: 'ball', dia: Number(s.relDia) || 3 };
  return s.txTool === 'v' ? { type: 'v', angle: Number(s.txVAngle) || 60 } : { type: 'ball', dia: Number(s.txDia) || 6 };
}
/** Move cut i by `by` places (−1 up, +1 down), within the list. → a new list */
export function moveCut(list, i, by) {
  const l = list.slice(), j = i + by;
  if (i < 0 || i >= l.length || j < 0 || j >= l.length) return l;
  [l[i], l[j]] = [l[j], l[i]];
  return l;
}
/** The records to keep with the lines of cut k: { id, record } (id = <job>.<k>). */
export function cutRecord(jobId, cuts, k) {
  const c = cuts[k], id = str(jobId, 20) + '.' + k;
  const settings = { ...c.settings, cutJob: str(jobId, 20), cutOrder: k, cutKind: c.kind, cutShapes: cleanShapes(c.shapes) };
  return { id, record: makeRecord({ id, name: c.name, settings, pic: null }) };
}
/** Kept entries (host.kept()) → the job of the drawing: { jobId, cuts } or null. Entries of other jobs are ignored. */
export function cutsFromKept(kept) {
  const mine = (kept || []).filter((k) => k && k.settings && typeof k.settings.cutJob === 'string' && CUT_KINDS.includes(k.settings.cutKind));
  if (!mine.length) return null;
  const jobId = mine[0].settings.cutJob, cuts = mine.filter((k) => k.settings.cutJob === jobId).sort((a, b) => (a.settings.cutOrder || 0) - (b.settings.cutOrder || 0)).slice(0, CUT_MAX);
  return { jobId, cuts: cuts.map((k) => {
    const settings = {};
    for (const key of CUT_KEYS) if (key in k.settings) settings[key] = k.settings[key];
    return { name: k.name, kind: k.settings.cutKind, shapes: cleanShapes(k.settings.cutShapes), settings };
  }) };
}
export const isCutRecord = (k) => !!k && !!k.settings && typeof k.settings.cutJob === 'string';
