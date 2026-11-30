/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partmap.js (0.12 CL.4) — the ONE table that says, for each part of a circuit sheet, which footprint it gets on a board, which pad each schematic pin goes to,
 * and what simple body it has in the 3-D view. DOM-free, no imports from other add-ons: it knows part TYPES as plain strings.
 *
 * Add a part = one line in PART_TABLE, or registerPart(type, entry) from another module. A type with no entry is never hidden: it gets the pin-header
 * footprint of its own pin count and a labelled placeholder body, and partEntry() says so (`placeholder: true`), so the board lists it.
 * A Library component may name a package (attrs.package); PACKAGE_FOOTPRINT maps package names to footprints (matching is case-blind; everything but letters, digits and the point is ignored).
 *
 * Pad numbers and sizes are EXAMPLES, not read from a maker's data sheet or from IPC-7351 (not reproduced here): the transistor pad order below is the
 * one commonly drawn for small SOT-23 parts (base, emitter, collector / gate, source, drain) and varies by maker. The person checks them against the real part.
 *
 * Body spec = { prims: [{ poly: [[x, y], …] local outline, z0, z1 (mm above the board face), color, name? }], notes? } built by bodyPrims() from the footprint family.
 * Body sizes are typical outline sizes of the package families (rounded), a look-alike for fit and clearance checks, never a model of one maker's part.
 */
import { standardLibrary } from './footlib.js';

/**
 * supply (0.12 finish): the pads that are the supply of a chip whose symbol has no supply pins: { vcc, gnd, negative? } (pad numbers; `negative`: the low pad goes to a negative supply net when the sheet has one, else ground), or 'unknown' when the pads are not known. Single-gate SOT-23-5 and SOT-23-5 op-amp orders are the usual ones, EXAMPLES.
 * chipPads (0.12 finish): the pad order when a Library chip in a DIP or SOIC package was picked for the part (a gate picked from a quad-gate chip is that chip's first gate, pins 1 and 2 in, 3 out; the usual eight-pin timer order). EXAMPLES, not read from the maker's sheet in this work.
 * type → { footprint, pads?: [pad number per schematic pin, in the order of the symbol's pins], body: family key, color?, virtual?: 'net' | 'instrument', note?: 'supply' (pads left on no net) | 'generic' (pad order is just the pin order, not a real pinout) }.
 * virtual parts are drawn on the sheet only (a ground symbol, a junction dot, a meter, a scope, a plot): they never become board parts.
 */
