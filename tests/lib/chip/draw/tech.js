/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tech.js — CadCraft's own technology file for custom layout (0.12 EC.15). DOM-free, no imports.
 *
 * A technology file is one JSON document, format "cadcraft-layout-tech" version 1:
 *   { format, version, name, title, process, units: 'um', dbPerUm, grid, gridChecked, note, notChecked: [text],
 *     sources: [{ id, title, url, read }],                      where every value was read
 *     layers:  [{ name, gds: [layer, datatype], purpose, kind, color, title, label?: [layer, texttype], pin?: [layer, datatype] }],
 *       kind: well | active | conductor | cut | implant | cutmask | marker
 *     rules:   [{ id, kind, min, text, source, … }]             lengths in units (um), areas in um²
 *       width      { layer }                                    the narrowest place of the merged layer
 *       space      { layer, and?, not?, to?: { layer, and?, not? } }   gap between shapes of one layer, or between two (no overlap counted)
 *       enclosure  { layer, and?, not?, by: [layers], adjacent? }      the inner layer inside the outer by `min` on every side; adjacent = on one
 *                                                                of two adjacent sides, which means on two opposite sides
 *       extension  { of, beyond }                               `of` runs past `beyond` by `min` where they cross (gate end cap, drain)
 *       exact      { layer }                                    every shape is a square of exactly `min`
 *       area       { layer }                                    the smallest merged shape
 *       value      { use }                                      a number the generators read; not a check
 *     connect:  [{ cut, lower: [layers], upper }]               which cut joins which conductors (for the device netlist)
 *     conductors: [layers], breaks: [{ layer, by }]             a marker that splits a conductor (a resistor body)
 *     devices:  { name: { kind: mos | res | cap | ind, … } }    what the generators draw, by rule id (gen.js; ind = the spiral inductor, rf.js) }
 *     rcx:      { source, sheetOhms: { layer: ohm/sq }, cutOhms: { cut: ohm }, plateAFPerUm2 / fringeUpAFPerUm: { 'lower/upper': n },
 *               fringeDownAFPerUm: { 'upper/lower': n } }                 the numbers the parasitic extraction reads (parasitic.js); optional }
 * and = the layer only where it also covers those layers; not = only where it does not.
 *
 *   readTech(textOrObject) → { tech, problems }     tech has db(um) → integer database units and maps by name and by GDS pair
 *   writeTech(tech) → text                          the same document back (derived maps left out)
 *   rule(tech, id, layer?) → rule | null            ruleDb(tech, id) → min in database units
 *   layerMapOf(tech) → the layer map the Layout tab reads (lib/chip/fmt/layermap.js shape)
 */
import { msg } from '../messages.js';
export const FORMAT = 'cadcraft-layout-tech', VERSION = 1;
export const RULE_KINDS = Object.freeze(['width', 'space', 'enclosure', 'extension', 'exact', 'area', 'value']);
export const LAYER_KINDS = Object.freeze(['well', 'active', 'conductor', 'cut', 'implant', 'cutmask', 'marker']);

const P = (code, text, severity = 'error') => ({ code, text, severity, source: 'chip.draw.tech' });

