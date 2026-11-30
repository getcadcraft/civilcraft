#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * build.mjs — the starter set of parametric blocks (0.12 PB.1): twenty generic Library items, each a "cadcraft-library-item" (format 1)
 * that carries a `dynamic` section (lib/paramblock/paramblock.js). We draw them ourselves: CC0, source "own", no maker, no model.
 *
 *   node tools/library/dynblocks/build.mjs            writes items/<key>.item.json + items/manifest.json, and the lab's first-run copy
 *                                                     public_html/assets/apps/cadcraft/dev/paramblocks/starter.json
 *   node tools/library/dynblocks/build.mjs --check    writes nothing; exit 1 when a file on disk differs from what this would write
 *
 * Lengths are millimetres, angles degrees, the insertion point is 0,0. An object's key is its place in plan.entities.
 * Sizes that name a standard (ISO 4017 hexagon head screws, EN 10365 IPE sections) are that standard's nominal sizes; everything else is a generic size.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(HERE, 'items');
const LAB = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/paramblocks');
const BIG = 100000;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A stable id per block: the same key always gives the same uuid (version 5 shape, from a fixed namespace text). */
function uuidFor(key) {
  const h = crypto.createHash('sha1').update('cadcraft-parametric-blocks/starter/' + key).digest();
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** A small drawing board: each call adds one plan object and gives back its key. */
function board() {
  const ents = [];
  const add = (e) => { ents.push(e); return ents.length - 1; };
  return {
    ents,
    line: (layer, x1, y1, x2, y2) => add({ type: 'line', layer, color: null, x1, y1, x2, y2 }),
    circle: (layer, x, y, r) => add({ type: 'circle', layer, color: null, x, y, r }),
    arc: (layer, x, y, r, a0, a1) => add({ type: 'arc', layer, color: null, x, y, r, a0, a1 }),
    poly: (layer, pts, closed = true) => add({ type: 'poly', layer, color: null, pts, closed }),
    rect: (layer, x0, y0, x1, y1) => add({ type: 'poly', layer, color: null, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true }),
    text: (layer, x, y, h, value, rot = 0) => add({ type: 'text', layer, color: null, x, y, h, rot, value }),
  };
}
const LAYERS = [{ name: 'PB-OUTLINE', color: 7 }, { name: 'PB-DETAIL', color: 8 }, { name: 'PB-CENTER', color: 1 }, { name: 'PB-TEXT', color: 3 }];
const O = 'PB-OUTLINE', D = 'PB-DETAIL', C = 'PB-CENTER', T = 'PB-TEXT';

// the four corners of a rectangle as a `set` action on a closed 4-point polyline
const setRect = (key, x0, y0, x1, y1) => ({ t: 'set', key, f: { x0, y0, x1, y0b: undefined, y1: y0, x2: x1, y2: y1, x3: x0, y3: y1 } });
function rectSet(key, x0, y0, x1, y1) { const a = setRect(key, x0, y0, x1, y1); delete a.f.y0b; return a; }
const stretchX = (keys, from, dx) => ({ t: 'stretch', keys, x0: from, y0: -BIG, x1: BIG, y1: BIG, dx, dy: '0' });
const stretchY = (keys, from, dy) => ({ t: 'stretch', keys, x0: -BIG, y0: from, x1: BIG, y1: BIG, dx: '0', dy });
const len = (name, expr, min, max, step, note) => ({ name, expr: String(expr), kind: 'length', min, max, step, ...(note ? { note } : {}) });
const pick = (name, expr, list, kind = 'length', note) => ({ name, expr: String(expr), kind, list, ...(note ? { note } : {}) });
const count = (name, expr, min, max, note) => ({ name, expr: String(expr), kind: 'count', min, max, step: 1, ...(note ? { note } : {}) });
const yesno = (name, note) => ({ name, expr: '0', kind: 'yesno', ...(note ? { note } : {}) });
const derived = (name, expr, kind, note) => ({ name, expr, ...(kind ? { kind } : {}), ...(note ? { note } : {}) });
const gx = (name, param, x, y, extra = {}) => ({ t: 'linear', name, param, x, y, ax: 1, ay: 0, ...extra });
const gy = (name, param, x, y, extra = {}) => ({ t: 'linear', name, param, x, y, ax: 0, ay: 1, ...extra });

const BLOCKS = [];
const def = (key, meta, make) => BLOCKS.push({ key, meta, make });

// ---------------------------------------------------------------------------------------------------------------- 1. table
def('table-rectangular', { name: 'Parametric table, rectangular', kind: 'furniture', category: 'furniture/tables', ifc: 'IfcFurniture', height: 740,
  description: 'A rectangular table in plan. Drag the two arrows, or type a width and a depth: 600 to 3000 by 400 to 1500, in steps of 50.' }, () => {
  const b = board(), top = b.rect(O, 0, 0, 1500, 750), label = b.text(T, 60, 60, 70, '1500 x 750');
  return { b, params: [len('Width', 1500, 600, 3000, 50), len('Depth', 750, 400, 1500, 50)],
    acts: [stretchX([top], 1499, 'Width - 1500'), stretchY([top], 749, 'Depth - 750'), { t: 'label', key: label, text: '{Width} x {Depth}' }],
    grips: [gx('Width', 'Width', 'Width', 'Depth / 2'), gy('Depth', 'Depth', 'Width / 2', 'Depth')], size: [1500, 750] };
});

// ---------------------------------------------------------------------------------------------------------------- 2. L desk
def('desk-l-shaped', { name: 'Parametric desk, L-shaped', kind: 'furniture', category: 'furniture/desks', ifc: 'IfcFurniture', height: 740,
  description: 'An L-shaped desk in plan: main top and a return. Four sizes, and a flip grip that puts the return on the other hand.' }, () => {
  const b = board();
  const top = b.poly(O, [[0, 0], [1000, 0], [1000, -1200], [1600, -1200], [1600, 800], [0, 800]]);
  const mirror = { t: 'mirror', when: 'Left', x0: 'Width / 2', y0: '0', x1: 'Width / 2', y1: '1' };
  return { b, params: [len('Width', 1600, 1200, 2400, 50), len('Depth', 800, 600, 1000, 50), len('ReturnWidth', 600, 400, 900, 50), len('ReturnLength', 1200, 600, 2000, 50), yesno('Left', 'The return on the left hand')],
    acts: [
      { t: 'stretch', keys: [top], x0: 999, y0: -BIG, x1: 1001, y1: BIG, dx: '600 - ReturnWidth', dy: '0' },
      stretchX([top], 1, 'Width - 1600'), stretchY([top], 799, 'Depth - 800'),
      { t: 'stretch', keys: [top], x0: -BIG, y0: -BIG, x1: BIG, y1: -1, dx: '0', dy: '1200 - ReturnLength' },
      mirror],
    grips: [gx('Width', 'Width', 'Width', 'Depth / 2'), gy('Depth', 'Depth', 'Width / 2', 'Depth'),
      { t: 'linear', name: 'Return length', param: 'ReturnLength', x: 'if(Left, ReturnWidth / 2, Width - ReturnWidth / 2)', y: '-ReturnLength', ax: 0, ay: -1 },
      { t: 'flip', name: 'Left or right hand', param: 'Left', x: 'Width / 2', y: 'Depth / 2' }], size: [1600, 2000] };
});

// ---------------------------------------------------------------------------------------------------------------- 3. single door
def('door-single-swing', { name: 'Parametric door, single swing', kind: 'door', category: 'openings/doors', ifc: 'IfcDoor', height: 2040,
  description: 'A single swing door in plan. Width from a list of leaf sizes, wall thickness, opening angle, and two flips: hinge side and swing side.' }, () => {
  const b = board();
  const j1 = b.line(O, 0, -75, 0, 75), j2 = b.line(O, 900, -75, 900, 75), leaf = b.line(O, 0, 75, 0, 975), swing = b.arc(D, 0, 75, 900, 0, 90);
  const all = [j1, j2, leaf, swing];
  return { b, params: [pick('Width', 900, [600, 700, 750, 800, 850, 900, 1000, 1100, 1200]), len('Wall', 150, 50, 500, 5, 'Wall thickness'),
    { name: 'Angle', expr: '90', kind: 'angle', min: 15, max: 180, step: 15 }, yesno('HingeRight', 'Hinge on the right'), yesno('SwingOut', 'Swing to the other side')],
    acts: [
      { t: 'set', key: j1, f: { y1: '-Wall / 2', y2: 'Wall / 2' } },
      { t: 'set', key: j2, f: { x1: 'Width', x2: 'Width', y1: '-Wall / 2', y2: 'Wall / 2' } },
      { t: 'set', key: leaf, f: { y1: 'Wall / 2', x2: 'Width * cos(Angle)', y2: 'Wall / 2 + Width * sin(Angle)' } },
      { t: 'set', key: swing, f: { cy: 'Wall / 2', r: 'Width', a0: '0', a1: 'Angle' } },
      { t: 'mirror', keys: all, when: 'HingeRight', x0: 'Width / 2', y0: '0', x1: 'Width / 2', y1: '1' },
      { t: 'mirror', keys: all, when: 'SwingOut', x0: '0', y0: '0', x1: '1', y1: '0' }],
    grips: [
      { t: 'list', name: 'Width', param: 'Width', x: 'Width / 2', y: '0' },
      { t: 'angle', name: 'Opening angle', param: 'Angle', x: 'if(HingeRight, Width - Width * cos(Angle), Width * cos(Angle))', y: 'if(SwingOut, -1, 1) * (Wall / 2 + Width * sin(Angle))',
        cx: 'if(HingeRight, Width, 0)', cy: 'if(SwingOut, -1, 1) * Wall / 2', a0: 'if(HingeRight, 180, 0)', s: 'if(HingeRight, -1, 1) * if(SwingOut, -1, 1)' },
      { t: 'flip', name: 'Hinge side', param: 'HingeRight', x: 'Width * 0.25', y: '0' },
      { t: 'flip', name: 'Swing side', param: 'SwingOut', x: 'Width * 0.75', y: '0' }], size: [900, 1050] };
});

// ---------------------------------------------------------------------------------------------------------------- 4. double door
def('door-double-swing', { name: 'Parametric door, double swing', kind: 'door', category: 'openings/doors', ifc: 'IfcDoor', height: 2040,
  description: 'A pair of equal swing doors in plan: overall width, wall thickness, opening angle and a flip for the swing side.' }, () => {
  const b = board();
  const j1 = b.line(O, 0, -75, 0, 75), j2 = b.line(O, 1800, -75, 1800, 75);
  const l1 = b.line(O, 0, 75, 0, 975), a1 = b.arc(D, 0, 75, 900, 0, 90), l2 = b.line(O, 1800, 75, 1800, 975), a2 = b.arc(D, 1800, 75, 900, 90, 180);
  const all = [j1, j2, l1, a1, l2, a2];
  return { b, params: [len('Width', 1800, 1200, 2400, 100), len('Wall', 150, 50, 500, 5, 'Wall thickness'), { name: 'Angle', expr: '90', kind: 'angle', min: 15, max: 180, step: 15 }, yesno('SwingOut', 'Swing to the other side')],
    acts: [
      { t: 'set', key: j1, f: { y1: '-Wall / 2', y2: 'Wall / 2' } },
      { t: 'set', key: j2, f: { x1: 'Width', x2: 'Width', y1: '-Wall / 2', y2: 'Wall / 2' } },
      { t: 'set', key: l1, f: { y1: 'Wall / 2', x2: 'Width / 2 * cos(Angle)', y2: 'Wall / 2 + Width / 2 * sin(Angle)' } },
      { t: 'set', key: a1, f: { cy: 'Wall / 2', r: 'Width / 2', a0: '0', a1: 'Angle' } },
      { t: 'set', key: l2, f: { x1: 'Width', y1: 'Wall / 2', x2: 'Width - Width / 2 * cos(Angle)', y2: 'Wall / 2 + Width / 2 * sin(Angle)' } },
      { t: 'set', key: a2, f: { cx: 'Width', cy: 'Wall / 2', r: 'Width / 2', a0: '180 - Angle', a1: '180' } },
      { t: 'mirror', keys: all, when: 'SwingOut', x0: '0', y0: '0', x1: '1', y1: '0' }],
    grips: [gx('Width', 'Width', 'Width', '0'),
      { t: 'angle', name: 'Opening angle', param: 'Angle', x: 'Width / 2 * cos(Angle)', y: 'if(SwingOut, -1, 1) * (Wall / 2 + Width / 2 * sin(Angle))', cx: '0', cy: 'if(SwingOut, -1, 1) * Wall / 2', s: 'if(SwingOut, -1, 1)' },
      { t: 'flip', name: 'Swing side', param: 'SwingOut', x: 'Width / 2', y: '0' }], size: [1800, 1050] };
});

// ---------------------------------------------------------------------------------------------------------------- 5. window
def('window-plan', { name: 'Parametric window, plan', kind: 'window', category: 'openings/windows', ifc: 'IfcWindow', height: 1200,
  description: 'A window in plan: frame in the wall thickness with two glass lines, and a centre mullion once it is wider than 1200.' }, () => {
  const b = board();
  const frame = b.rect(O, 0, -75, 1200, 75), g1 = b.line(D, 0, -15, 1200, -15), g2 = b.line(D, 0, 15, 1200, 15), mull = b.line(O, 600, -75, 600, 75);
  return { b, params: [len('Width', 1200, 300, 3600, 50), len('Wall', 150, 50, 500, 5, 'Wall thickness')],
    acts: [rectSet(frame, '0', '-Wall / 2', 'Width', 'Wall / 2'), { t: 'set', key: g1, f: { x2: 'Width' } }, { t: 'set', key: g2, f: { x2: 'Width' } },
      { t: 'set', key: mull, f: { x1: 'Width / 2', x2: 'Width / 2', y1: '-Wall / 2', y2: 'Wall / 2' } }, { t: 'show', keys: [mull], when: 'Width > 1200' }],
    grips: [gx('Width', 'Width', 'Width', '0'), gy('Wall thickness', 'Wall', 'Width / 4', 'Wall / 2', { m: 2 })], size: [1200, 150] };
});

// ---------------------------------------------------------------------------------------------------------------- 6. parking row
def('parking-row', { name: 'Parametric parking row', kind: 'symbol', category: 'site/vehicles', ifc: 'IfcAnnotation',
  description: 'A row of right-angle parking stalls. Drag the end to add or remove stalls; stall width and length are sizes of their own.' }, () => {
  const b = board();
  const first = b.line(O, 0, 0, 0, 5000), stall = b.line(O, 2500, 0, 2500, 5000), back = b.line(O, 0, 5000, 15000, 5000), label = b.text(T, 100, 5200, 250, '6 stalls');
  return { b, params: [count('Stalls', 6, 1, 80), len('StallWidth', 2500, 2300, 3600, 50), len('Length', 5000, 4500, 6500, 100)],
    acts: [{ t: 'set', key: first, f: { y2: 'Length' } }, { t: 'set', key: stall, f: { x1: 'StallWidth', x2: 'StallWidth', y2: 'Length' } },
      { t: 'array', keys: [stall], n: 'Stalls', dx: 'StallWidth', dy: '0' },
      { t: 'set', key: back, f: { x2: 'Stalls * StallWidth', y1: 'Length', y2: 'Length' } },
      { t: 'set', key: label, f: { y: 'Length + 200' } }, { t: 'label', key: label, text: '{Stalls} stalls at {StallWidth}' }],
    grips: [gx('Stalls', 'Stalls', 'Stalls * StallWidth', 'Length / 2', { m: '1 / StallWidth' }), gy('Length', 'Length', 'StallWidth / 2', 'Length')], size: [15000, 5000] };
});

// ---------------------------------------------------------------------------------------------------------------- 7. stair run
def('stair-run', { name: 'Parametric stair run, plan', kind: 'symbol', category: 'architecture/circulation', ifc: 'IfcAnnotation',
  description: 'A straight stair in plan: risers, going and width. The treads, the walking line and the "UP" note follow.' }, () => {
  const b = board();
  const out = b.rect(O, 0, 0, 3080, 1000), tread = b.line(O, 280, 0, 280, 1000), walk = b.line(D, 140, 500, 2940, 500);
  const h1 = b.line(D, 2940, 500, 2790, 560), h2 = b.line(D, 2940, 500, 2790, 440), label = b.text(T, 140, 560, 120, 'UP 12R');
  return { b, params: [count('Risers', 12, 2, 40), len('Going', 280, 220, 400, 5), len('Width', 1000, 600, 3000, 50), derived('Run', '(Risers - 1) * Going', 'length', 'Worked out: the plan length')],
    acts: [rectSet(out, '0', '0', 'Run', 'Width'), { t: 'set', key: tread, f: { x1: 'Going', x2: 'Going', y2: 'Width' } }, { t: 'array', keys: [tread], n: 'Risers - 2', dx: 'Going', dy: '0' },
      { t: 'set', key: walk, f: { x1: 'Going / 2', y1: 'Width / 2', x2: 'Run - Going / 2', y2: 'Width / 2' } },
      { t: 'set', key: h1, f: { x1: 'Run - Going / 2', y1: 'Width / 2', x2: 'Run - Going / 2 - 150', y2: 'Width / 2 + 60' } },
      { t: 'set', key: h2, f: { x1: 'Run - Going / 2', y1: 'Width / 2', x2: 'Run - Going / 2 - 150', y2: 'Width / 2 - 60' } },
      { t: 'set', key: label, f: { x: 'Going / 2', y: 'Width / 2 + 60' } }, { t: 'label', key: label, text: 'UP {Risers}R' }],
    grips: [gx('Risers', 'Risers', 'Run', 'Width / 2', { m: '1 / Going' }), gy('Width', 'Width', 'Run / 2', 'Width')], size: [3080, 1000] };
});

// ---------------------------------------------------------------------------------------------------------------- 8. cabinet run
def('cabinet-run', { name: 'Parametric base cabinet run', kind: 'furniture', category: 'casework/base', ifc: 'IfcFurniture', height: 900,
  description: 'A run of base cabinets in plan, back to the wall: number of units, unit width from a list, depth, and a worktop that overhangs the front by 20.' }, () => {
  const b = board();
  const unit = b.rect(O, 0, -580, 600, 0), top = b.rect(D, 0, -600, 1800, 0), label = b.text(T, 60, -200, 70, '3 x 600');
  return { b, params: [count('Units', 3, 1, 30), pick('UnitWidth', 600, [300, 400, 450, 500, 600, 800, 900, 1000]), len('Depth', 580, 300, 700, 10)],
    acts: [rectSet(unit, '0', '-Depth', 'UnitWidth', '0'), { t: 'array', keys: [unit], n: 'Units', dx: 'UnitWidth', dy: '0' },
      rectSet(top, '0', '-Depth - 20', 'Units * UnitWidth', '0'), { t: 'label', key: label, text: '{Units} x {UnitWidth}' }],
    grips: [gx('Units', 'Units', 'Units * UnitWidth', '-Depth / 2', { m: '1 / UnitWidth' }), gy('Depth', 'Depth', 'Units * UnitWidth / 2', '-Depth - 20', { ay: -1 }),
      { t: 'list', name: 'Unit width', param: 'UnitWidth', x: 'UnitWidth / 2', y: '-Depth / 2' }], size: [1800, 600] };
});

// ---------------------------------------------------------------------------------------------------------------- 9. shelving elevation
def('shelving-elevation', { name: 'Parametric shelving unit, elevation', kind: 'furniture', category: 'furniture/storage', ifc: 'IfcFurniture', height: 1800,
  description: 'A shelving unit seen from the front: width, height, board thickness and a number of shelves spaced evenly. The clear gap is worked out and written on it.' }, () => {
  const b = board();
  const outer = b.rect(O, 0, 0, 900, 1800), inner = b.rect(O, 18, 18, 882, 1782), shelf = b.rect(O, 18, 356.4, 882, 374.4), label = b.text(T, 60, 60, 50, 'gap 338');
  return { b, params: [len('Width', 900, 300, 2400, 50), len('Height', 1800, 400, 2700, 50), count('Shelves', 4, 0, 20), pick('Board', 18, [12, 15, 16, 18, 19, 22, 25]),
    derived('Gap', '(Height - 2 * Board - Shelves * Board) / (Shelves + 1)', 'length', 'Worked out: the clear height between boards')],
    acts: [rectSet(outer, '0', '0', 'Width', 'Height'), rectSet(inner, 'Board', 'Board', 'Width - Board', 'Height - Board'),
      rectSet(shelf, 'Board', 'Board + Gap', 'Width - Board', 'Board + Gap + Board'), { t: 'array', keys: [shelf], n: 'Shelves', dx: '0', dy: 'Gap + Board' },
      { t: 'set', key: label, f: { x: 'Board + 40', y: 'Board + 40' } }, { t: 'label', key: label, text: 'gap {Gap:0}' }],
    grips: [gx('Width', 'Width', 'Width', 'Height / 2'), gy('Height', 'Height', 'Width / 2', 'Height')], size: [900, 1800] };
});

// ---------------------------------------------------------------------------------------------------------------- 10. hex head, top view
def('hex-head-top', { name: 'Parametric hexagon head screw, top view', kind: 'symbol', category: 'machine/fasteners', ifc: 'IfcMechanicalFastener',
  description: 'A hexagon head seen from above, with a size table: M5 to M24, across-flats widths as in ISO 4017. Choose the size from the triangle grip.' }, () => {
  const b = board(), s3 = Math.sqrt(3);
  const hex = b.poly(O, [0, 1, 2, 3, 4, 5].map((i) => [r3(16 / s3 * Math.cos(i * Math.PI / 3)), r3(16 / s3 * Math.sin(i * Math.PI / 3))]));
  const cham = b.circle(D, 0, 0, 7.6), thread = b.circle(D, 0, 0, 5), cx = b.line(C, -12, 0, 12, 0), cy = b.line(C, 0, -12, 0, 12);
  const f = {};
  for (let i = 0; i < 6; i++) { f['x' + i] = `AcrossFlats * ${r3(Math.cos(i * Math.PI / 3) / s3 * 1000) / 1000}`; f['y' + i] = `AcrossFlats * ${r3(Math.sin(i * Math.PI / 3) / s3 * 1000) / 1000}`; }
  const rows = [['M5', 5, 8], ['M6', 6, 10], ['M8', 8, 13], ['M10', 10, 16], ['M12', 12, 18], ['M16', 16, 24], ['M20', 20, 30], ['M24', 24, 36]];
  return { b, params: [{ name: 'Thread', expr: '10', kind: 'length', min: 1, max: 100, note: 'Nominal thread diameter' }, { name: 'AcrossFlats', expr: '16', kind: 'length', min: 2, max: 200, note: 'Width across the flats' }],
    acts: [{ t: 'set', key: hex, f }, { t: 'set', key: cham, f: { r: 'AcrossFlats * 0.475' } }, { t: 'set', key: thread, f: { r: 'Thread / 2' } },
      { t: 'set', key: cx, f: { x1: '-AcrossFlats * 0.75', x2: 'AcrossFlats * 0.75' } }, { t: 'set', key: cy, f: { y1: '-AcrossFlats * 0.75', y2: 'AcrossFlats * 0.75' } }],
    tables: [{ name: 'Size', cols: ['Thread', 'AcrossFlats'], rows: rows.map(([name, d, af]) => ({ name, vals: [String(d), String(af)] })) }],
    grips: [{ t: 'list', name: 'Size', table: 'Size', x: 'AcrossFlats * 0.6', y: 'AcrossFlats * 0.6' }], size: [18.5, 16] };
});

// ---------------------------------------------------------------------------------------------------------------- 11. slotted hole
def('slotted-hole', { name: 'Parametric slotted hole', kind: 'symbol', category: 'machine/mechanisms', ifc: 'IfcAnnotation',
  description: 'A slot with round ends: the distance between the two centres and the slot width. The round ends stay round as it stretches.' }, () => {
  const b = board();
  const slot = b.poly(O, [[0, -6], [40, -6, 1], [40, 6], [0, 6, 1]]), axis = b.line(C, -10, 0, 50, 0), c1 = b.line(C, 0, -10, 0, 10), c2 = b.line(C, 40, -10, 40, 10);
  return { b, params: [len('Length', 40, 1, 2000, 1, 'Between the two centres'), len('Width', 12, 2, 200, 1)],
    acts: [{ t: 'set', key: slot, f: { x1: 'Length', x2: 'Length', y0: '-Width / 2', y1: '-Width / 2', y2: 'Width / 2', y3: 'Width / 2' } },
      { t: 'set', key: axis, f: { x1: '-Width / 2 - 4', x2: 'Length + Width / 2 + 4' } },
      { t: 'set', key: c1, f: { y1: '-Width / 2 - 4', y2: 'Width / 2 + 4' } }, { t: 'set', key: c2, f: { x1: 'Length', x2: 'Length', y1: '-Width / 2 - 4', y2: 'Width / 2 + 4' } }],
    grips: [gx('Length', 'Length', 'Length + Width / 2', '0'), gy('Width', 'Width', 'Length / 2', 'Width / 2', { m: 2 })], size: [52, 12] };
});

// ---------------------------------------------------------------------------------------------------------------- 12. base plate
def('base-plate-holes', { name: 'Parametric base plate with hole pattern', kind: 'symbol', category: 'structural/steel', ifc: 'IfcPlate',
  description: 'A rectangular plate with a grid of holes: plate size, edge distance, holes each way and hole diameter. The spacing is worked out.' }, () => {
  const b = board();
  const plate = b.rect(O, 0, 0, 400, 300), hole = b.circle(O, 50, 50, 11), label = b.text(T, 72, 139, 22, '400 x 300, 2 x 2 holes 22');
  return { b, params: [len('Width', 400, 100, 3000, 10), len('Height', 300, 100, 3000, 10), len('Edge', 50, 15, 500, 5, 'Hole centre to plate edge'),
    count('HolesX', 2, 1, 30), count('HolesY', 2, 1, 30), pick('HoleDia', 22, [10, 12, 14, 18, 22, 26, 30, 33, 36]),
    derived('PitchX', '(Width - 2 * Edge) / max(HolesX - 1, 1)', 'length', 'Worked out'), derived('PitchY', '(Height - 2 * Edge) / max(HolesY - 1, 1)', 'length', 'Worked out')],
    acts: [stretchX([plate], 399, 'Width - 400'), stretchY([plate], 299, 'Height - 300'),
      { t: 'set', key: hole, f: { cx: 'if(HolesX > 1, Edge, Width / 2)', cy: 'if(HolesY > 1, Edge, Height / 2)', r: 'HoleDia / 2' } },
      { t: 'array', keys: [hole], n: 'HolesX', dx: 'PitchX', dy: '0', rows: 'HolesY', rdx: '0', rdy: 'PitchY' },
      { t: 'set', key: label, f: { x: 'Edge + HoleDia', y: 'Height / 2 - 11' } }, { t: 'label', key: label, text: '{Width} x {Height}, {HolesX} x {HolesY} holes {HoleDia}' }],
    grips: [gx('Width', 'Width', 'Width', 'Height / 2'), gy('Height', 'Height', 'Width / 2', 'Height'), { t: 'list', name: 'Hole diameter', param: 'HoleDia', x: '0', y: '0' }], size: [400, 300] };
});

// ---------------------------------------------------------------------------------------------------------------- 13. round flange
def('flange-round', { name: 'Parametric round flange, face view', kind: 'symbol', category: 'piping/fittings', ifc: 'IfcPipeFitting',
  description: 'A round flange seen face on: outside diameter, bore, bolt circle, number of holes and hole diameter. Generic sizes: check your flange standard for real ones.' }, () => {
  const b = board();
  const od = b.circle(O, 0, 0, 110), bore = b.circle(O, 0, 0, 50), bc = b.circle(C, 0, 0, 90), hole = b.circle(O, 90, 0, 9), ax = b.line(C, -125, 0, 125, 0), ay = b.line(C, 0, -125, 0, 125);
  return { b, params: [len('Outside', 220, 40, 4000, 5, 'Outside diameter'), len('Bore', 100, 5, 3900, 1), len('BoltCircle', 180, 20, 3950, 5), count('Holes', 8, 2, 72), pick('HoleDia', 18, [9, 11, 14, 18, 22, 26, 30, 33, 36, 39])],
    acts: [{ t: 'set', key: od, f: { r: 'Outside / 2' } }, { t: 'set', key: bore, f: { r: 'Bore / 2' } }, { t: 'set', key: bc, f: { r: 'BoltCircle / 2' } },
      { t: 'set', key: hole, f: { cx: 'BoltCircle / 2', r: 'HoleDia / 2' } }, { t: 'rotate', keys: [hole], a: '180 / Holes', cx: '0', cy: '0' },
      { t: 'polar', keys: [hole], n: 'Holes', cx: '0', cy: '0', a: '360 / Holes' },
      { t: 'set', key: ax, f: { x1: '-Outside / 2 - 15', x2: 'Outside / 2 + 15' } }, { t: 'set', key: ay, f: { y1: '-Outside / 2 - 15', y2: 'Outside / 2 + 15' } }],
    grips: [gx('Outside diameter', 'Outside', 'Outside / 2', '0', { m: 2 }), gy('Bolt circle', 'BoltCircle', '0', 'BoltCircle / 2', { m: 2 }), gx('Bore', 'Bore', '-Bore / 2', '0', { ax: -1, m: 2 })], size: [220, 220] };
});

// ---------------------------------------------------------------------------------------------------------------- 14. north arrow
def('north-arrow', { name: 'Parametric north arrow', kind: 'symbol', category: 'symbols/annotation', ifc: 'IfcAnnotation',
  description: 'A north arrow: drag the round grip at its tip to turn it, and set its radius from a list or by typing.' }, () => {
  const b = board();
  const ring = b.circle(O, 0, 0, 300), arrow = b.poly(O, [[0, 300], [90, -210], [0, -120], [-90, -210]]), half = b.line(D, 0, 300, 0, -120), n = b.text(T, -45, 330, 110, 'N');
  const all = [ring, arrow, half, n];
  return { b, params: [{ name: 'North', expr: '0', kind: 'angle', min: 0, max: 359, step: 1, note: 'Turn of north from straight up, anticlockwise' }, pick('Radius', 300, [100, 150, 200, 300, 500, 750, 1000, 1500, 2000])],
    acts: [{ t: 'scale', keys: all, s: 'Radius / 300', cx: '0', cy: '0' }, { t: 'rotate', keys: all, a: 'North', cx: '0', cy: '0' }],
    grips: [{ t: 'angle', name: 'North', param: 'North', x: 'Radius * cos(North + 90)', y: 'Radius * sin(North + 90)', cx: '0', cy: '0', a0: 90 }, { t: 'list', name: 'Radius', param: 'Radius', x: '0', y: '0' }], size: [600, 740] };
});

// ---------------------------------------------------------------------------------------------------------------- 15. grid bubble
def('grid-bubble', { name: 'Parametric grid line with bubble', kind: 'symbol', category: 'symbols/annotation', ifc: 'IfcAnnotation',
  description: 'A grid line with its bubble: the line length, the bubble radius, and a flip that moves the bubble to the other end.' }, () => {
  const b = board();
  const line = b.line(C, 0, 0, 6000, 0), bubble = b.circle(O, -300, 0, 300), mark = b.text(T, -405, -105, 210, 'A');
  return { b, params: [len('Length', 6000, 500, 200000, 100), pick('Radius', 300, [150, 200, 250, 300, 400, 500, 750]), yesno('FarEnd', 'Bubble at the far end')],
    acts: [{ t: 'set', key: line, f: { x2: 'Length' } }, { t: 'set', key: bubble, f: { cx: 'if(FarEnd, Length + Radius, -Radius)', r: 'Radius' } },
      { t: 'set', key: mark, f: { x: 'if(FarEnd, Length + Radius, -Radius) - Radius * 0.35', y: '-Radius * 0.35', h: 'Radius * 0.7' } }],
    grips: [gx('Length', 'Length', 'Length', '0'), { t: 'flip', name: 'Bubble end', param: 'FarEnd', x: 'Length / 2', y: '0' }, { t: 'list', name: 'Radius', param: 'Radius', x: 'if(FarEnd, Length + Radius, -Radius)', y: 'Radius' }], size: [6600, 600] };
});

// ---------------------------------------------------------------------------------------------------------------- 16. break line
def('break-line', { name: 'Parametric break line', kind: 'symbol', category: 'symbols/annotation', ifc: 'IfcAnnotation',
  description: 'A break line: the zigzag stays in the middle while the line stretches. The zigzag size is a size of its own.' }, () => {
  const b = board();
  const l1 = b.line(O, 0, 0, 460, 0), zig = b.poly(O, [[460, 0], [480, 60], [520, -60], [540, 0]], false), l2 = b.line(O, 540, 0, 1000, 0);
  return { b, params: [len('Length', 1000, 100, 100000, 10), len('Zig', 60, 5, 2000, 5, 'Height of the zigzag')],
    acts: [{ t: 'set', key: l1, f: { x2: 'Length / 2 - Zig * 2 / 3' } },
      { t: 'set', key: zig, f: { x0: 'Length / 2 - Zig * 2 / 3', x1: 'Length / 2 - Zig / 3', y1: 'Zig', x2: 'Length / 2 + Zig / 3', y2: '-Zig', x3: 'Length / 2 + Zig * 2 / 3' } },
      { t: 'set', key: l2, f: { x1: 'Length / 2 + Zig * 2 / 3', x2: 'Length' } }],
    grips: [gx('Length', 'Length', 'Length', '0'), gy('Zigzag height', 'Zig', 'Length / 2 - Zig / 3', 'Zig')], size: [1000, 120] };
});

// ---------------------------------------------------------------------------------------------------------------- 17. IPE section
def('ipe-section', { name: 'Parametric I-section (IPE), cross-section', kind: 'symbol', category: 'structural/steel', ifc: 'IfcBeam',
  description: 'An I-section drawn from its five sizes, root radius included, with a size table of six IPE sections (EN 10365 nominal sizes). Type your own sizes for any other I-section.' }, () => {
  const b = board(), q = -0.41421356;
  // counter-clockwise from the bottom left corner; the four root fillets are the arcs
  const P = (H, B, TW, TF, R) => [[-B / 2, -H / 2], [B / 2, -H / 2], [B / 2, -H / 2 + TF], [TW / 2 + R, -H / 2 + TF, q], [TW / 2, -H / 2 + TF + R], [TW / 2, H / 2 - TF - R, q], [TW / 2 + R, H / 2 - TF],
    [B / 2, H / 2 - TF], [B / 2, H / 2], [-B / 2, H / 2], [-B / 2, H / 2 - TF], [-TW / 2 - R, H / 2 - TF, q], [-TW / 2, H / 2 - TF - R], [-TW / 2, -H / 2 + TF + R, q], [-TW / 2 - R, -H / 2 + TF], [-B / 2, -H / 2 + TF]];
  const F = [['-B / 2', '-H / 2'], ['B / 2', '-H / 2'], ['B / 2', '-H / 2 + TF'], ['TW / 2 + R', '-H / 2 + TF'], ['TW / 2', '-H / 2 + TF + R'], ['TW / 2', 'H / 2 - TF - R'], ['TW / 2 + R', 'H / 2 - TF'],
    ['B / 2', 'H / 2 - TF'], ['B / 2', 'H / 2'], ['-B / 2', 'H / 2'], ['-B / 2', 'H / 2 - TF'], ['-TW / 2 - R', 'H / 2 - TF'], ['-TW / 2', 'H / 2 - TF - R'], ['-TW / 2', '-H / 2 + TF + R'], ['-TW / 2 - R', '-H / 2 + TF'], ['-B / 2', '-H / 2 + TF']];
  const sec = b.poly(O, P(200, 100, 5.6, 8.5, 12).map((p) => p.map(r3))), cx = b.line(C, -65, 0, 65, 0), cy = b.line(C, 0, -115, 0, 115);
  const f = {};
  F.forEach(([x, y], i) => { f['x' + i] = x; f['y' + i] = y; });
  const rows = [['IPE 100', 100, 55, 4.1, 5.7, 7], ['IPE 160', 160, 82, 5, 7.4, 9], ['IPE 200', 200, 100, 5.6, 8.5, 12], ['IPE 240', 240, 120, 6.2, 9.8, 15], ['IPE 300', 300, 150, 7.1, 10.7, 15], ['IPE 400', 400, 180, 8.6, 13.5, 21]];
  return { b, params: [{ name: 'H', expr: '200', kind: 'length', min: 20, max: 2000, note: 'Depth of the section' }, { name: 'B', expr: '100', kind: 'length', min: 10, max: 1000, note: 'Flange width' },
    { name: 'TW', expr: '5.6', kind: 'length', min: 1, max: 100, note: 'Web thickness' }, { name: 'TF', expr: '8.5', kind: 'length', min: 1, max: 200, note: 'Flange thickness' }, { name: 'R', expr: '12', kind: 'length', min: 0.1, max: 100, note: 'Root radius' }],
    acts: [{ t: 'set', key: sec, f }, { t: 'set', key: cx, f: { x1: '-B / 2 - 15', x2: 'B / 2 + 15' } }, { t: 'set', key: cy, f: { y1: '-H / 2 - 15', y2: 'H / 2 + 15' } }],
    tables: [{ name: 'Section', cols: ['H', 'B', 'TW', 'TF', 'R'], rows: rows.map(([name, ...v]) => ({ name, vals: v.map(String) })) }],
    grips: [{ t: 'list', name: 'Section', table: 'Section', x: 'B / 2', y: 'H / 2' }], size: [100, 200] };
});

// ---------------------------------------------------------------------------------------------------------------- 18. bed
def('bed', { name: 'Parametric bed', kind: 'furniture', category: 'furniture/beds', ifc: 'IfcFurniture', height: 550,
  description: 'A bed in plan with a size table (twin, full, queen, king: the usual North American mattress sizes) and its own width and length. One pillow below 1200 wide, two from there up.' }, () => {
  const b = board();
  const mat = b.rect(O, 0, 0, 1525, 2030), fold = b.line(D, 0, 1430, 1525, 1430), p1 = b.rect(D, 100, 1580, 712.5, 1930), p2 = b.rect(D, 812.5, 1580, 1425, 1930);
  return { b, params: [len('Width', 1525, 700, 2200, 5), len('Length', 2030, 1500, 2300, 5), derived('Pillow', 'if(Width < 1200, Width - 200, (Width - 300) / 2)', 'length', 'Worked out: pillow width')],
    acts: [rectSet(mat, '0', '0', 'Width', 'Length'), { t: 'set', key: fold, f: { x2: 'Width', y1: 'Length - 600', y2: 'Length - 600' } },
      rectSet(p1, '100', 'Length - 450', '100 + Pillow', 'Length - 100'), rectSet(p2, '200 + Pillow', 'Length - 450', '200 + 2 * Pillow', 'Length - 100'), { t: 'show', keys: [p2], when: 'Width >= 1200' }],
    tables: [{ name: 'Size', cols: ['Width', 'Length'], rows: [['Twin', 990, 1905], ['Full', 1370, 1905], ['Queen', 1525, 2030], ['King', 1930, 2030]].map(([name, w, l]) => ({ name, vals: [String(w), String(l)] })) }],
    grips: [{ t: 'list', name: 'Size', table: 'Size', x: 'Width / 2', y: 'Length / 2' }, gx('Width', 'Width', 'Width', 'Length / 2'), gy('Length', 'Length', 'Width / 2', 'Length')], size: [1525, 2030] };
});

// ---------------------------------------------------------------------------------------------------------------- 19. conference table
def('conference-table', { name: 'Parametric conference table with chairs', kind: 'furniture', category: 'furniture/tables', ifc: 'IfcFurniture', height: 740,
  description: 'A conference table that seats itself: stretch the table and chairs are added along both sides (one every 750 or so), plus one at each end.' }, () => {
  const b = board();
  const top = b.rect(O, 0, 0, 3000, 1200), ch = (x, y) => b.rect(D, x - 225, y - 225, x + 225, y + 225);
  const c1 = ch(375, -330), c2 = ch(375, 1530), e1 = ch(-330, 600), e2 = ch(3330, 600), label = b.text(T, 80, 80, 90, 'seats 10');
  const sq = (key, x, y) => rectSet(key, `${x} - 225`, `${y} - 225`, `${x} + 225`, `${y} + 225`);
  return { b, params: [len('Length', 3000, 1500, 9000, 50), len('Width', 1200, 800, 2000, 50), derived('PerSide', 'max(floor(Length / 750), 1)', 'count', 'Worked out: chairs along one side'),
    derived('Pitch', 'Length / PerSide', 'length', 'Worked out'), derived('Seats', '2 * PerSide + 2', 'count', 'Worked out')],
    acts: [rectSet(top, '0', '0', 'Length', 'Width'), sq(c1, 'Pitch / 2', '-330'), sq(c2, 'Pitch / 2', '(Width + 330)'), { t: 'array', keys: [c1, c2], n: 'PerSide', dx: 'Pitch', dy: '0' },
      sq(e1, '-330', 'Width / 2'), sq(e2, '(Length + 330)', 'Width / 2'), { t: 'label', key: label, text: 'seats {Seats}' }],
    grips: [gx('Length', 'Length', 'Length', 'Width / 4'), gy('Width', 'Width', 'Length / 2', 'Width')], size: [3000, 1200] };
});

// ---------------------------------------------------------------------------------------------------------------- 20. receptacle symbol
def('receptacle-symbol', { name: 'Parametric receptacle symbol', kind: 'symbol', category: 'symbols/electrical', ifc: 'IfcAnnotation',
  description: 'An electrical receptacle symbol with visibility states (duplex, single, quadruplex, ground fault, weatherproof) and a size for the drawing scale.' }, () => {
  const b = board();
  const ring = b.circle(O, 0, 0, 100), tail = b.line(O, 0, -100, 0, -200);
  const a = b.line(O, -40, -92, -40, 92), c = b.line(O, 40, -92, 40, 92), s = b.line(O, 0, -100, 0, 100), h1 = b.line(O, -92, -40, 92, -40), h2 = b.line(O, -92, 40, 92, 40);
  const gfi = b.text(T, 120, 20, 70, 'GFI'), wp = b.text(T, 120, 20, 70, 'WP');
  const objects = [a, c, s, h1, h2, gfi, wp];
  return { b, params: [pick('Size', 1, [0.5, 1, 1.5, 2, 3, 4, 5], 'number', 'Times the drawn size (the ring is 200 across at 1)')],
    vis: [{ name: 'Type', objects, def: 'Duplex', states: [{ name: 'Duplex', show: [a, c] }, { name: 'Single', show: [s] }, { name: 'Quadruplex', show: [a, c, h1, h2] }, { name: 'Ground fault', show: [a, c, gfi] }, { name: 'Weatherproof', show: [a, c, wp] }] }],
    acts: [{ t: 'scale', s: 'Size', cx: '0', cy: '0' }],
    grips: [{ t: 'list', name: 'Type', vis: 'Type', x: '-130 * Size', y: '130 * Size' }, { t: 'list', name: 'Size', param: 'Size', x: '130 * Size', y: '-130 * Size' }], size: [200, 300] };
});

// ---------------------------------------------------------------------------------------------------------------- write

function itemOf({ key, meta, make }) {
  const m = make();
  const [w, d] = m.size;
  const item = {
    format: 'cadcraft-library-item', format_version: 1, uuid: uuidFor(key), version: 1,
    name: meta.name, kind: meta.kind, category: meta.category, description: meta.description, maker: '', model: '',
    ifc: { class: meta.ifc, predefined: 'NOTDEFINED' },
    plan: { layers: LAYERS, entities: m.b.ents },
    body: null,
    params: { width: w, depth: d, ...(meta.height ? { height: meta.height } : {}), remarks: 'Parametric block: the sizes here are its starting sizes.' },
    source_attrs: {},
    license: { id: 'CC0-1.0' },
    dynamic: { format: 'cadcraft-parametric-block', version: 1, params: m.params, ...(m.vis ? { vis: m.vis } : {}), acts: m.acts, grips: m.grips, ...(m.tables ? { tables: m.tables } : {}) },
  };
  return item;
}

const check = process.argv.includes('--check');
const files = new Map();
const manifest = [], starter = { format: 'cadcraft-collection-copy', version: 1, slug: 'cadcraft-parametric-blocks', name: 'Parametric blocks, starter set', items: [] };
for (const blk of BLOCKS) {
  const item = itemOf(blk), text = JSON.stringify(item, null, 1) + '\n';
  files.set(path.join(OUT, blk.key + '.item.json'), text);
  manifest.push({ key: blk.key, name: item.name, file: blk.key + '.item.json', uuid: item.uuid, sha256: crypto.createHash('sha256').update(text).digest('hex'), changelog: 'First version: a parametric block drawn for the starter set.' });
  starter.items.push(item);
}
files.set(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
files.set(path.join(LAB, 'starter.json'), JSON.stringify(starter) + '\n');
let diff = 0;
for (const [file, text] of files) {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (have === text) continue;
  diff++;
  if (check) console.log('differs: ' + path.relative(ROOT, file));
  else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
}
console.log(`${BLOCKS.length} parametric blocks; ${check ? diff + ' file(s) differ' : diff + ' file(s) written'}`);
if (check && diff) process.exit(1);
export { BLOCKS, itemOf };