export const PART_TABLE = {
  R: { footprint: 'R0805', body: 'chip', color: '#2b2b30', cap: '#c9ccd2', h: 0.5 },
  C: { footprint: 'C0805', body: 'chip', color: '#b88a55', cap: '#c9ccd2', h: 1.25 },
  L: { footprint: 'R1206', body: 'chip', color: '#6a6f78', cap: '#c9ccd2', h: 1.8 },
  SW: { footprint: 'HDR-1x2', body: 'header' },
  V: { footprint: 'HDR-1x2', pads: ['1', '2'], body: 'header' },
  VAC: { footprint: 'HDR-1x2', pads: ['1', '2'], body: 'header' },
  VPULSE: { footprint: 'HDR-1x2', pads: ['1', '2'], body: 'header' },
  I: { footprint: 'HDR-1x2', pads: ['1', '2'], body: 'header' },
  D: { footprint: 'R0805', body: 'chip', color: '#1f1f24', cap: '#c9ccd2', h: 0.9 },
  LED: { footprint: 'R0805', body: 'chip', color: '#d94b3f', cap: '#c9ccd2', h: 0.8 },
  NPN: { footprint: 'SOT-23', pads: ['3', '1', '2'], body: 'sot23' },      // pins c, b, e → pads 3, 1, 2 (typical order)
  PNP: { footprint: 'SOT-23', pads: ['3', '1', '2'], body: 'sot23' },
  NMOS: { footprint: 'SOT-23', pads: ['3', '1', '2'], body: 'sot23' },     // pins d, g, s → pads 3, 1, 2 (typical order)
  PMOS: { footprint: 'SOT-23', pads: ['3', '1', '2'], body: 'sot23' },
  OPAMP: { footprint: 'SOT-23-5', pads: ['3', '4', '1'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '2', negative: true } }, // pins +, -, out → pads 3, 4, 1; pads 2 and 5 (supply) are not in the symbol
  // Logic and learner parts (the parts lane of Circuit lab, 0.12 CL.2). Behavioural symbols have no supply pins: a single-gate SOT-23-5 keeps its supply pads on no net.
  AND: { footprint: 'SOT-23-5', pads: ['1', '2', '4'], chipPads: ['1', '2', '3'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } }, OR: { footprint: 'SOT-23-5', pads: ['1', '2', '4'], chipPads: ['1', '2', '3'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } },
  NAND: { footprint: 'SOT-23-5', pads: ['1', '2', '4'], chipPads: ['1', '2', '3'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } }, NOR: { footprint: 'SOT-23-5', pads: ['1', '2', '4'], chipPads: ['1', '2', '3'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } },
  XOR: { footprint: 'SOT-23-5', pads: ['1', '2', '4'], chipPads: ['1', '2', '3'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } }, NOT: { footprint: 'SOT-23-5', pads: ['2', '4'], chipPads: ['1', '2'], body: 'sot23', note: 'supply', supply: { vcc: '5', gnd: '3' } },
  DFF: { footprint: 'SOIC-14', body: 'soic', note: 'generic', supply: 'unknown' }, JKFF: { footprint: 'SOIC-14', body: 'soic', note: 'generic', supply: 'unknown' }, CNT4: { footprint: 'SOIC-14', body: 'soic', note: 'generic', supply: 'unknown' }, SEG7: { footprint: 'SOIC-14', body: 'soic', note: 'generic', supply: 'unknown' },
  CLOCK: { footprint: 'HDR-1x2', pads: ['1'], body: 'header' }, LSW: { footprint: 'HDR-1x2', pads: ['1'], body: 'header' }, LLAMP: { footprint: 'HDR-1x2', pads: ['1'], body: 'header' },
  POT: { footprint: 'HDR-1x3', pads: ['1', '3', '2'], body: 'header' },                // pins a, b, w → pads 1, 3, 2 (wiper in the middle)
  BAT: { footprint: 'HDR-1x2', pads: ['1', '2'], body: 'header' }, LAMP: { footprint: 'HDR-1x2', body: 'header' }, MOTOR: { footprint: 'HDR-1x2', body: 'header' }, PUSH: { footprint: 'HDR-1x2', body: 'header' }, BUZZER: { footprint: 'HDR-1x2', body: 'header' },
  FUSE: { footprint: 'R1206', body: 'chip', color: '#d9c9a0', cap: '#c9ccd2', h: 0.6 }, ZENER: { footprint: 'R0805', body: 'chip', color: '#1f1f24', cap: '#c9ccd2', h: 0.9 },
  RELAY: { footprint: 'HDR-1x6', body: 'header', note: 'generic' }, XFMR: { footprint: 'HDR-1x4', body: 'header' },
  TIMER: { footprint: 'SOIC-8', pads: ['2', '6', '5', '4', '3', '7', '8', '1'], chipPads: ['2', '6', '5', '4', '3', '7', '8', '1'], body: 'soic' },   // pins trig, thr, ctl, rst, out, dis, vcc, gnd → the usual eight-pin timer order
  GND: { virtual: 'net' },
  JUNCTION: { virtual: 'net' },
  METER: { virtual: 'instrument' },
  SCOPE: { virtual: 'instrument' },
  PLOT: { virtual: 'instrument' },
};
/** Library package names → footprints (names compared with spaces, dashes and underscores removed, upper case). */
export const PACKAGE_FOOTPRINT = {
  '0402': 'R0402', '0603': 'R0603', '0805': 'R0805', '1206': 'R1206', SOT23: 'SOT-23', SOT233: 'SOT-23', TO236: 'SOT-23', SOT235: 'SOT-23-5', SOT25: 'SOT-23-5', SOIC8: 'SOIC-8', SO8: 'SOIC-8', SOIC14: 'SOIC-14', SO14: 'SOIC-14',
  DIP8: 'DIP-8', DIP14: 'DIP-14', DIP16: 'DIP-16', PDIP8: 'DIP-8', PDIP14: 'DIP-14', PDIP16: 'DIP-16', QFP32: 'QFP-32', TQFP32: 'QFP-32', DO35: 'AXIAL-7.62', AXIAL: 'AXIAL-7.62',
  // 0.12 finish: the package names the Library components carry (pickindex.js). TO-226AA is the JEDEC name of the TO-92 outline; DO-41 and the "axial lead, case 59" of the rectifier sheets are the same 5 mm body.
  TO92: 'TO-92', TO923L: 'TO-92', TO226AA: 'TO-92', TO220: 'TO-220', TO220AB: 'TO-220', DO41: 'AXIAL-10.16', AXIALLEADCASE59: 'AXIAL-10.16', AXIALLEADCASE5910: 'AXIAL-10.16',
};
const key = (s) => String(s || '').replace(/[^A-Za-z0-9.]+/g, '').toUpperCase();   // "PDIP (14)", "PDIP, 14" and "PDIP-14" are one name
const SIZE_BY_CHIP = { R0402: [1.0, 0.5], R0603: [1.6, 0.8], R0805: [2.0, 1.25], R1206: [3.2, 1.6], C0603: [1.6, 0.8], C0805: [2.0, 1.25] };

