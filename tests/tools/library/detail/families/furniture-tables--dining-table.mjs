/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic dining table, round (pedestal) and rectangular (four legs and apron). Parts list: docs/library-objects/families/furniture-tables--dining-table.md
 * The name decides the form ("round" or "W x D"); sizes come from the item's params.
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const WOOD = ['#b48a63', '#a97e58', '#b99169'], FRAME = '#8c6445', BLOCK = '#9c7450', STEEL = '#8b9096', DARK = '#4a4d52', PAD = '#2e3033';
const isRound = (v) => /\bround\b/i.test(v.name);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const basic = null;
export const overCap = null;
export const changelog = (v) => (isRound(v)
  ? 'Detailed model: plank top with a shaped round edge, top mounting arms with screws, turned pedestal column with collars, stepped round floor base and four levelling glides. Plan shows the plank joints and the hidden column, base and arms.'
  : `Detailed model: plank top with rounded corners and a shaped edge, four tapered legs on glides, apron rails, corner braces with leg bolts, top fasteners${crossRails(v.w) ? ' and ' + (crossRails(v.w) > 1 ? 'two cross rails' : 'a center cross rail') : ''}. Plan shows the plank joints and the hidden legs and frame.`);

const crossRails = (w) => (w > 2200 ? 2 : w > 1500 ? 1 : 0);

/** Rounded top edge, bevelled underside: loft a loop function (inset -> [[x,y]]) through the slab's edge profile. */
function slab(part, loopFn, z0, z1, rb, rt, fs) {
  const loops = [];
  for (let i = 0; i <= fs; i++) { const a = (Math.PI / 2) * (i / fs); loops.push(loopFn(rb * (1 - Math.sin(a))).map(([x, y]) => [x, y, z0 + rb * (1 - Math.cos(a))])); }
  for (let i = fs; i >= 0; i--) { const a = (Math.PI / 2) * (i / fs); loops.push(loopFn(rt * (1 - Math.sin(a))).map(([x, y]) => [x, y, z1 - rt * (1 - Math.cos(a))])); }
  part.loft(loops);
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan();
  (isRound(v) ? round : rect)(v, mesh, plan);
  return finish(v, { mesh, plan });
}

