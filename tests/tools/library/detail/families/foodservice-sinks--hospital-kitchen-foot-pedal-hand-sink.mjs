/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic hospital kitchen foot-pedal hand sink: wall-hung stainless basin, hands-free faucet fed through a floor pedal valve, with or
 * without wall dispensers beside it. See docs/library-objects/families/foodservice-sinks--hospital-kitchen-foot-pedal-hand-sink.md.
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const hasDisp = (v) => /with dispensers/i.test(v.name);
const inches = (v) => Number((/(\d+) in\b/i.exec(v.name) || [0, 16])[1]);

export const changelog = (v) => `Detailed model: wall-hung ${inches(v)} in stainless hand sink with a formed bowl, rolled edges, backsplash, side support brackets, gooseneck spout, basket strainer and P-trap, two supply stops, a mixing valve, supply lines and a floor pedal valve with a ribbed treadle${hasDisp(v) ? ', plus a wall soap dispenser and paper towel dispenser beside the sink' : ''}. The pedal is now piped to the spout instead of drawn with a rod. New plan symbol.`;
export const basic = null;
export const overCap = null;

const STEEL = '#c4c9ce', CHROME = '#dde1e5', DARK = '#33363a', LINE = '#9a9fa5', BRASS = '#b9bec4', BRACKET = '#9ea4aa',
  BASE = '#70767d', TREAD = '#aab0b6', CASE = '#e8eaec', PAPER = '#f7f5ee', WINDOW = '#4d6272';
const T = 2.5;   // drawn sheet thickness
const at = (loop, z) => loop.map(([x, y]) => [x, y, z]);
const arcPts = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

