/* SPDX-License-Identifier: Apache-2.0 */
/** Generic top-mount (drop-in) stainless kitchen sink, single or double bowl. See docs/library-objects/families/plumbing-fixtures--kitchen-sink.md. */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const bowlCount = (v) => (/double bowl/i.test(v.name) ? 2 : /triple bowl/i.test(v.name) ? 3 : 1);

export const changelog = (v) => `Detailed model: drop-in sink with raised rolled rim, faucet ledge with three holes, ${bowlCount(v) === 1 ? 'one formed bowl' : `${bowlCount(v)} formed bowls with a divider`} with rounded corners and dished floor, basket strainer${bowlCount(v) === 1 ? '' : 's'} with drain body, locknut and tailpiece, sound-deadening pads, rim gasket and mounting clips. New plan symbol.`;
export const basic = null;
export const overCap = null;

const STEEL = '#c4c9ce', CHROME = '#dde1e5', DARK = '#33363a', GASKET = '#4a4d50', PAD = '#8a8e93', CLIP = '#8f959b';
const T = 2.5;        // drawn sheet thickness
const BEAD = 13;      // rim bead width

/** Rounded rectangle with its own radius at each corner, in rrect's vertex order. */
function rr4(x0, y0, x1, y1, [a, b, c, d], n) {
  const o = [];
  for (const [cx, cy, r, a0] of [[x1 - a, y0 + a, a, -90], [x1 - b, y1 - b, b, 0], [x0 + c, y1 - c, c, 90], [x0 + d, y0 + d, d, 180]]) {
    for (let s = 0; s <= n; s++) { const t = ((a0 + (90 * s) / n) * Math.PI) / 180; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  }
  return o;
}
const at = (loop, z) => loop.map(([x, y]) => [x, y, z]);

function layout(v) {
  const n = bowlCount(v);
  const front = 38, back = 108, side = 32, gap = 36;
  const bw = (v.x1 - v.x0 - 2 * side - gap * (n - 1)) / n;
  const bowls = Array.from({ length: n }, (_, i) => {
    const bx0 = v.x0 + side + i * (bw + gap), bx1 = bx0 + bw, by0 = v.y0 + front, by1 = v.y1 - back;
    const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2 + (by1 - by0) * 0.08;   // drain a little behind center
    return { bx0, bx1, by0, by1, cx, cy, R: Math.min(70, bw * 0.2) };
  });
  const seams = bowls.slice(1).map((b) => b.bx0 - gap / 2);
  const holeY = v.y1 - BEAD - (back - BEAD) / 2;
  const holes = [-101.6, 0, 101.6].map((dx) => [(v.x0 + v.x1) / 2 + dx, holeY]);
  return { n, bowls, seams, holes };
}

export function build(v) {
  const { seg, level } = v.detail;
  const mesh = new Mesh(), plan = new Plan();
  const { n, bowls, seams, holes } = layout(v);
  const top = v.z0 + v.h, deck = top - 4, zf = v.z0 + 28, zd = zf - 4;
  const cs = seg(7), es = seg(3), fs = seg(4), rs = seg(18);
  const draft = 7, fr = 32, er = 9;

  const shell = mesh.part('deck and bowls', STEEL);
  const strainer = mesh.part('basket strainers', CHROME);
  const holesDark = mesh.part('strainer perforations and faucet holes', DARK);
  const drainBody = mesh.part('drain bodies and tailpieces', CHROME);
  const nuts = mesh.part('drain locknuts', CLIP);
  const washers = mesh.part('drain gaskets', DARK);
  const pads = mesh.part('sound-deadening pads', PAD);

  const circle = (cx, cy, r, z, k = rs) => Array.from({ length: k }, (_, i) => { const a = (2 * Math.PI * i) / k; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; });
  const ring = (part, cx, cy, prof, k = rs) => part.loft(prof.map(([r, z]) => circle(cx, cy, r, z, k)), { closeLoop: true });

  bowls.forEach((b, i) => {
    const { bx0, bx1, by0, by1, cx, cy, R } = b;
    const L = (ins, z) => at(rrect(bx0 + ins, by0 + ins, bx1 - ins, by1 - ins, Math.max(R - ins, 4), cs), z);
    // deck panel of this bowl: round at the sink's outer corners, square at the divider seam
    const left = i === 0, right = i === n - 1;
    const px0 = left ? v.x0 + 8 : seams[i - 1], px1 = right ? v.x1 - 8 : seams[i];
    const or = 26, tiny = 0.4;
    const outer = (z) => at(rr4(px0, v.y0 + 8, px1, v.y1 - 8, [right ? or : tiny, right ? or : tiny, left ? or : tiny, left ? or : tiny], cs), z);
    // drain circle matched point for point to the bowl outline
    const onDrain = (r, z) => L(draft + fr, 0).map(([x, y]) => { const l = Math.hypot(x - cx, y - cy); return [cx + ((x - cx) / l) * r, cy + ((y - cy) / l) * r, z]; });
    const mid = (z) => L(draft + fr, 0).map(([x, y]) => [cx + (x - cx) * 0.5 + 0, cy + (y - cy) * 0.5, z]);
    const loops = [outer(deck)];
    for (let k = 0; k <= es; k++) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + er * Math.sin(a), deck - er + er * Math.cos(a))); }
    for (let k = 0; k <= fs; k++) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - fr * Math.cos(a), zf + fr - fr * Math.sin(a))); }
    loops.push(mid(zf), onDrain(58, zd), onDrain(45, zd), onDrain(45, zd - T), onDrain(58, zd - T), mid(zf - T));
    for (let k = fs; k >= 0; k--) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - (fr + T) * Math.cos(a), zf + fr - (fr + T) * Math.sin(a))); }
    for (let k = es; k >= 0; k--) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + (er - T) * Math.sin(a), deck - er + (er - T) * Math.cos(a))); }
    loops.push(outer(deck - T));
    shell.loft(loops, { closeLoop: true });

    // basket strainer: flange and cup, perforated basket, stem and knob
    ring(strainer, cx, cy, [[57, zd - 0.5], [56, zd + 2], [52, zd + 3], [46, zd + 2], [41, zd - 3], [39, zd - 10], [37, zd - 10], [37, zd - 13], [43, zd - 13], [45.5, zd - 4]]);
    strainer.cyl([cx, cy, zd - 11], [cx, cy, zd - 6], 36, 36, rs, 1.5);
    strainer.cyl([cx, cy, zd - 7], [cx, cy, zd + 5], 4.5, 4.5, seg(10));
    strainer.cyl([cx, cy, zd + 3], [cx, cy, zd + 11], 9, 9, seg(12), 3);
    for (const [count, r, off] of [[5, 15, 0], [8, 27, 0.3]]) for (let k = 0; k < count; k++) {
      const a = off + (2 * Math.PI * k) / count, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      holesDark.cyl([x, y, zd - 7], [x, y, zd - 5.4], 3.6, 3.6, seg(8));
    }
    // under the bowl: washer, locknut, drain body, tailpiece
    ring(washers, cx, cy, [[55, zd - T - 3], [55, zd - T + 0.3], [44.5, zd - T + 0.3], [44.5, zd - T - 3]]);
    drainBody.cyl([cx, cy, v.z0 + 8], [cx, cy, zd - 12.5], 43, 43, rs, 1.5);
    ring(nuts, cx, cy, [[53, v.z0 + 11], [53, zd - T - 2.7], [42, zd - T - 2.7], [42, v.z0 + 11]], seg(8));
    drainBody.cyl([cx, cy, v.z0], [cx, cy, v.z0 + 10], 21, 21, seg(16), 1);
    if (level >= 2) for (const z of [2.5, 5.5]) drainBody.cyl([cx, cy, v.z0 + z], [cx, cy, v.z0 + z + 1.2], 22.5, 22.5, seg(16));

    // pads: two under the flat floor, one on each long wall
    const reach = Math.min(cx - bx0, bx1 - cx) - draft - fr;
    const pw = reach * 0.4, ph = (by1 - by0) * 0.45;
    for (const s of [-1, 1]) {
      const px = cx + s * (reach * 0.74);
      pads.rbox(px - pw / 2, cy - ph / 2 - 10, zf - T - 4, px + pw / 2, cy + ph / 2 - 10, zf - T + 0.4, 1.8, 1);
    }
    const wz0 = zf + fr + 12, wz1 = deck - er - 45, mx = (bx0 + bx1) / 2, hw = (bx1 - bx0) * 0.24;
    const yb = (z) => draft * (deck - er - z) / (deck - er - zf - fr) - T;   // outer wall inset at height z
    for (const [edge, s] of [[by0, 1], [by1, -1]]) {
      const p = (z, o) => [edge + s * (yb(z) + o), z];
      pads.extrude([p(wz0, 0.4), p(wz1, 0.4), p(wz1, -3), p(wz0, -3)], 'x', mx - hw, mx + hw);
    }
  });

  // raised rolled rim around the whole sink, and the foam gasket under it
  const rim = mesh.part('rolled rim', CHROME);
  const R0 = 34, rl = (ins, z) => at(rrect(v.x0 + ins, v.y0 + ins, v.x1 - ins, v.y1 - ins, R0 - ins, cs), z);
  rim.loft([[0, top - 7], [0.4, top - 4], [2, top - 1.5], [4.5, top], [8.5, top], [11, top - 1.5], [BEAD, deck - 0.3], [BEAD, top - 7]].map(([i, z]) => rl(i, z)), { closeLoop: true });
  mesh.part('rim gasket', GASKET).loft([[3, top - 9], [3, top - 6.8], [12, top - 6.8], [12, top - 9]].map(([i, z]) => rl(i, z)), { closeLoop: true });

  // punched faucet holes with a pressed lip, on the rear ledge
  const lips = mesh.part('faucet hole lips', CHROME);
  for (const [x, y] of holes) {
    ring(lips, x, y, [[20.5, deck - 0.2], [19.5, deck + 1.6], [17.5, deck + 1.6], [17, deck - 0.2]]);
    holesDark.cyl([x, y, deck - 0.5], [x, y, deck + 0.5], 17.2, 17.2, rs);
  }

  // mounting clips under the rim: a bracket, its lower jaw and the clamp screw
  const clips = mesh.part('mounting clips', CLIP);
  const screws = mesh.part('clip screws', DARK);
  const clip = (x, y, dx, dy) => {   // (dx, dy) points from the clip out to the rim
    const bx = (ax, ay, bx_, by_, z0, z1) => clips.box(Math.min(ax, bx_), Math.min(ay, by_), z0, Math.max(ax, bx_), Math.max(ay, by_), z1);   // hidden under the counter
    const tx = Math.abs(dy), ty = Math.abs(dx), z = deck - T;
    bx(x - 12 * tx - 1.5 * ty, y - 12 * ty - 1.5 * tx, x + 12 * tx + 1.5 * ty, y + 12 * ty + 1.5 * tx, z - 22, z + 0.3);
    bx(x - 12 * tx, y - 12 * ty, x + 12 * tx + 9 * dx, y + 12 * ty + 9 * dy, z - 22, z - 19);
    const sx = x + 5.5 * dx, sy = y + 5.5 * dy;
    screws.cyl([sx, sy, z - 30], [sx, sy, z - 6], 2.4, 2.4, seg(8));
    screws.cyl([sx, sy, z - 33], [sx, sy, z - 29], 4.2, 4.2, seg(8));
  };
  const along = Math.max(2, Math.round((v.x1 - v.x0) / 300));
  for (let i = 0; i < along; i++) {
    let x = v.x0 + ((v.x1 - v.x0) * (i + 0.5)) / along;
    for (const s of seams) if (Math.abs(x - s) < 60) x = s - 75;
    clip(x, v.y0 + 21, 0, -1);
    clip(x, v.y1 - 40, 0, 1);
  }
  for (const [x, dx] of [[v.x0 + 19, -1], [v.x1 - 19, 1]]) for (const f of [0.3, 0.68]) clip(x, v.y0 + (v.y1 - v.y0) * f, dx, 0);

  // plan
  plan.rrect(v.x0, v.y0, v.x1, v.y1, R0);
  plan.rrect(v.x0 + BEAD, v.y0 + BEAD, v.x1 - BEAD, v.y1 - BEAD, R0 - BEAD, 'EQUIP-DETAIL');
  for (const b of bowls) {
    plan.rrect(b.bx0, b.by0, b.bx1, b.by1, b.R);
    const i = draft + fr * 0.6;
    plan.rrect(b.bx0 + i, b.by0 + i, b.bx1 - i, b.by1 - i, b.R - 8, 'EQUIP-DETAIL');
    plan.circle(b.cx, b.cy, 57, 'EQUIP-DETAIL').circle(b.cx, b.cy, 39, 'EQUIP-DETAIL').circle(b.cx, b.cy, 9, 'EQUIP-DETAIL');
    plan.circle(b.cx, b.cy, 21, 'EQUIP-HIDDEN');
  }
  for (const [x, y] of holes) plan.circle(x, y, 17.5, 'EQUIP-DETAIL');

  return finish(v, { mesh, plan, description: `${n === 1 ? 'Single' : n === 2 ? 'Double' : 'Triple'}-bowl top-mount kitchen sink with rear faucet ledge (three holes) and basket strainer${n === 1 ? '' : 's'}. Faucet not included.` });
}