/* ------------------------------------------------------------------ rectangular, four legs */
function rect(v, mesh, plan) {
  const { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0, w, d } = v;
  const zt = z0 + v.h;
  const tt = 30, zu = zt - tt;                                   // top thickness, underside
  const apH = 85, apT = 22, za = zu - apH;
  const s = clamp(60 + (w - 1219) * 0.02, 60, 84);               // leg section
  const e = clamp(d * 0.065, 45, 65);                            // leg face inset from the top edge
  const R = 28;                                                  // plan corner radius of the top
  const fs = seg(3, 2), cs = seg(5, 3);

  // plank top: boards run the long way; joints show as a fine groove, only the outer edge gets the full profile
  const n = Math.max(4, Math.round(d / 155)), bw = d / n;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * bw, b = i === n - 1 ? y1 : a + bw;
    const front = i === 0, back = i === n - 1;
    const loop = (ins) => {
      const j = Math.min(ins, 1.2);
      const X0 = x0 + ins, X1 = x1 - ins, Y0 = a + (front ? ins : j), Y1 = b - (back ? ins : j);
      const rf = Math.max((front ? R : 1.5) - ins, 0.3), rk = Math.max((back ? R : 1.5) - ins, 0.3), o = [];
      for (const [px, py, r, a0] of [[X1 - rf, Y0 + rf, rf, -90], [X1 - rk, Y1 - rk, rk, 0], [X0 + rk, Y1 - rk, rk, 90], [X0 + rf, Y0 + rf, rf, 180]]) {
        for (let k = 0; k <= cs; k++) { const t = ((a0 + (90 * k) / cs) * Math.PI) / 180; o.push([px + r * Math.cos(t), py + r * Math.sin(t)]); }
      }
      return o;
    };
    slab(mesh.part(`top plank ${i + 1}`, WOOD[i % 3]), loop, zu, zt, 9, 4, fs);
    if (i) plan.line(x0, a, x1, a, 'EQUIP-DETAIL');
  }

  // legs: square head up to the underside, tapered on the two inner faces, floor glide
  const legs = mesh.part('legs', FRAME), glides = mesh.part('floor glides', PAD);
  const foot = s * 0.62, zTaper = za - 12;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const X = sx < 0 ? x0 + e : x1 - e, Y = sy < 0 ? y0 + e : y1 - e;          // outer corner of the leg
    const ring = (size, ins, z) => {
      const ax = X - sx * ins, bx = X - sx * (size - ins), ay = Y - sy * ins, by = Y - sy * (size - ins);
      const X0 = Math.min(ax, bx), X1 = Math.max(ax, bx), Y0 = Math.min(ay, by), Y1 = Math.max(ay, by), r = 6, o = [], k = seg(3, 2);
      for (const [px, py, a0] of [[X1 - r, Y0 + r, -90], [X1 - r, Y1 - r, 0], [X0 + r, Y1 - r, 90], [X0 + r, Y0 + r, 180]]) {
        for (let q = 0; q <= k; q++) { const t = ((a0 + (90 * q) / k) * Math.PI) / 180; o.push([px + r * Math.cos(t), py + r * Math.sin(t), z]); }
      }
      return o;
    };
    legs.loft([ring(foot, 3, z0 + 6), ring(foot, 0, z0 + 10), ring(s, 0, zTaper - 4), ring(s, 3, zTaper - 2), ring(s, 3, zTaper), ring(s, 0, zTaper + 2), ring(s, 0, zu)]);
    const gx = X - sx * foot / 2, gy = Y - sy * foot / 2;
    glides.cyl([gx, gy, z0], [gx, gy, z0 + 6], foot * 0.36, foot * 0.36, seg(12, 8), 2, 1);
    plan.rect(Math.min(X, X - sx * s), Math.min(Y, Y - sy * s), Math.max(X, X - sx * s), Math.max(Y, Y - sy * s), 'EQUIP-HIDDEN');
  }

  // apron rails between the legs, set back 5 mm from the leg faces
  const apron = mesh.part('apron rails', FRAME);
  const ex = e + 5, lx0 = x0 + e + s, lx1 = x1 - e - s, ly0 = y0 + e + s, ly1 = y1 - e - s;
  for (const [a, b] of [[y0 + ex, y0 + ex + apT], [y1 - ex - apT, y1 - ex]]) {
    apron.rbox(lx0, a, za, lx1, b, zu, 3, 1);
    if (level >= 2) apron.cyl([lx0, (a + b) / 2, za], [lx1, (a + b) / 2, za], 5, 5, seg(8));
    plan.rect(lx0, a, lx1, b, 'EQUIP-HIDDEN');
  }
  for (const [a, b] of [[x0 + ex, x0 + ex + apT], [x1 - ex - apT, x1 - ex]]) {
    apron.rbox(a, ly0, za, b, ly1, zu, 3, 1);
    plan.rect(a, ly0, b, ly1, 'EQUIP-HIDDEN');
  }

  // corner braces: a diagonal block between the two rails, with the bolt that draws the leg in
  const brace = mesh.part('corner braces', BLOCK), bolts = mesh.part('leg bolts', STEEL);
  const reach = clamp(d * 0.17, 120, 160), bt = 34;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const ix = sx < 0 ? x0 + ex + apT : x1 - ex - apT, iy = sy < 0 ? y0 + ex + apT : y1 - ex - apT;   // rail inner faces
    const P = (u, q) => [ix - sx * u, iy - sy * q];
    brace.extrude([P(reach, 0), P(reach + bt, 0), P(0, reach + bt), P(0, reach)], 'z', za + 14, zu - 14);
    const m = (reach + bt) / 2, k = Math.SQRT1_2, zm = (za + zu) / 2;
    const at = (t) => [ix - sx * (m + t * k), iy - sy * (m + t * k), zm];
    const u = s - 5 - apT;                                        // leg's inner corner, from the rail faces
    bolts.cyl([ix - sx * (u - 3), iy - sy * (u - 3), zm], [ix - sx * (reach / 2 + 3), iy - sy * (reach / 2 + 3), zm], 5, 5, seg(8, 6));
    bolts.cyl(at(-1), at(3), 13, 13, seg(12, 8));                 // washer
    bolts.cyl(at(3), at(11), 8, 8, 6, 1, 1);                      // hex head (six sides at every level)
  }

  // steel top fasteners screwed up into the planks, along the inside of the long rails
  const clips = mesh.part('top fasteners', STEEL), screws = mesh.part('screw heads', DARK);
  const nClip = Math.max(2, Math.round((w - 500) / 450));
  const clipX = Array.from({ length: nClip }, (_, i) => lx0 + (lx1 - lx0) * ((i + 0.5) / nClip));
  const nr = crossRails(w), railX = Array.from({ length: nr }, (_, i) => lx0 + (lx1 - lx0) * ((i + 1) / (nr + 1)));
  for (const px of clipX) {
    const x = railX.some((r) => Math.abs(r - px) < 70) ? px + 90 : px;
    for (const [face, dir] of [[y0 + ex + apT, 1], [y1 - ex - apT, -1]]) {
      clips.rbox(x - 14, Math.min(face, face + dir * 30), zu - 4, x + 14, Math.max(face, face + dir * 30), zu, 1.5, 1);
      screws.cyl([x, face + dir * 18, zu - 7], [x, face + dir * 18, zu - 4], 5, 5, seg(8, 6), 1, 1);
    }
  }

  // cross rails under long tops
  if (nr) {
    const cross = mesh.part('cross rails', BLOCK);
    for (const x of railX) {
      cross.rbox(x - 30, y0 + ex + apT, zu - 45, x + 30, y1 - ex - apT, zu, 3, 1);
      plan.rect(x - 30, y0 + ex + apT, x + 30, y1 - ex - apT, 'EQUIP-HIDDEN');
    }
  }
  plan.rrect(x0, y0, x1, y1, R);
  plan.rrect(x0 + 8, y0 + 8, x1 - 8, y1 - 8, R - 8, 'EQUIP-DETAIL');
}