/** A pipe run with rounded bends through corner points. */
function bent(points, r, n) {
  const out = [points[0]];
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const lerp = (a, b, t) => a.map((c, q) => c + (b[q] - c) * t);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = points[i - 1], b = points[i + 1];
    const cut = Math.min(r, len(p, a) * 0.48, len(p, b) * 0.48);
    const s = lerp(p, a, cut / len(p, a)), e = lerp(p, b, cut / len(p, b));
    for (let k = 0; k <= n; k++) { const t = k / n; out.push(lerp(lerp(s, p, t), lerp(p, e, t), t)); }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Sizes and positions that the 3D body and the plan share. */
function layout(v) {
  const x0 = -v.w / 2, x1 = v.w / 2, y0 = -v.d, y1 = 0, z0 = v.z0, top = v.z0 + v.h;
  const sw = hasDisp(v) ? inches(v) * 25.4 : v.w;
  const sx0 = x0, sx1 = x0 + sw, cx = (sx0 + sx1) / 2;
  const rim = z0 + 864, deck = rim - 9, zf = deck - 165, sf = y1 - 40, splashTop = rim + 250;
  const bx0 = sx0 + 38, bx1 = sx1 - 38, by0 = y0 + 46, by1 = y1 - 118;
  const bowl = { bx0, bx1, by0, by1, cx, cy: (by0 + by1) / 2 + 18, R: Math.min(75, (bx1 - bx0) * 0.22) };
  const vx = cx - 95;                                  // mixing valve and pedal share this axis
  const pedal = { x: vx, hw: 62, yf: y0 + 28, yb: y0 + 218 };
  const out = { x0, x1, y0, y1, z0, top, sw, sx0, sx1, cx, rim, deck, zf, sf, splashTop, bowl, vx, pedal };
  if (hasDisp(v)) {
    const free = x1 - sx1, soapW = 105, gap = 18;
    out.soap = { x0: sx1 + gap, x1: sx1 + gap + soapW, d: 100, z0: z0 + 1040, z1: z0 + 1265 };
    const tx0 = out.soap.x1 + gap, tw = Math.min(280, x1 - tx0);
    out.towel = { x0: x1 - tw, x1, d: 118, z0: z0 + 975, z1: z0 + 975 + Math.min(340, free * 1.05) };
  }
  return out;
}

function basin(mesh, v, g) {
  const { seg } = v.detail;
  const { bowl: b, deck, zf, sf, sx0, sx1, y0, rim } = g;
  const cs = seg(6), es = seg(3), fs = seg(4), draft = 9, fr = 38, er = 10, zd = zf - 4;
  const L = (ins, z) => at(rrect(b.bx0 + ins, b.by0 + ins, b.bx1 - ins, b.by1 - ins, Math.max(b.R - ins, 4), cs), z);
  const outer = (z) => at(rrect(sx0 + 7, y0 + 7, sx1 - 7, sf + 3, 14, cs), z);
  const onDrain = (rad, z) => L(draft + fr, 0).map(([x, y]) => { const l = Math.hypot(x - b.cx, y - b.cy); return [b.cx + ((x - b.cx) / l) * rad, b.cy + ((y - b.cy) / l) * rad, z]; });
  const mid = (z) => L(draft + fr, 0).map(([x, y]) => [b.cx + (x - b.cx) * 0.55, b.cy + (y - b.cy) * 0.55, z]);
  const loops = [outer(deck)];
  for (let k = 0; k <= es; k++) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + er * Math.sin(a), deck - er + er * Math.cos(a))); }
  for (let k = 0; k <= fs; k++) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - fr * Math.cos(a), zf + fr - fr * Math.sin(a))); }
  loops.push(mid(zf), onDrain(48, zd), onDrain(38, zd), onDrain(38, zd - T), onDrain(48, zd - T), mid(zf - T));
  for (let k = fs; k >= 0; k--) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - (fr + T) * Math.cos(a), zf + fr - (fr + T) * Math.sin(a))); }
  for (let k = es; k >= 0; k--) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + (er - T) * Math.sin(a), deck - er + (er - T) * Math.cos(a))); }
  loops.push(outer(deck - T));
  mesh.part('deck and formed bowl', STEEL).loft(loops, { closeLoop: true });

  // rolled edge along the front and both ends, over a turned-down apron
  const br = 8, c = 22, k = seg(5), z = rim - br, apron = rim - 52;
  const path = [[sx0 + br, sf + 2, z],
    ...arcPts(sx0 + br + c, y0 + br + c, c, 180, 270, k).map(([x, y]) => [x, y, z]),
    ...arcPts(sx1 - br - c, y0 + br + c, c, 270, 360, k).map(([x, y]) => [x, y, z]),
    [sx1 - br, sf + 2, z]];
  mesh.part('rolled front and end edges', CHROME).sweep(path, br, seg(10));
  const skirt = mesh.part('turned-down apron', STEEL);
  const ring = (r) => [[sx0 + br - r, sf + 3],
    ...arcPts(sx0 + br + c, y0 + br + c, c + r, 180, 270, k),
    ...arcPts(sx1 - br - c, y0 + br + c, c + r, 270, 360, k),
    [sx1 - br + r, sf + 3]];
  skirt.extrude([...ring(7.5), ...ring(3.5).reverse()], 'z', apron, z);

  // backsplash with a rounded top and two fixing screws
  const q = seg(4), rr = 14;
  const prof = [[sf, apron], [g.y1, apron],
    ...arcPts(g.y1 - rr, g.splashTop - rr, rr, 0, 90, q), ...arcPts(sf + rr, g.splashTop - rr, rr, 90, 180, q)];
  mesh.part('backsplash', STEEL).extrude(prof, 'x', sx0, sx1);
  const screws = mesh.part('wall fixing screws', BASE), slots = mesh.part('screw slots', DARK);
  for (const x of [sx0 + 32, sx1 - 32]) {
    screws.cyl([x, sf - 4, g.splashTop - 34], [x, sf + 1, g.splashTop - 34], 8, 8, seg(10));
    slots.box(x - 5, sf - 4.8, g.splashTop - 35.2, x + 5, sf - 3.6, g.splashTop - 32.8);
  }

  // side support brackets: wall flange plus a gusset under the deck
  const br2 = mesh.part('side support brackets', BRACKET);
  for (const [a, s] of [[sx0 + 12, 1], [sx1 - 12, -1]]) {
    br2.extrude([[-1, deck - 240], [-1, deck - T], [-295, deck - T], [-295, deck - 30], [-262, deck - 40], [-40, deck - 225], [-24, deck - 240]], 'x', a, a + s * 4);
    br2.rbox(Math.min(a, a + s * 24), -5, deck - 240, Math.max(a, a + s * 24), 0, deck - 55, 1.5, 1);
    for (const hz of [deck - 210, deck - 90]) screws.cyl([a + s * 14, -9, hz], [a + s * 14, -4, hz], 6, 6, seg(8));
  }
}

