/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-presets.js — "My settings" of the Laser panel (MW.28): a layer's mode, power, speed and passes (and, for fill and
 * picture layers, the line settings) kept under a name the person chose, to apply to other layers and drawings. DOM-free,
 * imports only laser-model.js. The app ships no values: the list is the person's own, kept in their browser by the host
 * (never in the drawing; applying copies the numbers into the layer, so a drawing does not depend on the list).
 *
 *   preset = { name (≤ 80 characters), note (≤ 200), mode, power, speed, passes, + fill/image: interval, angle, overscan,
 *              bidirectional, + fill: crosshatch; offset fill: interval; cut: kerf, kerfSide (MW.186) }
 *
 *   FORMAT, MAX_PRESETS, cleanPresets(untrusted) → list · presetOf(layer, name, note) → preset | null (mode off)
 *   applyPreset(layer, preset) → a new layer (its own name kept) · toFile(list) → text · fromFile(text) → { ok, list } | { ok:false, error }
 *   findName(list, name) → index | -1 (case-blind) · addPreset(list, preset) → { list, replaced } (same name replaces)
 *   mergeImport(list, incoming, how) → { list, added, replaced, renamed }   how: 'both' (" (2)", " (3)" …) | 'replace' | 'skip'
 *   conflicts(list, incoming) → names that already exist
 */
import { MODES, cleanJob } from './laser-model.js';

export const FORMAT = 'cadcraft-laser-settings';
export const MAX_PRESETS = 500;
const NAME_MAX = 80, NOTE_MAX = 200;
const txt = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const key = (s) => s.toLowerCase();

/** The numbers go through the same clamps a layer's go through (cleanJob), so a hand-edited file cannot carry a power of 900. */
function cleanValues(o) {
  if (!o || typeof o !== 'object' || !MODES.includes(o.mode) || o.mode === 'off') return null;
  const l = cleanJob({ layers: [{ ...o, name: 'x' }] }).layers[0];
  const { name, ...rest } = l;
  return rest;
}
const LINE_KEYS = ['interval', 'angle', 'overscan', 'bidirectional', 'crosshatch'];

function build(name, note, values) {
  const out = { name, note, mode: values.mode, power: values.power, speed: values.speed, passes: values.passes };
  if (values.zOffset) out.zOffset = values.zOffset;           // MW.98
  if (values.zStep) out.zStep = values.zStep;
  if (values.mode === 'offsetfill') out.interval = values.interval;       // MW.186
  if (values.kerf) out.kerf = values.kerf;
  if (values.kerfSide) out.kerfSide = values.kerfSide;
  if (values.mode === 'fill' || values.mode === 'image') for (const k of LINE_KEYS) if (k in values) out[k] = values[k];
  return out;
}

export function cleanPresets(untrusted) {
  const arr = Array.isArray(untrusted) ? untrusted : untrusted && Array.isArray(untrusted.presets) ? untrusted.presets : [];
  const out = [], seen = new Set();
  for (const p of arr) {
    if (out.length >= MAX_PRESETS) break;
    const name = txt(p?.name, NAME_MAX);
    if (!name || seen.has(key(name))) continue;
    const v = cleanValues(p);
    if (!v) continue;
    seen.add(key(name));
    out.push(build(name, txt(p.note, NOTE_MAX), v));
  }
  return out;
}

export function presetOf(layer, name, note = '') {
  const n = txt(name, NAME_MAX);
  const v = n ? cleanValues(layer) : null;
  return v ? build(n, txt(note, NOTE_MAX), v) : null;
}

export function applyPreset(layer, preset) {
  const v = cleanValues(preset);
  if (!v) return { ...layer };
  return { name: layer.name, ...v };
}

export const toFile = (list) => JSON.stringify({ format: FORMAT, version: 1, presets: cleanPresets(list) }, null, 2) + '\n';

export function fromFile(text) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'not-json' }; }
  if (!o || typeof o !== 'object' || o.format !== FORMAT || !Array.isArray(o.presets)) return { ok: false, error: 'wrong-format' };
  const list = cleanPresets(o.presets);
  return list.length ? { ok: true, list } : { ok: false, error: 'empty' };
}

export const findName = (list, name) => { const k = key(txt(name, NAME_MAX)); return list.findIndex((p) => key(p.name) === k); };
export const conflicts = (list, incoming) => incoming.filter((p) => findName(list, p.name) >= 0).map((p) => p.name);

export function addPreset(list, preset) {
  const i = findName(list, preset.name);
  const next = list.slice();
  if (i >= 0) { next[i] = preset; return { list: cleanPresets(next), replaced: true }; }
  next.push(preset);
  return { list: cleanPresets(next), replaced: false };
}

export function mergeImport(list, incoming, how = 'both') {
  let next = list.slice(), added = 0, replaced = 0, renamed = 0;
  for (const p of cleanPresets(incoming)) {
    const i = findName(next, p.name);
    if (i < 0) { next.push(p); added++; continue; }
    if (how === 'replace') { next[i] = p; replaced++; continue; }
    if (how === 'skip') continue;
    let n = 2, name;
    do { name = txt(p.name, NAME_MAX - (' (' + n + ')').length) + ' (' + n + ')'; n++; } while (findName(next, name) >= 0);
    next.push({ ...p, name }); renamed++;
  }
  return { list: cleanPresets(next), added, replaced, renamed };
}

/**
 * MW.99: starting values for a plasma cutter by sheet thickness (mm): feed (mm/min), pierce time (s), pierce and cut height (mm).
 * They are OUR rough starts to test on scrap, not any maker's cut chart: a torch, its amps, the consumables and the plate change them.
 */
export const PLASMA_STARTS = Object.freeze([
  { t: 1.5, feed: 3000, pierceTime: 0.3, pierceZ: 3.5, cutZ: 1.5 },
  { t: 3, feed: 2000, pierceTime: 0.5, pierceZ: 3.8, cutZ: 1.5 },
  { t: 6, feed: 1000, pierceTime: 1, pierceZ: 4.5, cutZ: 2 },
  { t: 10, feed: 500, pierceTime: 1.5, pierceZ: 5, cutZ: 2.5 },
]);