/* ------------------------------------------------------------------ round, pedestal */
function round(v, mesh, plan) {
  const { seg, level } = v.detail;
  const { z0, w } = v;
  const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, zt = z0 + v.h, R = w / 2;
  const tt = 30, zu = zt - tt, fs = seg(3, 2);

  // plank top, clipped to the circle (odd count, so one plank crosses the middle)
  let n = Math.round(w / 160); if (n % 2 === 0) n += 1;
  const bw = w / n, step = (2 * Math.PI) / seg(72, 24);
  for (let i = 0; i < n; i++) {
    const a = -R + i * bw, b = i === n - 1 ? R : a + bw;
    const t0 = Math.asin(Math.max(-1, a / R)), t1 = Math.asin(Math.min(1, b / R));
    const k = 2 * Math.max(1, Math.ceil((t1 - t0) / step / 2));
    const loop = (ins) => {
      const j = Math.min(ins, 1.2), r = R - ins;
      const lo = i === 0 ? -Math.PI / 2 : Math.asin((a + j) / r), hi = i === n - 1 ? Math.PI / 2 : Math.asin((b - j) / r);
      const right = Array.from({ length: k + 1 }, (_, q) => { const t = lo + ((hi - lo) * q) / k; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
      const left = right.map(([x, y]) => [2 * cx - x, y]).reverse();
      return [...right, ...left];
    };
    slab(mesh.part(`top plank ${i + 1}`, WOOD[i % 3]), loop, zu, zt, 10, 4, fs);
    if (i) { const h = Math.sqrt(R * R - a * a); plan.line(cx - h, cy + a, cx + h, cy + a, 'EQUIP-DETAIL'); }
  }

  const rb = w * 0.27;                       // floor base radius
  const rc = clamp(w * 0.058, 50, 68);       // column radius
  const arm = w * 0.29, aw = 32;

  // mounting arms under the top, screwed into the planks across the grain
  const arms = mesh.part('top mounting arms', BLOCK), screws = mesh.part('screw heads', DARK);
  arms.rbox(cx - aw, cy - arm, zu - 28, cx + aw, cy + arm, zu, 5, 1);
  arms.rbox(cx - arm, cy - aw, zu - 28, cx - aw, cy + aw, zu, 5, 1);
  arms.rbox(cx + aw, cy - aw, zu - 28, cx + arm, cy + aw, zu, 5, 1);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const f of [0.62, 0.9]) {
    const x = cx + dx * arm * f, y = cy + dy * arm * f;
    screws.cyl([x, y, zu - 29.5], [x, y, zu - 28], 9, 9, seg(10, 8));
    screws.cyl([x, y, zu - 33], [x, y, zu - 29.5], 5.5, 5.5, seg(8, 6), 1, 1);
    if (level >= 2) screws.box(x - 4, y - 1, zu - 33.8, x + 4, y + 1, zu - 33);
  }

  // turned column: base collar, swelled lower shaft, slim waist, capital under the arms
  const zb = z0 + 52, zc = zu - 28, H = zc - zb;
  const prof = [
    [0, 1.45], [14, 1.5], [24, 1.38], [30, 1.12], [42, 1.2], [54, 1.02],
    [H * 0.16, 1.12], [H * 0.26, 1.16], [H * 0.4, 1.0], [H * 0.62, 0.8], [H - 90, 0.76],
    [H - 66, 0.8], [H - 56, 1.0], [H - 44, 0.84], [H - 30, 1.05], [H - 18, 1.32], [H, 1.36]];
  mesh.part('pedestal column', FRAME).revolve(prof.map(([z, r]) => [zb + z, rc * r]), cx, cy, seg(24, 12));

  // stepped round floor base on four levelling glides
  mesh.part('floor base', FRAME).revolve([
    [z0 + 10, rb - 8], [z0 + 13, rb - 2], [z0 + 20, rb], [z0 + 28, rb - 2], [z0 + 33, rb - 9], [z0 + 34, rb - 22],
    [z0 + 40, rb * 0.72], [z0 + 45, rb * 0.5], [z0 + 52, rc * 1.75], [z0 + 52.5, rc * 1.6]], cx, cy, seg(48, 24));
  const stems = mesh.part('glide stems', STEEL), glides = mesh.part('floor glides', PAD);
  for (const [dx, dy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const x = cx + dx * rb * 0.58, y = cy + dy * rb * 0.58;
    glides.cyl([x, y, z0], [x, y, z0 + 6], 20, 20, seg(14, 8), 2, 1);
    stems.cyl([x, y, z0 + 6], [x, y, z0 + 10], 6, 6, seg(8, 6));
  }

  plan.circle(cx, cy, R);
  plan.circle(cx, cy, R - 10, 'EQUIP-DETAIL');
  plan.circle(cx, cy, rb, 'EQUIP-HIDDEN');
  plan.circle(cx, cy, rc, 'EQUIP-HIDDEN');
  plan.rect(cx - aw, cy - arm, cx + aw, cy + arm, 'EQUIP-HIDDEN');
  plan.line(cx - arm, cy - aw, cx - aw, cy - aw, 'EQUIP-HIDDEN').line(cx - arm, cy + aw, cx - aw, cy + aw, 'EQUIP-HIDDEN').line(cx - arm, cy - aw, cx - arm, cy + aw, 'EQUIP-HIDDEN');
  plan.line(cx + aw, cy - aw, cx + arm, cy - aw, 'EQUIP-HIDDEN').line(cx + aw, cy + aw, cx + arm, cy + aw, 'EQUIP-HIDDEN').line(cx + arm, cy - aw, cx + arm, cy + aw, 'EQUIP-HIDDEN');
}