function faucet(mesh, v, g) {
  const { seg } = v.detail;
  const { cx, sf, bowl, rim, top } = g;
  const f = mesh.part('gooseneck spout', CHROME), nuts = mesh.part('spout flange and nuts', BRASS), tip = mesh.part('aerator', BASE);
  const sr = 12, fz = rim + 125, fy = sf - 38, ya = bowl.cy + 4;
  const ar = (fy - ya) / 2, mc = fy - ar, zc = top - sr - ar;
  nuts.cyl([cx, sf - 9, fz], [cx, sf + 1, fz], 34, 34, seg(16), 4, 1);
  nuts.cyl([cx, sf - 20, fz], [cx, sf - 8, fz], 19, 19, seg(8));
  const path = bent([[cx, sf - 6, fz], [cx, fy, fz], [cx, fy, zc]], 26, seg(6));
  const n = seg(16);
  for (let i = 1; i <= n; i++) { const a = (Math.PI * i) / n; path.push([cx, mc + ar * Math.cos(a), zc + ar * Math.sin(a)]); }
  path.push([cx, ya, zc - 36]);
  f.sweep(path, sr, seg(12));
  nuts.cyl([cx, fy, fz + 24], [cx, fy, fz + 46], 16, 16, seg(14), 2.5);
  tip.cyl([cx, ya, zc - 54], [cx, ya, zc - 32], 15, 15, seg(14), 2.5);
}

function drain(mesh, v, g) {
  const { seg, level } = v.detail;
  const { bowl: { cx, cy }, zf } = g, zd = zf - 4, rs = seg(16);
  const strainer = mesh.part('basket strainer', CHROME), holes = mesh.part('strainer perforations', DARK);
  const ring = (part, prof, n) => part.loft(prof.map(([r, z]) => arcPts(cx, cy, r, 0, 360 - 360 / n, n - 1).map(([x, y]) => [x, y, z])), { closeLoop: true });
  ring(strainer, [[47, zd - 0.5], [45, zd + 3], [39, zd + 2], [35, zd - 5], [31, zd - 5], [31, zd - 9], [39, zd - 9]], rs);
  strainer.cyl([cx, cy, zd - 8], [cx, cy, zd - 3], 32, 32, rs);
  strainer.cyl([cx, cy, zd - 4], [cx, cy, zd + 7], 7, 7, seg(10), 2.5, 1);
  for (const [count, r] of [[4, 14], [8, 25]]) for (let k = 0; k < count; k++) {
    const a = (2 * Math.PI * k) / count, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
    holes.cyl([x, y, zd - 4], [x, y, zd - 2.4], 3.2, 3.2, seg(5));
  }
  const body = mesh.part('drain body and tailpiece', CHROME), trap = mesh.part('P-trap and trap arm', CHROME), nuts = mesh.part('slip nuts', BRASS);
  body.cyl([cx, cy, zd - 36], [cx, cy, zd - 7], 37, 37, rs, 3);
  const zu = g.z0 + 510, br = 52, za = g.z0 + 560;
  body.cyl([cx, cy, zu + 30], [cx, cy, zd - 34], 17, 17, seg(12));
  const path = [[cx, cy, zu + 34]], n = seg(12);
  for (let i = 0; i <= n; i++) { const a = Math.PI + (Math.PI * i) / n; path.push([cx, cy + br + br * Math.cos(a), zu + br * Math.sin(a)]); }
  path.push(...bent([[cx, cy + 2 * br, zu], [cx, cy + 2 * br, za], [cx, -3, za]], 34, seg(6)).slice(1));
  trap.sweep(path, 19, seg(12));
  for (const [y, z0] of [[cy, zu + 22], [cy + 2 * br, zu - 6]]) nuts.cyl([cx, y, z0], [cx, y, z0 + 24], 25, 25, seg(10));
  nuts.cyl([cx, cy, zd - 52], [cx, cy, zd - 34], 25, 25, seg(10));
  mesh.part('wall escutcheons', CHROME).cyl([cx, -9, za], [cx, 0, za], 36, 36, seg(16), 4, 1);
  if (level >= 2) for (const z of [zu + 48, zu + 54]) body.cyl([cx, cy, z], [cx, cy, z + 2], 18.5, 18.5, seg(16));
}

