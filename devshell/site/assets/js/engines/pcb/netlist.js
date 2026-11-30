/* SPDX-License-Identifier: Apache-2.0 */
/**
 * netlist.js — netlists in and a board out (0.12 EC.1). DOM-free.
 *
 * A netlist is { name?, parts: [{ ref, footprint, value?, part?, height? }], nets: [{ name, pins: ['R1:1', …] }] }: the shape board.js fromNetlist()
 * takes and lib/schematic's netlist gives. Read from JSON (cleanNetlist) or from our plain text form (readNetlistText / writeNetlistText):
 *     # comment
 *     part R1 R0805 10k [part-number]
 *     net GND U1:1 C1:2 J1:2
 * buildBoard(netlist, opts) → a placed and routed board with a report: fromNetlist, place(), route(), drc() from this engine, in that order.
 */
import { Board, fromNetlist } from './board.js';
import { standardLibrary } from './footlib.js';
import { place, hpwl } from './place.js';
import { route } from './route.js';
import { msg as say } from './messages.js';

const REF = /^[A-Za-z][A-Za-z0-9_]{0,15}$/, NAME = /^[^\s,*%]{1,40}$/;
/** Untrusted object → { netlist, problems: [{ code, … }] }: bad parts, nets and pins are dropped and named. */
export function cleanNetlist(raw) {
  const problems = [], parts = [], nets = [], seen = new Set();
  let d = raw; if (typeof raw === 'string') { try { d = JSON.parse(raw); } catch { return { netlist: null, problems: [{ code: 'netlist.json' }] }; } }
  if (!d || !Array.isArray(d.parts) || !Array.isArray(d.nets)) return { netlist: null, problems: [{ code: 'netlist.shape' }] };
  for (const p of d.parts.slice(0, 5000)) { if (!p || !REF.test(String(p.ref)) || seen.has(p.ref)) { problems.push({ code: 'netlist.part', ref: String(p && p.ref).slice(0, 20) }); continue; } seen.add(p.ref); parts.push({ ref: p.ref, ...(typeof p.type === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(p.type) ? { type: p.type } : {}), footprint: String(p.footprint || '').slice(0, 40), value: String(p.value || '').slice(0, 40), part: String(p.part || '').slice(0, 60), height: typeof p.height === 'number' && p.height > 0 && p.height < 200 ? p.height : 0 }); }
  const used = new Set();
  for (const n of d.nets.slice(0, 20000)) { if (!n || !NAME.test(String(n.name)) || used.has(n.name) || !Array.isArray(n.pins)) { problems.push({ code: 'netlist.net', net: String(n && n.name).slice(0, 20) }); continue; } used.add(n.name); const pins = n.pins.filter((q) => typeof q === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,15}:[A-Za-z0-9_+-]{1,8}$/.test(q)); if (pins.length !== n.pins.length) problems.push({ code: 'netlist.pin', net: n.name, dropped: n.pins.length - pins.length }); nets.push({ name: n.name, pins }); }
  return { netlist: { name: String(d.name || 'board').replace(/[^\w .-]/g, '').slice(0, 60) || 'board', parts, nets }, problems };
}
export function readNetlistText(text) {
  const parts = [], nets = [], problems = []; let name = 'board';
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const l = raw.replace(/#.*$/, '').trim(); if (!l) return; const f = l.split(/\s+/), k = f[0].toLowerCase();
    if (k === 'name' && f[1]) name = f.slice(1).join(' ');
    else if (k === 'part' && f.length >= 3) parts.push({ ref: f[1], footprint: f[2], value: f[3] || '', part: f[4] || '' });
    else if (k === 'net' && f.length >= 2) nets.push({ name: f[1], pins: f.slice(2) });
    else problems.push({ code: 'netlist.line', line: i + 1 });
  });
  const c = cleanNetlist({ name, parts, nets }); return { netlist: c.netlist, problems: [...problems, ...c.problems] };
}
export const writeNetlistText = (n) => ['# netlist: part <reference> <footprint> [value] [part number] / net <name> <reference:pad> …', 'name ' + n.name, ...n.parts.map((p) => ['part', p.ref, p.footprint || '-', p.value || (p.part ? '-' : ''), p.part || ''].join(' ').trim()), ...n.nets.map((x) => ['net', x.name, ...x.pins].join(' ')), ''].join('\n');