/** Another module (the parts lane's digital and learner parts, a Library hand-off) adds or replaces one type. Returns the entry. */
export function registerPart(type, entry) { if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(String(type)) || !entry || typeof entry !== 'object') throw new Error('registerPart: bad type or entry'); PART_TABLE[type] = { ...entry }; return PART_TABLE[type]; }

/** The footprint name for a package name a Library component carries, or '' when it is not one we know. */
export const footprintForPackage = (pkg) => PACKAGE_FOOTPRINT[key(pkg)] || '';

/**
 * What a sheet symbol becomes: { type, footprint, pads (pad number per pin), body, color, virtual, placeholder, notes[] }.
 * sym = { type, pins: [{ id }], attrs? } — only `type`, the pin count and attrs.package are read.
 */
export function partEntry(sym, lib = standardLibrary()) {
  const type = String(sym && sym.type || ''), n = Array.isArray(sym && sym.pins) ? sym.pins.length : 0, e = PART_TABLE[type];
  if (e && e.virtual) return { type, virtual: e.virtual, footprint: '', pads: [], body: '', placeholder: false, notes: [] };
  let pk = sym && sym.attrs && sym.attrs.package ? footprintForPackage(sym.attrs.package) : ''; if (pk && !lib[pk]) pk = '';
  let footprint = pk || (e && e.footprint) || '', placeholder = !e, notes = [];
  if (pk && e && pk !== e.footprint) notes.push('package');
  const picked = !!(sym && sym.attrs && sym.attrs.package), unmapped = picked && !pk;
  if (unmapped) notes.push('nopackage');   // a package we have no footprint for: the part keeps its own footprint, and the panel says so
  if (!footprint || !lib[footprint]) {
    // no entry (or its footprint is missing): a pin header of the same pin count, said so
    footprint = n <= 2 ? 'HDR-1x2' : n === 3 ? 'HDR-1x3' : n <= 4 ? 'HDR-1x4' : n <= 6 ? 'HDR-1x6' : n <= 8 ? 'DIP-8' : n <= 14 ? 'DIP-14' : 'QFP-32'; placeholder = true; notes.push('placeholder');
  }
  const fp = lib[footprint], padNums = fp ? fp.pads.map((p) => p.num) : [];
  const dual = /^(DIP|SOIC)-/.test(pk);
  let pads = e && e.pads && !pk ? e.pads.slice() : (e && e.chipPads && dual) ? e.chipPads.slice() : padNums.slice(0, n);
  if (pads.length !== n) pads = padNums.slice(0, n);
  if (e && e.note) notes.push(e.note);
  let supply = null;
  if (e && e.supply) {
    if (e.supply === 'unknown') supply = { unknown: true };
    else if (!pk) supply = { ...e.supply };
    else if (e.chipPads && dual) supply = padNums.length === 14 ? { vcc: '14', gnd: '7' } : padNums.length === 16 ? { vcc: '16', gnd: '8' } : { unknown: true };   // the usual numbering of 14 and 16 pin logic chips
    else supply = { unknown: true };
  }
  return { type, virtual: '', footprint, pads, supply, picked, packageMapped: picked && !!pk, padsGuessed: !!(pk && !(e && e.chipPads && dual)), body: placeholder ? 'placeholder' : (e.body || 'placeholder'), color: e && e.color, cap: e && e.cap, h: e && e.h, placeholder, notes };
}

// ------------------------------------------------------------------ bodies
const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
const SILVER = '#c9ccd2', GOLD = '#d4af37', BLACK = '#26262b';
const padBox = (pads) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pads) { x0 = Math.min(x0, p.x - p.w / 2); x1 = Math.max(x1, p.x + p.w / 2); y0 = Math.min(y0, p.y - p.h / 2); y1 = Math.max(y1, p.y + p.h / 2); } return [x0, y0, x1, y1]; };

/**
 * The body of one board part as prisms in the part's local frame (before its rotation and side). part = a board part ({ footprint, pads, courtyard, height, value, ref });
 * info = partEntry(…) or { body, color, cap, h } (what a circuit part says; a part read from a board file has none and gets the family of its footprint name).
 * → { prims, placeholder }
 */