/** Stops on the wall, mixing valve, and the lines through the floor pedal valve to the spout. */
function supplies(mesh, v, g) {
  const { seg, level } = v.detail;
  const { cx, vx, z0, deck, sf, pedal } = g;
  const esc = mesh.part('supply escutcheons', CHROME), stops = mesh.part('supply stop valves', BRASS), keys = mesh.part('stop valve handles', CHROME);
  const lines = mesh.part('supply lines', LINE), nuts = mesh.part('line couplings', CHROME);
  const mixer = mesh.part('mixing valve', BRASS), cap = mesh.part('temperature adjustment cap', DARK), clip = mesh.part('valve wall bracket', BRACKET);
  const sz = z0 + 470, vz = z0 + 645, vy = -42, bend = seg(5);

  for (const [x, side] of [[cx - 158, -1], [cx + 115, 1]]) {
    esc.cyl([x, -7, sz], [x, 0, sz], 27, 27, seg(12), 2, 1);
    stops.cyl([x, -40, sz], [x, -5, sz], 10, 10, seg(10));
    stops.cyl([x, -42, sz - 18], [x, -42, sz + 24], 14, 14, seg(10), 3, 1);
    stops.cyl([x, -62, sz], [x, -45, sz], 6, 6, seg(8));
    keys.rbox(x - 19, -70, sz - 9, x + 19, -61, sz + 9, 4, 2);
    nuts.cyl([x, -42, sz + 22], [x, -42, sz + 36], 10, 10, seg(8));
    const end = vx + side * 38;
    const pts = [[x, vy, sz + 30], [x, vy, vz], [end, vy, vz]];
    lines.sweep(bent(pts, 30, bend), 6.5, seg(8));
    nuts.cyl([end, vy, vz], [end + side * 15, vy, vz], 11, 11, seg(8));
  }
  mixer.cyl([vx - 36, vy, vz], [vx + 36, vy, vz], 19, 19, seg(14), 4);
  mixer.cyl([vx, vy, vz - 34], [vx, vy, vz + 28], 17, 17, seg(14), 3);
  cap.cyl([vx, vy, vz + 26], [vx, vy, vz + 50], 15, 15, seg(14), 4);
  clip.rbox(vx - 22, -5, vz - 36, vx + 22, 0, vz + 36, 2, 1);
  clip.rbox(vx - 11, vy + 8, vz - 12, vx + 11, -3, vz + 12, 3, 1);

  // tempered water down to the pedal valve, then back up to the spout
  const px = pedal.x, back = pedal.yb - 6, lz = z0 + 22, wy = -14;
  nuts.cyl([vx, vy, vz - 48], [vx, vy, vz - 32], 11, 11, seg(8));
  lines.sweep(bent([[px, vy, vz - 40], [px, vy, vz - 90], [px - 24, wy, vz - 150], [px - 24, wy, lz], [px - 24, back, lz]], 40, bend), 6.5, seg(8));
  lines.sweep(bent([[px + 24, back, lz], [px + 24, wy, lz], [px + 24, wy, deck - 1]], 40, bend), 6.5, seg(8));
  for (const x of [px - 24, px + 24]) nuts.cyl([x, back - 2, lz], [x, back + 18, lz], 11, 11, seg(8));
  stops.cyl([px + 24, wy, deck - 22], [px + 24, wy, deck - 1], 11, 11, seg(10));
  const straps = mesh.part('line wall straps', BRACKET);
  for (const x of [px - 24, px + 24]) {
    straps.rbox(x - 11, wy - 9, z0 + 250, x + 11, wy + 9, z0 + 266, 3, 1);
    straps.rbox(x - 5, wy + 6, z0 + 252, x + 5, 0, z0 + 264, 1.5, 1);
  }
  if (level >= 2) for (const x of [px - 24, px + 24]) for (const y of [-90, -150]) nuts.cyl([x, y, lz], [x, y + 3, lz], 8, 8, seg(10));
}

