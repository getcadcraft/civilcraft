/* SPDX-License-Identifier: Apache-2.0 */
/** Generic bar sink: a small drop-in sink at counter height, or a floor-standing under-bar sink unit on legs. See docs/library-objects/families/plumbing-fixtures--bar-sink.md. */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const bowlCount = (v) => Number((/(\d+) bowls?/i.exec(v.name) || [0, 1])[1]);
const isDropIn = (v) => v.z0 > 1;   // the counter item starts at counter height; the under-bar units stand on the floor
const words = (n) => (n === 1 ? 'one formed bowl' : `${n} formed bowls`);

export const changelog = (v) => (isDropIn(v)
  ? 'Detailed model: drop-in bar sink with rolled rim and foam gasket, rear ledge with one faucet hole, formed bowl with rounded corners and dished floor, basket strainer with drain body, locknut and tailpiece, sound pad and mounting clips. Faucet not included. New plan symbol.'
  : `Detailed model: under-bar sink with ${words(bowlCount(v))}, rolled front and side edges, backsplash, splash-mounted gooseneck faucet with two lever valves, basket strainer${bowlCount(v) > 1 ? 's' : ''} and tailpiece${bowlCount(v) > 1 ? 's' : ''}, four tubular legs with sockets and adjustable feet, side and rear braces. New plan symbol.`);
export const basic = null;
export const overCap = null;

const STEEL = '#c4c9ce', CHROME = '#dde1e5', DARK = '#33363a', GASKET = '#4a4d50', PAD = '#8a8e93', LEG = '#aeb4ba', FOOT = '#7d838a';
const T = 2.5;   // drawn sheet thickness
const at = (loop, z) => loop.map(([x, y]) => [x, y, z]);

/** Rounded rectangle with its own radius at each corner, in rrect's vertex order. */
function rr4(x0, y0, x1, y1, [a, b, c, d], n) {
  const o = [];
  for (const [cx, cy, r, a0] of [[x1 - a, y0 + a, a, -90], [x1 - b, y1 - b, b, 0], [x0 + c, y1 - c, c, 90], [x0 + d, y0 + d, d, 180]]) {
    for (let s = 0; s <= n; s++) { const t = ((a0 + (90 * s) / n) * Math.PI) / 180; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  }
  return o;
}

/** n bowls side by side inside the margins; the drain sits a little behind center. */
function bowlRow(v, n, { side, gap, front, back, radius }) {
  const bw = (v.x1 - v.x0 - 2 * side - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => {
    const bx0 = v.x0 + side + i * (bw + gap), bx1 = bx0 + bw, by0 = v.y0 + front, by1 = v.y1 - back;
    return { bx0, bx1, by0, by1, cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2 + (by1 - by0) * 0.07, R: Math.min(radius, bw * 0.2) };
  });
}

/** Deck sheet and pressed bowls as closed shells, one per bowl, meeting at the divider seams. */
function shells(part, v, bowls, { deck, zf, panel, corner }) {
  const { seg } = v.detail;
  const cs = seg(5), es = seg(3), fs = seg(4), draft = 7, fr = 32, er = 9, zd = zf - 4;
  const n = bowls.length, [qx0, qy0, qx1, qy1] = panel;
  bowls.forEach((b, i) => {
    const { bx0, bx1, by0, by1, cx, cy, R } = b;
    const L = (ins, z) => at(rrect(bx0 + ins, by0 + ins, bx1 - ins, by1 - ins, Math.max(R - ins, 4), cs), z);
    const left = i === 0, right = i === n - 1;
    const px0 = left ? qx0 : (bowls[i - 1].bx1 + bx0) / 2, px1 = right ? qx1 : (bx1 + bowls[i + 1].bx0) / 2;
    const l = left ? corner : 0.4, r = right ? corner : 0.4;
    const outer = (z) => at(rr4(px0, qy0, px1, qy1, [r, r, l, l], cs), z);
    const onDrain = (rad, z) => L(draft + fr, 0).map(([x, y]) => { const len = Math.hypot(x - cx, y - cy); return [cx + ((x - cx) / len) * rad, cy + ((y - cy) / len) * rad, z]; });
    const mid = (z) => L(draft + fr, 0).map(([x, y]) => [cx + (x - cx) * 0.5, cy + (y - cy) * 0.5, z]);
    const loops = [outer(deck)];
    for (let k = 0; k <= es; k++) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + er * Math.sin(a), deck - er + er * Math.cos(a))); }
    for (let k = 0; k <= fs; k++) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - fr * Math.cos(a), zf + fr - fr * Math.sin(a))); }
    loops.push(mid(zf), onDrain(50, zd), onDrain(40, zd), onDrain(40, zd - T), onDrain(50, zd - T), mid(zf - T));
    for (let k = fs; k >= 0; k--) { const a = (Math.PI / 2) * k / fs; loops.push(L(draft + fr - (fr + T) * Math.cos(a), zf + fr - (fr + T) * Math.sin(a))); }
    for (let k = es; k >= 0; k--) { const a = (Math.PI / 2) * k / es; loops.push(L(-er + (er - T) * Math.sin(a), deck - er + (er - T) * Math.cos(a))); }
    loops.push(outer(deck - T));
    part.loft(loops, { closeLoop: true });
  });
}