export function bodyPrims(part, info = {}) {
  const pads = part.pads, name = String(part.footprint), P = padBox(pads), cy = part.courtyard;
  let fam = info.body || '';
  if (!fam) fam = /^(R|C)\d{4}$/.test(name) ? 'chip' : /^SOT-23/.test(name) ? 'sot23' : /^SOIC/.test(name) ? 'soic' : /^DIP/.test(name) ? 'dip' : /^HDR/.test(name) ? 'header' : /^QFP/.test(name) ? 'quad' : /^AXIAL/.test(name) ? 'axial' : 'placeholder';
  const own = part.height > 0 ? part.height : 0, prims = []; let placeholder = false;
  const add = (poly, z0, z1, color, nm) => prims.push({ poly, z0, z1, color, name: nm });
  if (fam === 'chip') {
    const sz = SIZE_BY_CHIP[name] || [P[2] - P[0] - 0.6, P[3] - P[1] - 0.2], L = sz[0], W = sz[1], h = own || info.h || 0.5, capL = Math.min(0.35, L / 4);
    add(rect(0, 0, L - 2 * capL + 0.02, W, 1), 0.04, 0.04 + h, info.color || BLACK, 'body');
    for (const s of [-1, 1]) add(rect(s * (L / 2 - capL / 2), 0, capL, W + 0.04), 0.04, 0.04 + h + 0.02, info.cap || SILVER, 'terminal');
  } else if (fam === 'sot23') {
    const h = own || 1.1, L = 2.9, W = 1.3;
    add(rect(0, 0, L, W), 0.1, 0.1 + h, info.color || BLACK, 'body');
    for (const p of pads) { const edge = p.y > 0 ? W / 2 : -W / 2, y0 = Math.min(p.y, edge), y1 = Math.max(p.y, edge); add(rect(p.x, (y0 + y1) / 2, 0.4, Math.max(0.2, y1 - y0)), 0.04, 0.18, SILVER, 'lead'); }
  } else if (fam === 'soic') {
    const h = own || 1.75, bx = pads.length ? Math.max(...pads.map((p) => Math.abs(p.x))) : 2.7, rows = bx * 2, L = Math.max(2, rows - 1.6), W = P[3] - P[1] + 0.2 - 0.0;
    add(rect(0, 0, L, Math.max(1, W - 0.3)), 0.1, 0.1 + h, info.color || BLACK, 'body');
    for (const p of pads) { const sx = Math.sign(p.x) || 1, x0 = Math.min(p.x, sx * L / 2), x1 = Math.max(p.x, sx * L / 2); add(rect((x0 + x1) / 2, p.y, Math.max(0.3, x1 - x0), 0.4), 0.04, 0.2, SILVER, 'lead'); }
  } else if (fam === 'quad') {
    const h = own || 1.4, s = Math.min(P[2] - P[0], P[3] - P[1]) - 2.2; add(rect(0, 0, s, s), 0.1, 0.1 + h, info.color || BLACK, 'body');
  } else if (fam === 'dip') {
    const h = own || 3.3, xs = pads.map((p) => Math.abs(p.x)), rows = Math.max(...xs) * 2, ys = pads.map((p) => p.y), len = Math.max(...ys) - Math.min(...ys) + 2.54;
    add(rect(0, 0, Math.max(3, rows - 1.2), len - 0.3), 0.3, 0.3 + h, info.color || BLACK, 'body');
    for (const p of pads) add(rect(p.x, p.y, 0.5, 0.5), 0, 0.3, SILVER, 'pin');
  } else if (fam === 'header') {
    const h = 2.5, total = own || 8.5, xs = [...new Set(pads.map((p) => p.x))].sort((a, b) => a - b), cols = xs.length;
    add(rect(0, 0, cols * 2.54, Math.max(2.54, (Math.max(...pads.map((p) => p.y)) - Math.min(...pads.map((p) => p.y))) + 2.54)), 0, h, info.color || BLACK, 'housing');
    for (const p of pads) add(rect(p.x, p.y, 0.64, 0.64), 0, total, GOLD, 'pin');
  } else if (fam === 'axial') {
    const h = own || 2.4, L = P[2] - P[0] - 3.2; add(rect(0, 0, Math.max(3, L), 2.4), 0.4, 0.4 + h, info.color || '#b88a55', 'body');
  } else {
    placeholder = true; const h = own || 2, b = cy && cy.length === 4 ? cy : [P[0] - 0.25, P[1] - 0.25, P[2] + 0.25, P[3] + 0.25];
    add(rect((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1]), 0.04, 0.04 + h, '#8f96a3', 'placeholder');
  }
  return { prims, placeholder };
}