export function readTech(src) {
  const problems = [];
  let j = src;
  if (typeof src === 'string') { try { j = JSON.parse(src); } catch (e) { return { tech: null, problems: [P('tech.json', msg('chip.say.draw.tech.the_technology_file_is_not_valid', { message: e.message }))] }; } }
  if (!j || typeof j !== 'object' || j.format !== FORMAT) return { tech: null, problems: [P('tech.format', msg('chip.say.draw.tech.not_a_cadcraft_technology_file', { format: FORMAT }))] };
  if (j.version !== VERSION) problems.push(P('tech.version', msg('chip.say.draw.tech.technology_file_version_is_not_version', { version: j.version, version2: VERSION }), 'warning'));
  const dbPerUm = Number(j.dbPerUm) > 0 ? Number(j.dbPerUm) : 1000;
  const tech = { format: FORMAT, version: VERSION, name: String(j.name || 'tech'), title: String(j.title || j.name || ''), process: String(j.process || ''), units: 'um', dbPerUm,
    grid: Number(j.grid) > 0 ? Number(j.grid) : 0.005, gridChecked: j.gridChecked === true, note: String(j.note || ''), notChecked: Array.isArray(j.notChecked) ? j.notChecked.map(String) : [],
    sources: [], layers: [], rules: [], connect: [], conductors: [], breaks: [], devices: {}, rcx: j.rcx && typeof j.rcx === 'object' ? JSON.parse(JSON.stringify(j.rcx)) : null };
  for (const s of Array.isArray(j.sources) ? j.sources : []) if (s && s.id) tech.sources.push({ id: String(s.id), title: String(s.title || ''), url: String(s.url || ''), read: String(s.read || '') });
  const names = new Set(), pairs = new Set();
  for (const l of Array.isArray(j.layers) ? j.layers : []) {
    if (!l || typeof l.name !== 'string' || !/^[A-Za-z][\w.]*$/.test(l.name)) { problems.push(P('tech.layer.name', msg('chip.say.draw.tech.a_layer_has_no_usable_name'))); continue; }
    if (!Array.isArray(l.gds) || l.gds.length !== 2 || !l.gds.every((n) => Number.isInteger(n) && n >= 0 && n <= 65535)) { problems.push(P('tech.layer.gds', msg('chip.say.draw.tech.layer_needs_a_layer_and_datatype', { name: l.name }))); continue; }
    if (names.has(l.name)) { problems.push(P('tech.layer.twice', msg('chip.say.draw.tech.layer_is_listed_twice', { name: l.name }))); continue; }
    const key = l.gds[0] + '/' + l.gds[1];
    if (pairs.has(key)) problems.push(P('tech.layer.pair', msg('chip.say.draw.tech.layers_share_the_numbers', { key, name: l.name }), 'warning'));
    names.add(l.name); pairs.add(key);
    const kind = LAYER_KINDS.includes(l.kind) ? l.kind : 'marker';
    const o = { name: l.name, gds: [l.gds[0], l.gds[1]], purpose: String(l.purpose || 'drawing'), kind, color: /^#[0-9a-fA-F]{6}$/.test(l.color || '') ? l.color : '#888888', title: String(l.title || l.name) };
    for (const k of ['label', 'pin']) if (Array.isArray(l[k]) && l[k].length === 2 && l[k].every(Number.isInteger)) o[k] = [l[k][0], l[k][1]];
    tech.layers.push(o);
  }
  const known = (n, where) => { if (!names.has(n)) { problems.push(P('tech.rule.layer', msg('chip.say.draw.tech.names_the_layer_which_the_file', { where, n }))); return false; } return true; };
  const sel = (o, where) => { if (!o || typeof o.layer !== 'string' || !known(o.layer, where)) return null; const s = { layer: o.layer }; for (const k of ['and', 'not']) if (Array.isArray(o[k]) && o[k].length) { if (!o[k].every((n) => known(n, where))) return null; s[k] = o[k].slice(); } return s; };
  for (const r of Array.isArray(j.rules) ? j.rules : []) {
    if (!r || typeof r.id !== 'string' || !RULE_KINDS.includes(r.kind)) { problems.push(P('tech.rule.kind', msg('chip.say.draw.tech.a_rule_has_no_id_or', { value: r && r.kind }))); continue; }
    if (!Number.isFinite(r.min) || r.min < 0) { problems.push(P('tech.rule.min', msg('chip.say.draw.tech.rule_needs_a_number_that_is', { id: r.id }))); continue; }
    const where = 'Rule ' + r.id, o = { id: r.id, kind: r.kind, min: r.min, text: String(r.text || ''), source: String(r.source || '') };
    if (o.source && !tech.sources.some((s) => s.id === o.source)) problems.push(P('tech.rule.source', msg('chip.say.draw.tech.names_a_source_the_file_does', { where }), 'warning'));
    if (!o.source) problems.push(P('tech.rule.nosource', msg('chip.say.draw.tech.does_not_say_where_its_value', { where }), 'warning'));
    if (r.kind === 'value') { o.use = String(r.use || ''); tech.rules.push(o); continue; }
    if (r.kind === 'extension') { if (!known(r.of, where) || !known(r.beyond, where)) continue; o.of = r.of; o.beyond = r.beyond; tech.rules.push(o); continue; }
    const s = sel(r, where); if (!s) continue; Object.assign(o, s);
    if (r.kind === 'space' && r.to) { const t = sel(r.to, where); if (!t) continue; o.to = t; }
    if (r.kind === 'enclosure') { if (!Array.isArray(r.by) || !r.by.length || !r.by.every((n) => known(n, where))) { problems.push(P('tech.rule.by', msg('chip.say.draw.tech.needs_the_layers_that_enclose', { where }))); continue; } o.by = r.by.slice(); if (r.adjacent) o.adjacent = true; }
    tech.rules.push(o);
  }
  for (const c of Array.isArray(j.connect) ? j.connect : []) if (c && known(c.cut, 'A connection') && known(c.upper, 'A connection') && Array.isArray(c.lower) && c.lower.every((n) => known(n, 'A connection'))) tech.connect.push({ cut: c.cut, lower: c.lower.slice(), upper: c.upper });
  tech.conductors = (Array.isArray(j.conductors) ? j.conductors : tech.layers.filter((l) => l.kind === 'conductor').map((l) => l.name)).filter((n) => known(n, msg('chip.say.draw.tech.the_conductor_list')));
  for (const b of Array.isArray(j.breaks) ? j.breaks : []) if (b && known(b.layer, 'A break') && known(b.by, 'A break')) tech.breaks.push({ layer: b.layer, by: b.by });
  if (j.devices && typeof j.devices === 'object') for (const [k, d] of Object.entries(j.devices)) {
    if (!d || !['mos', 'res', 'cap', 'ind'].includes(d.kind)) { problems.push(P('tech.device.kind', msg('chip.say.draw.tech.device_is_not_a_transistor_resistor', { k }))); continue; }
    const dev = JSON.parse(JSON.stringify(d));
    for (const [role, id] of Object.entries(dev.rules || {})) if (!tech.rules.some((r) => r.id === id)) problems.push(P('tech.device.rule', msg('chip.say.draw.tech.device_needs_rule_which_the_file', { k, id, role })));
    for (const [role, n] of Object.entries(dev.layers || {})) if (n !== null) known(n, 'Device ' + k + ' (' + role + ')');
    tech.devices[k] = dev;
  }
  if (!tech.layers.length) problems.push(P('tech.nolayers', msg('chip.say.draw.tech.the_technology_file_lists_no_layers')));
  return { tech: index(tech), problems };
}

/** Adds the look-ups (not written back): byName, byGds, db(). */
function index(tech) {
  Object.defineProperty(tech, 'byName', { value: new Map(tech.layers.map((l) => [l.name, l])), enumerable: false });
  Object.defineProperty(tech, 'byGds', { value: new Map(tech.layers.map((l) => [l.gds[0] + '/' + l.gds[1], l])), enumerable: false });
  Object.defineProperty(tech, 'db', { value: (um) => Math.round(um * tech.dbPerUm), enumerable: false });
  Object.defineProperty(tech, 'um', { value: (db) => db / tech.dbPerUm, enumerable: false });
  return tech;
}

export const writeTech = (tech) => JSON.stringify(tech, null, 1) + '\n';
export function rule(tech, id, layer = null) { return tech.rules.find((r) => r.id === id && (!layer || r.layer === layer || r.of === layer)) || null; }
export function ruleDb(tech, id) { const r = rule(tech, id); if (!r) throw new Error('the technology file has no rule ' + id); return tech.db(r.min); }
/** A length snapped to the drawing grid, in database units. */
export function snapDb(tech, db) { const g = Math.max(1, tech.db(tech.grid)); return Math.round(db / g) * g; }
export const keyOf = (l) => l.gds[0] + '/' + l.gds[1];

export function layerMapOf(tech) {
  return { name: tech.name, note: tech.title, layers: tech.layers.map((l) => ({ name: l.name, gds: l.gds.slice(), color: l.color, purpose: l.purpose })) };
}