const circleAt = (cx, cy, r, z, k) => Array.from({ length: k }, (_, i) => { const a = (2 * Math.PI * i) / k; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; });
const ring = (part, cx, cy, prof, k) => part.loft(prof.map(([r, z]) => circleAt(cx, cy, r, z, k)), { closeLoop: true });

/** Basket strainer in the bowl floor, then gasket, drain body, locknut and tailpiece down to `bottom`. */
function drains(mesh, v, bowls, zf, bottom) {
  const { seg, level } = v.detail;
  const rs = seg(14), zd = zf - 4;
  const strainer = mesh.part('basket strainers', CHROME);
  const holes = mesh.part('strainer perforations', DARK);
  const body = mesh.part('drain bodies and tailpieces', CHROME);
  const nuts = mesh.part('drain locknuts', FOOT);
  const washers = mesh.part('drain gaskets', DARK);
  for (const { cx, cy } of bowls) {
    ring(strainer, cx, cy, [[49, zd - 0.5], [48, zd + 2], [45, zd + 3], [40, zd + 2], [36, zd - 3], [34, zd - 10], [32, zd - 10], [32, zd - 13], [38, zd - 13], [40.5, zd - 4]], rs);
    strainer.cyl([cx, cy, zd - 11], [cx, cy, zd - 6], 31, 31, rs);
    strainer.cyl([cx, cy, zd - 7], [cx, cy, zd + 5], 4, 4, seg(8));
    strainer.cyl([cx, cy, zd + 3], [cx, cy, zd + 11], 8, 8, seg(12), 3);
    for (const [count, r, off] of [[4, 13, 0], [8, 23, 0.3]]) for (let k = 0; k < count; k++) {
      const a = off + (2 * Math.PI * k) / count, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      holes.cyl([x, y, zd - 7], [x, y, zd - 5.4], 3.2, 3.2, seg(6));
    }
    ring(washers, cx, cy, [[49, zd - T - 3], [49, zd - T + 0.3], [39.5, zd - T + 0.3], [39.5, zd - T - 3]], rs);
    body.cyl([cx, cy, zd - 34], [cx, cy, zd - 12.5], 37, 37, rs, 2);
    ring(nuts, cx, cy, [[46, zd - 18], [46, zd - T - 2.7], [36, zd - T - 2.7], [36, zd - 18]], seg(8));
    body.cyl([cx, cy, bottom], [cx, cy, zd - 33], 19, 19, seg(12));
    nuts.cyl([cx, cy, zd - 46], [cx, cy, zd - 33.5], 25, 25, seg(12), 2);   // slip nut
    if (level >= 2) for (const z of [3, 7]) body.cyl([cx, cy, bottom + z], [cx, cy, bottom + z + 1.5], 20.5, 20.5, seg(16));
  }
}

function planBowls(plan, bowls) {
  for (const b of bowls) {
    plan.rrect(b.bx0, b.by0, b.bx1, b.by1, b.R);
    plan.rrect(b.bx0 + 26, b.by0 + 26, b.bx1 - 26, b.by1 - 26, Math.max(b.R - 12, 6), 'EQUIP-DETAIL');
    plan.circle(b.cx, b.cy, 49, 'EQUIP-DETAIL').circle(b.cx, b.cy, 34, 'EQUIP-DETAIL').circle(b.cx, b.cy, 8, 'EQUIP-DETAIL');
    plan.circle(b.cx, b.cy, 19, 'EQUIP-HIDDEN');
  }
}