function pedalValve(mesh, v, g) {
  const { seg, level } = v.detail;
  const { z0, pedal: p } = g, { x, hw, yf, yb } = p;
  const base = mesh.part('pedal valve floor base', BASE), body = mesh.part('pedal valve body', BRASS), tread = mesh.part('treadle', TREAD);
  const ribs = mesh.part('treadle ribs', DARK), pin = mesh.part('hinge pin and plunger', CHROME), anchors = mesh.part('floor anchor screws', CHROME);
  base.rbox(x - hw - 14, yf + 6, z0, x + hw + 14, yb, z0 + 12, 5, 2);
  body.rbox(x - 42, yb - 64, z0 + 10, x + 42, yb - 4, z0 + 52, 11, 2);
  body.cyl([x, yb - 82, z0 + 10], [x, yb - 82, z0 + 34], 15, 15, seg(14), 3);
  // hinge ears on the valve body carry the treadle
  const hy = yb - 36, hz = z0 + 68;
  for (const s of [-1, 1]) base.extrude([[hy - 20, z0 + 10], [hy + 20, z0 + 10], [hy + 12, hz + 8], [hy, hz + 13], [hy - 12, hz + 8]], 'x', x + s * (hw + 2), x + s * (hw + 10));
  pin.cyl([x - hw - 15, hy, hz], [x + hw + 15, hy, hz], 6, 6, seg(10), 1.5);
  // treadle: rises toward the toe, with a turned-up lip
  const front = yf + 4, zt = z0 + 92;
  const zAt = (y) => hz + 6 + ((hy - y) / (hy - front)) * (zt - hz - 6);
  tread.extrude([[hy + 9, hz - 6], [hy + 9, hz + 6], [hy, zAt(hy)], [front + 12, zAt(front + 12)], [front + 7, zAt(front + 12) + 14], [front, zAt(front) + 12], [front, zt - 14], [front + 12, zt - 12], [hy, hz - 8]], 'x', x - hw, x + hw);
  const n = level >= 2 ? 9 : 6, run = hy - 22 - (front + 24);
  for (let i = 0; i < n; i++) {
    const a = front + 24 + (run * i) / n, b = a + (run / n) * 0.45;
    ribs.extrude([[a, zAt(a) - 1], [b, zAt(b) - 1], [b, zAt(b) + 3], [a, zAt(a) + 3]], 'x', x - hw + 9, x + hw - 9);
  }
  pin.cyl([x, yb - 82, z0 + 32], [x, yb - 82, zAt(yb - 82) - 10], 6, 6, seg(10), 1);
  for (const sx of [-1, 1]) for (const y of [yf + 24, yb - 16]) anchors.cyl([x + sx * (hw + 3), y, z0 + 10], [x + sx * (hw + 3), y, z0 + 17], 7, 7, seg(8));
}

function dispensers(mesh, v, g) {
  const { seg, level } = v.detail;
  const plates = mesh.part('dispenser wall plates', BRACKET), dark = mesh.part('dispenser windows and locks', WINDOW);
  {
    const { x0, x1, d, z0, z1 } = g.soap, mx = (x0 + x1) / 2;
    plates.rbox(x0 + 6, -8, z0 + 8, x1 - 6, 0, z1 - 8, 2, 1);
    const body = mesh.part('soap dispenser housing', CASE);
    body.rbox(x0, -d + 12, z0, x1, -6, z1 - 40, 16, 2);
    mesh.part('soap dispenser lid', CASE).rbox(x0, -d + 12, z1 - 37, x1, -6, z1, 14, 2);
    mesh.part('soap push bar', CHROME).rbox(x0 + 12, -d, z0 + 14, x1 - 12, -d + 14, z0 + 98, 6, 2);
    dark.rbox(mx - 11, -d + 9.5, z0 + 112, mx + 11, -d + 14, z0 + 160, 2, 1);
    dark.cyl([mx, -d + 9, z1 - 20], [mx, -d + 14, z1 - 20], 6, 6, seg(10), 1);
    const nozzle = mesh.part('soap nozzle', DARK);
    nozzle.cyl([mx, -d + 36, z0 - 20], [mx, -d + 36, z0 + 3], 8, 10, seg(12), 2);
  }
  {
    const { x0, x1, d, z0, z1 } = g.towel, mx = (x0 + x1) / 2;
    plates.rbox(x0 + 10, -8, z0 + 10, x1 - 10, 0, z1 - 10, 2, 1);
    mesh.part('towel dispenser back box', STEEL).rbox(x0 + 3, -d + 24, z0 + 3, x1 - 3, -6, z1 - 3, 8, 2);
    mesh.part('towel dispenser cover', CASE).rbox(x0, -d + 2, z0, x1, -d + 27, z1, 12, 2);
    dark.rbox(mx - 10, -d, z0 + 80, mx + 10, -d + 4, z1 - 95, 1.4, 1);
    dark.cyl([mx, -d, z1 - 40], [mx, -d + 4, z1 - 40], 8, 8, seg(12), 1);
    const throat = mesh.part('towel throat', DARK);
    throat.rbox(mx - (x1 - x0) * 0.36, -d + 20, z0 - 3, mx + (x1 - x0) * 0.36, -d + 66, z0 + 5, 2.5, 1);
    const tw = (x1 - x0) * 0.31;
    mesh.part('folded paper towel', PAPER).extrude([[-d + 38, z0 + 2], [-d + 41, z0 + 2], [-d + 31, z0 - 62], [-d + 28, z0 - 62]], 'x', mx - tw, mx + tw);
    if (level >= 2) for (const s of [-1, 1]) dark.cyl([mx + s * ((x1 - x0) / 2 - 22), -d, z0 + 22], [mx + s * ((x1 - x0) / 2 - 22), -d + 3, z0 + 22], 4, 4, seg(8));
  }
}