/** A small example: a 5 V regulator feeding a timer that blinks a light, with a header. Made up for the example; the values are not a design. */
export function exampleNetlist() {
  return { name: 'blinker', parts: [
    { ref: 'J1', footprint: 'HDR-1x4', value: 'header', part: '', height: 8.5 }, { ref: 'U1', footprint: 'SOIC-8', value: 'timer', part: '', height: 1.75 }, { ref: 'Q1', footprint: 'SOT-23', value: 'NPN', part: '', height: 1.1 },
    { ref: 'R1', footprint: 'R0805', value: '10k', part: '', height: 0.5 }, { ref: 'R2', footprint: 'R0805', value: '47k', part: '', height: 0.5 }, { ref: 'R3', footprint: 'R0805', value: '330', part: '', height: 0.5 }, { ref: 'R4', footprint: 'R0805', value: '1k', part: '', height: 0.5 },
    { ref: 'C1', footprint: 'C0805', value: '10u', part: '', height: 1.25 }, { ref: 'C2', footprint: 'C0603', value: '100n', part: '', height: 0.8 }, { ref: 'C3', footprint: 'C0603', value: '10n', part: '', height: 0.8 }, { ref: 'D1', footprint: 'R0805', value: 'light', part: '', height: 0.8 } ],
  nets: [
    { name: 'VCC', pins: ['J1:1', 'U1:8', 'U1:4', 'R1:1', 'C1:1', 'C2:1', 'R3:1'] }, { name: 'GND', pins: ['J1:2', 'U1:1', 'C1:2', 'C2:2', 'C3:2', 'Q1:2', 'J1:4'] },
    { name: 'DIS', pins: ['R1:2', 'R2:1', 'U1:7'] }, { name: 'THR', pins: ['R2:2', 'U1:6', 'U1:2'] }, { name: 'TIMING', pins: ['U1:5', 'C3:1'] },
    { name: 'OUT', pins: ['U1:3', 'R4:1', 'J1:3'] }, { name: 'BASE', pins: ['R4:2', 'Q1:1'] }, { name: 'LED_A', pins: ['R3:2', 'D1:1'] }, { name: 'LED_K', pins: ['D1:2', 'Q1:3'] } ] };
}
/** A starting footprint for a part that names none, from its reference letter. A guess to get going, said as one: the person picks the real one. */
export function guessFootprint(ref) { const k = String(ref).replace(/\d.*$/, '').toUpperCase(); return ({ R: 'R0805', C: 'C0805', L: 'R1206', D: 'R0805', Q: 'SOT-23', U: 'SOIC-8', J: 'HDR-1x2', SW: 'HDR-1x2' })[k] || ''; }

/**
 * opts = { width, height (mm; default sized from the parts), outline (overrules them), copper (2), rules, thickness, seed (1), iterations, route (true),
 *          lib (default footprints), pinMap, place (true) }
 * → { board, report: { parts, placed, nets, wireBefore, wireAfter, routed, failed[], unplaced, problems[] } }
 */
export function buildBoard(netlist, opts = {}) {
  const lib = opts.lib || standardLibrary(), problems = [];
  const parts = netlist.parts.map((p) => { if (p.footprint && lib[p.footprint]) return p; const g = guessFootprint(p.ref); if (!p.footprint && g) { problems.push({ id: 'pcb:build.guess', severity: 'info', message: say('boardlink.m.netlist.names_no_footprint_was_taken', { ref: p.ref, g }), ref: p.ref }); return { ...p, footprint: g }; } return p; });
  let outline = opts.outline;
  if (!outline) {
    const area = parts.reduce((s, p) => { const f = lib[p.footprint]; return s + (f ? (f.courtyard[2] - f.courtyard[0] + 1.5) * (f.courtyard[3] - f.courtyard[1] + 1.5) : 0); }, 0);
    const side = Math.max(20, Math.ceil(Math.sqrt(area * 3.5) / 5) * 5), w = opts.width > 0 ? opts.width : Math.ceil(side * 1.25 / 5) * 5, h = opts.height > 0 ? opts.height : side;
    outline = [[0, 0], [w, 0], [w, h], [0, h]];
  }
  const board = new Board({ name: netlist.name || 'board', outline, copper: opts.copper || 2, rules: opts.rules || {}, thickness: opts.thickness || 1.6 });
  const imp = fromNetlist(board, { parts, nets: netlist.nets }, lib, opts.pinMap || {}); problems.push(...imp.problems);
  for (const p of parts) { const q = board.part(p.ref); if (q && p.height > 0) q.height = p.height; }
  const report = { parts: netlist.parts.length, placed: imp.placed.length, nets: netlist.nets.length, wireBefore: 0, wireAfter: 0, routed: 0, failed: [], problems };
  if (opts.place !== false && board.parts.length) { const r = place(board, { seed: opts.seed || 1, iterations: opts.iterations || 20000 }); report.wireBefore = r.before; report.wireAfter = r.after; report.overlaps = r.overlaps; report.outside = r.outside; problems.push(...r.problems); } else report.wireAfter = hpwl(board);
  if (opts.route !== false && board.parts.length) { const r = route(board, opts.routeOpts || {}); report.routed = typeof r.routed === 'number' ? r.routed : (r.routed || []).length; report.failed = r.failed || []; report.routeStats = { vias: board.vias.length, tracks: board.tracks.length, ms: r.stats && r.stats.ms }; if (r.problems) problems.push(...r.problems); }
  return { board, report };
}