/* ------------------------------------------------------------------ drop-in counter sink */
function dropIn(v, mesh, plan) {
  const { seg } = v.detail;
  const top = v.z0 + v.h, deck = top - 4, zf = top - Math.min(180, v.h * 0.71);
  const back = Math.max(80, v.d * 0.22), side = Math.max(28, v.w * 0.08);
  const bowls = bowlRow(v, bowlCount(v), { side, gap: 32, front: side, back, radius: 70 });
  const R0 = 34, BEAD = 13, cs = seg(7);

  shells(mesh.part('deck and bowl', STEEL), v, bowls, { deck, zf, panel: [v.x0 + 8, v.y0 + 8, v.x1 - 8, v.y1 - 8], corner: 26 });
  drains(mesh, v, bowls, zf, v.z0);

  const rl = (ins, z) => at(rrect(v.x0 + ins, v.y0 + ins, v.x1 - ins, v.y1 - ins, R0 - ins, cs), z);
  mesh.part('rolled rim', CHROME).loft([[0, top - 7], [0.4, top - 4], [2, top - 1.5], [4.5, top], [8.5, top], [11, top - 1.5], [BEAD, deck - 0.3], [BEAD, top - 7]].map(([i, z]) => rl(i, z)), { closeLoop: true });
  mesh.part('rim gasket', GASKET).loft([[3, top - 9], [3, top - 6.8], [12, top - 6.8], [12, top - 9]].map(([i, z]) => rl(i, z)), { closeLoop: true });

  const hx = (v.x0 + v.x1) / 2, hy = v.y1 - BEAD - (back - BEAD) / 2;
  ring(mesh.part('faucet hole lip', CHROME), hx, hy, [[20.5, deck - 0.2], [19.5, deck + 1.6], [17.5, deck + 1.6], [17, deck - 0.2]], seg(18));
  mesh.part('faucet hole', DARK).cyl([hx, hy, deck - 0.5], [hx, hy, deck + 0.5], 17.2, 17.2, seg(18));

  const pads = mesh.part('sound-deadening pads', PAD);
  for (const b of bowls) {
    const reach = Math.min(b.cx - b.bx0, b.bx1 - b.cx) - 39;
    for (const s of [-1, 1]) pads.rbox(b.cx + s * reach * 0.74 - reach * 0.2, b.cy - 60, zf - T - 4, b.cx + s * reach * 0.74 + reach * 0.2, b.cy + 40, zf - T + 0.4, 1.8, 1);
  }

  const clips = mesh.part('mounting clips', FOOT), screws = mesh.part('clip screws', DARK);
  const z = deck - T;
  for (const f of [0.28, 0.72]) for (const [x, y, dx, dy] of [
    [v.x0 + v.w * f, v.y0 + 18, 0, -1], [v.x0 + v.w * f, v.y1 - 26, 0, 1], [v.x0 + 18, v.y0 + v.d * f, -1, 0], [v.x1 - 18, v.y0 + v.d * f, 1, 0]]) {
    const tx = Math.abs(dy), ty = Math.abs(dx);
    const bx = (ax, ay, cx, cy, z0, z1) => clips.box(Math.min(ax, cx), Math.min(ay, cy), z0, Math.max(ax, cx), Math.max(ay, cy), z1);   // hidden under the counter
    bx(x - 11 * tx - 1.5 * ty, y - 11 * ty - 1.5 * tx, x + 11 * tx + 1.5 * ty, y + 11 * ty + 1.5 * tx, z - 20, z + 0.3);
    bx(x - 11 * tx, y - 11 * ty, x + 11 * tx + 9 * dx, y + 11 * ty + 9 * dy, z - 20, z - 17);
    screws.cyl([x + 5.5 * dx, y + 5.5 * dy, z - 27], [x + 5.5 * dx, y + 5.5 * dy, z - 6], 2.4, 2.4, seg(8));
    screws.cyl([x + 5.5 * dx, y + 5.5 * dy, z - 30], [x + 5.5 * dx, y + 5.5 * dy, z - 26], 4.2, 4.2, seg(8));
  }

  plan.rrect(v.x0, v.y0, v.x1, v.y1, R0);
  plan.rrect(v.x0 + BEAD, v.y0 + BEAD, v.x1 - BEAD, v.y1 - BEAD, R0 - BEAD, 'EQUIP-DETAIL');
  planBowls(plan, bowls);
  plan.circle(hx, hy, 17.5, 'EQUIP-DETAIL');
  return `Small drop-in bar sink with ${words(bowls.length)}, a rear ledge with one faucet hole and a basket strainer. Faucet not included.`;
}