function drawPlan(plan, v, g) {
  const { sx0, sx1, y0, y1, sf, bowl: b, cx, pedal: p, vx } = g;
  plan.poly([[sx0, y1], [sx0, y0 + 30, Math.tan(Math.PI / 8)], [sx0 + 30, y0], [sx1 - 30, y0, Math.tan(Math.PI / 8)], [sx1, y0 + 30], [sx1, y1]]);
  plan.line(sx0, sf, sx1, sf);
  plan.poly([[sx0 + 16, sf], [sx0 + 16, y0 + 16], [sx1 - 16, y0 + 16], [sx1 - 16, sf]], 'EQUIP-DETAIL', false);
  plan.rrect(b.bx0, b.by0, b.bx1, b.by1, b.R);
  plan.rrect(b.bx0 + 30, b.by0 + 30, b.bx1 - 30, b.by1 - 30, Math.max(b.R - 18, 8), 'EQUIP-DETAIL');
  plan.circle(cx, b.cy, 47, 'EQUIP-DETAIL').circle(cx, b.cy, 31, 'EQUIP-DETAIL');
  plan.rrect(cx - 12, b.cy - 8, cx + 12, sf - 20, 12, 'EQUIP-DETAIL').circle(cx, sf - 38, 16, 'EQUIP-DETAIL').circle(cx, b.cy + 4, 15, 'EQUIP-DETAIL');
  plan.rect(cx - 34, sf - 9, cx + 34, sf, 'EQUIP-DETAIL');
  // below the basin: pedal valve, mixing valve, trap, brackets
  plan.rrect(p.x - p.hw - 14, p.yf + 6, p.x + p.hw + 14, p.yb, 8, 'EQUIP-HIDDEN');
  plan.rect(p.x - p.hw, p.yf, p.x + p.hw, p.yb - 36, 'EQUIP-HIDDEN');
  for (let i = 1; i <= 4; i++) plan.line(p.x - p.hw + 9, p.yf + 18 + i * 22, p.x + p.hw - 9, p.yf + 18 + i * 22, 'EQUIP-HIDDEN');
  plan.rect(vx - 36, -61, vx + 36, -23, 'EQUIP-HIDDEN');
  plan.rect(cx - 19, b.cy + 49, cx + 19, y1, 'EQUIP-HIDDEN');
  for (const x of [sx0 + 12, sx1 - 16]) plan.rect(x, -295, x + 4, y1, 'EQUIP-HIDDEN');
  if (g.soap) {
    const s = g.soap, t = g.towel, mx = (s.x0 + s.x1) / 2, tx = (t.x0 + t.x1) / 2, tw = (t.x1 - t.x0) * 0.36;
    plan.rrect(s.x0, -s.d + 12, s.x1, y1, 16);
    plan.rect(s.x0 + 12, -s.d, s.x1 - 12, -s.d + 12, 'EQUIP-DETAIL').circle(mx, -s.d + 36, 10, 'EQUIP-HIDDEN');
    plan.rrect(t.x0, -t.d, t.x1, y1, 12);
    plan.line(t.x0, -t.d + 27, t.x1, -t.d + 27, 'EQUIP-DETAIL').rect(tx - tw, -t.d + 20, tx + tw, -t.d + 66, 'EQUIP-HIDDEN');
  }
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), g = layout(v);
  basin(mesh, v, g);
  faucet(mesh, v, g);
  drain(mesh, v, g);
  supplies(mesh, v, g);
  pedalValve(mesh, v, g);
  if (g.soap) dispensers(mesh, v, g);
  drawPlan(plan, v, g);
  const description = `Wall-hung ${inches(v)} in stainless hand sink with a backsplash, gooseneck spout, P-trap and a floor pedal valve piped to the spout through a mixing valve${g.soap ? `, with a soap dispenser and paper towel dispenser beside it (${Math.round(v.w / 25.4)} in overall)` : ''}.`;
  return finish(v, { mesh, plan, description });
}
