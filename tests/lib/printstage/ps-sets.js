/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-sets.js — print settings saved under a name (MW.788). A set holds how a thing is printed and nothing that drives a machine:
 * no start, end or pause G-code, no bed, no printer and no printer link, so a set that travels in a part file carries no commands.
 * Imports nothing, no DOM. PartCraft's part file cleans its copy with the same rules (print-lists.js; a test holds the two together).
 *
 *   SET_KEYS                        the settings a set may hold
 *   cleanSettings(any) → {…} | null only known keys with good values
 *   cleanSet(any) → { name, settings } | null
 *   cleanSets(any) → [set]          one per name (letter case aside), at most MAX_SETS
 *   putSet(list, set) → { list, replaced } | null (no name, no settings, or the list is full)
 *   removeSet(list, name) → list
 *   setState(list, kept) → 'same' | 'differs' | 'missing' | 'none'
 */
export const MAX_SETS = 100;
const oneOf = (...a) => (v) => (a.includes(v) ? v : undefined);
const range = (lo, hi) => (v) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const RULES = {
  quality: oneOf('draft', 'normal', 'fine'), infill: range(0, 100), supports: bool, supportStyle: oneOf('columns', 'tree'),
  skirt: bool, brim: range(0, 20), bridges: bool, seam: oneOf('aligned', 'nearest'),
};
export const SET_KEYS = Object.freeze(Object.keys(RULES));
export const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) : '');

export function cleanSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const k of SET_KEYS) {
    const v = Object.prototype.hasOwnProperty.call(raw, k) ? RULES[k](raw[k]) : undefined;
    if (v !== undefined) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
export function cleanSet(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanName(raw.name), settings = cleanSettings(raw.settings);
  return name && settings ? { name, settings } : null;
}
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export function cleanSets(raw) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, 1000) : []) {
    const c = cleanSet(x);
    if (c && !out.some((o) => same(o.name, c.name))) out.push(c);
    if (out.length === MAX_SETS) break;
  }
  return out;
}
export function putSet(list, set) {
  const c = cleanSet(set);
  if (!c) return null;
  const replaced = list.some((x) => same(x.name, c.name));
  if (!replaced && list.length >= MAX_SETS) return null;
  return { list: replaced ? list.map((x) => (same(x.name, c.name) ? c : x)) : [...list, c], replaced };
}
export const removeSet = (list, name) => list.filter((x) => !same(x.name, String(name)));
export function setState(list, kept) {
  if (!kept) return 'none';
  const now = list.find((x) => same(x.name, kept.name));
  if (!now) return 'missing';
  return SET_KEYS.every((k) => now.settings[k] === kept.settings[k]) ? 'same' : 'differs';
}