/* ------------------------------------------------------------------ floor-standing under-bar unit */
function underBar(v, mesh, plan) {
  const { seg, level } = v.detail;
  const n = bowlCount(v), top = v.z0 + v.h, mx = (v.x0 + v.x1) / 2;
  const rim = top - 203;                       // front edge, about 30 in on a 38 in unit
  const deck = rim - 9, zf = deck - 250;
  const sf = v.y1 - 48;                        // front face of the backsplash
  const splashTop = rim + 105;
  const bowls = bowlRow(v, n, { side: 36, gap: 40, front: 52, back: 128, radius: 62 });

  shells(mesh.part('deck and bowls', STEEL), v, bowls, { deck, zf, panel: [v.x0 + 7, v.y0 + 7, v.x1 - 7, sf + 3], corner: 14 });
  drains(mesh, v, bowls, zf, zf - 130);

  // rolled edge along the front and both ends, over a turned-down flange
  const edge = mesh.part('rolled front and end edges', CHROME);
  const br = 8, c = 22, path = [[v.x0 + br, sf + 2, rim - br]];
  const k = seg(5);
  for (let i = 0; i <= k; i++) { const a = Math.PI + (Math.PI / 2) * i / k; path.push([v.x0 + br + c + c * Math.cos(a), v.y0 + br + c + c * Math.sin(a), rim - br]); }
  for (let i = 0; i <= k; i++) { const a = 1.5 * Math.PI + (Math.PI / 2) * i / k; path.push([v.x1 - br - c + c * Math.cos(a), v.y0 + br + c + c * Math.sin(a), rim - br]); }
  path.push([v.x1 - br, sf + 2, rim - br]);
  edge.sweep(path, br, seg(8));
  const flange = mesh.part('turned-down flange', STEEL);
  flange.rbox(v.x0 + br + c - 2, v.y0 + 1, rim - 48, v.x1 - br - c + 2, v.y0 + 5, rim - br, 1.5, 1);
  for (const x of [v.x0 + 1, v.x1 - 5]) flange.rbox(x, v.y0 + br + c - 2, rim - 48, x + 4, sf + 4, rim - br, 1.5, 1);
  const corner = (cx, a0) => {
    const arc = (r) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + (Math.PI / 2) * i / k; return [cx + r * Math.cos(a), v.y0 + br + c + r * Math.sin(a)]; });
    flange.extrude([...arc(c + br - 1), ...arc(c + br - 5).reverse()], 'z', rim - 48, rim - br);
  };
  corner(v.x0 + br + c, Math.PI); corner(v.x1 - br - c, 1.5 * Math.PI);

  // backsplash: formed channel with a rounded top
  const q = seg(4), rr = 14, prof = [[sf, rim - 48], [v.y1, rim - 48]];
  for (let i = 0; i <= q; i++) { const a = (Math.PI / 2) * i / q; prof.push([v.y1 - rr + rr * Math.cos(a), splashTop - rr + rr * Math.sin(a)]); }
  for (let i = 0; i <= q; i++) { const a = Math.PI / 2 + (Math.PI / 2) * i / q; prof.push([sf + rr + rr * Math.cos(a), splashTop - rr + rr * Math.sin(a)]); }
  mesh.part('backsplash', STEEL).extrude(prof, 'x', v.x0, v.x1);

  // splash-mounted faucet: two valves, a bridge, a swivel gooseneck
  const faucet = mesh.part('faucet body and gooseneck spout', CHROME);
  const levers = mesh.part('lever handles', CHROME);
  const caps = mesh.part('hot and cold index caps', DARK);
  const fz = rim + 55, fy = sf - 28, half = Math.min(101.6, v.w * 0.25);
  for (const s of [-1, 1]) {
    const x = mx + s * half;
    faucet.cyl([x, sf - 7, fz], [x, sf + 1, fz], 30, 30, seg(14), 3);
    faucet.cyl([x, sf - 44, fz], [x, sf - 4, fz], 17, 17, seg(14), 3);
    faucet.cyl([x, sf - 54, fz], [x, sf - 43, fz], 13, 13, seg(8), 1.5);
    levers.cyl([x, sf - 66, fz], [x, sf - 53, fz], 15, 15, seg(14), 4);
    levers.cyl([x, sf - 60, fz], [x + s * 62, sf - 66, fz + 4], 7, 5.5, seg(10), 2);
    caps.cyl([x, sf - 68, fz], [x, sf - 65.5, fz], 6, 6, seg(10));
  }
  faucet.cyl([mx - half, fy, fz], [mx + half, fy, fz], 11, 11, seg(12));
  faucet.cyl([mx, fy, fz - 17], [mx, fy, fz + 22], 19, 19, seg(16), 4);
  const sr = 11, ar = 62, zc = top - sr - ar, ya = fy - ar;
  const neck = [[mx, fy, fz + 18]];
  const na = seg(12);
  for (let i = 0; i <= na; i++) { const a = Math.PI * i / na; neck.push([mx, ya + ar * Math.cos(a), zc + ar * Math.sin(a)]); }
  neck.push([mx, ya - ar, zc - 24]);
  faucet.sweep(neck, sr, seg(12));
  faucet.cyl([mx, fy, fz + 20], [mx, fy, fz + 36], 15, 15, seg(14), 2);   // swivel collar
  faucet.cyl([mx, ya - ar, zc - 40], [mx, ya - ar, zc - 20], 14, 14, seg(14), 2);   // aerator

  // legs with welded sockets and adjustable bullet feet, braced at both ends and at the back
  const legs = mesh.part('legs', LEG), sockets = mesh.part('leg sockets', STEEL), feet = mesh.part('adjustable feet', FOOT), braces = mesh.part('cross braces', LEG);
  const lx = [v.x0 + 31, v.x1 - 31], ly = [v.y0 + 40, v.y1 - 40], bz = v.z0 + 230;
  for (const x of lx) for (const y of ly) {
    legs.cyl([x, y, v.z0 + 45], [x, y, deck - 40], 20.6, 20.6, seg(12));
    sockets.revolve([[deck - 70, 22], [deck - 66, 25], [deck - 12, 26], [deck - 6, 29], [deck - T - 0.3, 29]], x, y, seg(12));
    feet.revolve([[v.z0, 14], [v.z0 + 4, 17], [v.z0 + 40, 22], [v.z0 + 48, 22.5], [v.z0 + 50, 21]], x, y, seg(12));
    braces.cyl([x, y, bz - 20], [x, y, bz + 20], 23.5, 23.5, seg(12));   // brace clamp
    if (level >= 2) feet.cyl([x, y, v.z0 + 43], [x, y, v.z0 + 45], 24, 24, seg(16));
  }
  for (const x of lx) braces.cyl([x, ly[0], bz], [x, ly[1], bz], 13, 13, seg(12));
  braces.cyl([lx[0], ly[1], bz], [lx[1], ly[1], bz], 13, 13, seg(12));

  plan.rrect(v.x0, v.y0, v.x1, v.y1, 20);
  plan.poly([[v.x0 + 2 * br, sf], [v.x0 + 2 * br, v.y0 + 2 * br], [v.x1 - 2 * br, v.y0 + 2 * br], [v.x1 - 2 * br, sf]], 'EQUIP-DETAIL', false);
  plan.line(v.x0, sf, v.x1, sf);
  planBowls(plan, bowls);
  for (const s of [-1, 1]) {
    const x = mx + s * half;
    plan.circle(x, sf - 58, 12, 'EQUIP-DETAIL').rect(x - 11, sf - 44, x + 11, sf, 'EQUIP-DETAIL').line(x, sf - 60, x + s * 62, sf - 66, 'EQUIP-DETAIL');
  }
  plan.line(mx - half, fy, mx + half, fy, 'EQUIP-DETAIL');
  plan.rrect(mx - sr, ya - ar - sr, mx + sr, fy, sr, 'EQUIP-DETAIL').circle(mx, ya - ar, 14, 'EQUIP-DETAIL').circle(mx, fy, 19, 'EQUIP-DETAIL');
  for (const x of lx) { for (const y of ly) plan.circle(x, y, 20.6, 'EQUIP-HIDDEN'); plan.line(x, ly[0], x, ly[1], 'EQUIP-HIDDEN'); }
  plan.line(lx[0], ly[1], lx[1], ly[1], 'EQUIP-HIDDEN');
  return `Under-bar stainless sink with ${words(n)}, a backsplash with a gooseneck faucet and two lever valves, and braced legs with adjustable feet.`;
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan();
  const description = (isDropIn(v) ? dropIn : underBar)(v, mesh, plan);
  return finish(v, { mesh, plan, description });
}
