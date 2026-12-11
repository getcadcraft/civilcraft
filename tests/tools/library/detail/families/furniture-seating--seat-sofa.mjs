/* SPDX-License-Identifier: Apache-2.0 */
/** Two- and three-seat sofa: legs, frame, track arms, raked back, loose seat and back cushions with welts. */
import { Mesh, Plan, rrect, loft, seg as S } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const seatsOf = (v) => (/three|3[- ]seat/i.test(v.name) ? 3 : 2);
export const changelog = (v) => {
  const n = seatsOf(v);
  return `Detailed model: ${n} crowned seat cushions and ${n} leaning back cushions with piped seams, two rounded arms with piped fronts, a raked back, the seat frame with dust cover, four tapered legs with floor glides${n > 2 ? ' and a center support leg' : ''}. The 3D body now fills the item's stated depth and height. New plan symbol.`;
};
export const basic = null;
export const overCap = null;

/** Convex CCW polygon moved inward by `ins`, corners rounded to radius r[i] - ins. */
function roundPoly(P, R, ins, n) {
  const N = P.length, unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const out = [];
  for (let i = 0; i < N; i++) {
    const u = unit(P[(i + N - 1) % N], P[i]), w = unit(P[i], P[(i + 1) % N]);
    const n0 = [-u[1], u[0]], n1 = [-w[1], w[0]];
    const turn = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1])));
    const r = Math.max(R[i] - ins, 0.6), d = ins + r;
    // center: at distance d inside both edges
    const k = d / (1 + n0[0] * n1[0] + n0[1] * n1[1]);
    const c = [P[i][0] + (n0[0] + n1[0]) * k, P[i][1] + (n0[1] + n1[1]) * k];
    const a0 = Math.atan2(-n0[1], -n0[0]);
    for (let s = 0; s <= n; s++) { const a = a0 + (turn * s) / n; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  }
  return out;
}
/** Rounded prism: profile(inset) -> 2D loop, run along t0..t1 with both end edges rounded by e. map(a, b, t) -> xyz. */
function prism(profile, t0, t1, e, map, fs = S(3, 2)) {
  const loops = [];
  const at = (ins, t) => loops.push(profile(ins).map(([a, b]) => map(a, b, t)));
  for (let i = 0; i <= fs; i++) { const a = (Math.PI / 2) * i / fs; at(e * (1 - Math.sin(a)), t0 + e * (1 - Math.cos(a))); }
  for (let i = fs; i >= 0; i--) { const a = (Math.PI / 2) * i / fs; at(e * (1 - Math.sin(a)), t1 - e * (1 - Math.cos(a))); }
  return loft(loops);
}
const K = 1 - Math.SQRT1_2;   // inset of the 45 degree point of a unit fillet

/**
 * Loose cushion over the rectangle a0..a1, b0..b1, thickness z0..z1: rounded edges and a domed top. The dome's rings move in by equal
 * distances while their corners grow rounder, so the face reads as stuffed fabric with no diagonal creases.
 */
function cushion(a0, b0, a1, b1, z0, z1, corner, rb, rt, crown) {
  const half = Math.min(a1 - a0, b1 - b0) / 2, n = S(4, 2), fs = S(3, 2), rings = S(5, 3);
  const loop = (ins, r = Math.max(corner - ins, 4)) => rrect(a0 + ins, b0 + ins, a1 - ins, b1 - ins, r, n);
  const loops = [], at = (ins, z, r) => loops.push(loop(ins, r).map(([x, y]) => [x, y, z]));
  for (let i = 0; i <= fs; i++) { const a = (Math.PI / 2) * i / fs; at(rb * (1 - Math.sin(a)), z0 + rb * (1 - Math.cos(a))); }
  for (let i = fs; i >= 0; i--) { const a = (Math.PI / 2) * i / fs; at(rt * (1 - Math.sin(a)), z1 - rt * (1 - Math.cos(a))); }
  for (let i = 1; i <= rings; i++) {
    const f = (i / rings) * 0.94, ins = rt + (half - rt) * f;
    at(ins, z1 + crown * (1 - (1 - f) ** 2), Math.min(corner - rt + (half - corner + rt) * Math.sqrt(f), half - ins));
  }
  return { solid: loft(loops), loop };
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { level } = v.detail;
  const n = seatsOf(v), W = v.w, D = v.d, H = v.h, z0 = v.z0;
  const cx = (v.x0 + v.x1) / 2, X0 = cx - W / 2, X1 = cx + W / 2;
  const yB = (v.y0 + v.y1) / 2 + D / 2, yF = yB - D;
  const legH = 130, railTop = z0 + 305, seatTop = z0 + 445, armTop = z0 + H * 0.73, backTop = z0 + H - 105;
  const armW = Math.min(185, W * 0.12), xi0 = X0 + armW, xi1 = X1 - armW;

  const frame = mesh.part('seat frame', '#667789');
  const cover = mesh.part('dust cover', '#2b2d30');
  const arms = mesh.part('arms', '#6d7f92');
  const back = mesh.part('back frame', '#647588');
  const seats = mesh.part('seat cushions', '#7d90a3');
  const backs = mesh.part('back cushions', '#8598aa');
  const welt = mesh.part('welt piping', '#4c5a69');
  const legs = mesh.part('legs', '#7a5434');
  const glides = mesh.part('floor glides', '#26282a');

  // seat frame: front rail and deck between the arms
  frame.rbox(xi0 - 8, yF + 22, z0 + legH, xi1 + 8, yB - 60, railTop, 18, S(3, 1));
  cover.box(xi0 + 20, yF + 60, z0 + legH - 4, xi1 - 20, yB - 80, z0 + legH + 1);
  // seam along the lower front rail
  welt.sweep([[xi0 - 2, yF + 23, z0 + legH + 28], [xi1 + 2, yF + 23, z0 + legH + 28]], 4, S(6, 4));

  // arms: front-view profile run front to back
  const er = 32;
  for (const [a, b] of [[X0, xi0], [xi1, X1]]) {
    const P = [[a, z0 + legH], [b, z0 + legH], [b, armTop], [a, armTop]];
    const prof = (ins) => roundPoly(P, [18, 18, 72, 72], ins, S(5, 2));
    arms.add(prism(prof, yF, yB, er, (x, z, y) => [x, y, z]));
    welt.sweep(prof(er * K).map(([x, z]) => [x, yF + er * K + 1, z]), 5, S(5, 4), true);
  }

  // back frame: side-view profile (y, z) between the arms, front face raked
  const yMid = yB - 232, zMid = z0 + 420, yTop = yB - 150;
  const BP = [[yMid, z0 + legH], [yB, z0 + legH], [yB, backTop], [yTop, backTop], [yMid, zMid]];
  back.add(prism((ins) => roundPoly(BP, [14, 14, 55, 55, 30], ins, S(4, 2)), xi0 - 6, xi1 + 6, 10, (y, z, x) => [x, y, z], S(2, 1)));
  // top seam of the outside back
  welt.sweep([[xi0 - 2, yB - 17, backTop - 17], [xi1 + 2, yB - 17, backTop - 17]], 4, S(6, 4));

  const cw = (xi1 - xi0) / n, gap = 3;
  // seat cushions
  const sy0 = yF + 4, sy1 = yMid + 12, sz0 = railTop - 4, rt = 42, rb = 26, crown = 18;
  for (let i = 0; i < n; i++) {
    const a = xi0 + i * cw + gap, b = xi0 + (i + 1) * cw - gap;
    const { solid, loop } = cushion(a, sy0, b, sy1, sz0, seatTop, 48, rb, rt, crown);
    seats.add(solid);
    for (const [r, z] of [[rt, seatTop - rt * K], [rb, sz0 + rb * K]]) welt.sweep(loop(r * K - 0.8).map(([x, y]) => [x, y, z]), 4.5, S(5, 4), true);
  }

  // back cushions: made flat (u across, s up the slope, t out of the back), then leaned onto the back frame
  const lean = Math.atan2(yTop - yMid, backTop - zMid), c = Math.cos(lean), s = Math.sin(lean);
  const T = 145, brt = 55, brb = 24, bcrown = 34, zb = seatTop - 8;
  const yb = yMid + (zb - zMid) * Math.tan(lean) + 8;
  // length up the slope so that the highest point is exactly the item height
  const topOf = (L) => Math.max(...cushion(0, 0, 400, L, 0, T, 70, brb, brt, bcrown).solid.V.map(([, q, t]) => zb + q * c + t * s));
  let L = (z0 + H - zb) / c;
  for (let k = 0; k < 6; k++) L += (z0 + H - topOf(L)) / c;
  const place = ([u, q, t]) => [u, yb + q * s - t * c, zb + q * c + t * s];
  for (let i = 0; i < n; i++) {
    const a = xi0 + i * cw + gap, b = xi0 + (i + 1) * cw - gap;
    const { solid: m, loop } = cushion(a, 0, b, L, 0, T, 70, brb, brt, bcrown);
    backs.add({ V: m.V.map(place), F: m.F });
    welt.sweep(loop(brt * K - 0.8).map(([x, q]) => place([x, q, T - brt * K])), 4.5, S(5, 4), true);
  }

  // legs: tapered, on glides, under a small collar
  const spots = [[X0 + 75, yF + 75], [X1 - 75, yF + 75], [X0 + 75, yB - 70], [X1 - 75, yB - 70]];
  for (const [x, y] of spots) {
    glides.cyl([x, y, z0], [x, y, z0 + 9], 17, 17, S(12, 8), 3, 1);
    legs.cyl([x, y, z0 + 8], [x, y, z0 + legH - 14], 19, 30, S(16, 8), 3, 1);
    legs.cyl([x, y, z0 + legH - 15], [x, y, z0 + legH + 3], 38, 38, S(16, 8), 4, 1);
    if (level >= 2) glides.cyl([x, y, z0 + 15], [x, y, z0 + 24], 21.5, 22.5, S(16, 8));
  }
  if (n > 2) {
    const y = (yF + yB) / 2;
    glides.cyl([cx, y, z0], [cx, y, z0 + 12], 28, 28, S(12, 8), 3, 1);
    legs.cyl([cx, y, z0 + 11], [cx, y, z0 + legH - 2], 22, 22, S(12, 8), 2, 1);
    spots.push([cx, y]);
  }

  plan.rrect(X0, yF, X1, yB, 30);
  plan.rrect(X0, yF, xi0, yB, 30).rrect(xi1, yF, X1, yB, 30);
  plan.line(xi0, yTop, xi1, yTop, 'EQUIP-DETAIL');
  for (let i = 0; i < n; i++) {
    const a = xi0 + i * cw + gap, b = xi0 + (i + 1) * cw - gap;
    plan.rrect(a, sy0, b, sy1, 48, 'EQUIP-DETAIL');
    plan.rrect(a, yb - T - bcrown, b, yTop, 50, 'EQUIP-DETAIL');
  }
  for (const x of [X0 + armW / 2, X1 - armW / 2]) plan.line(x, yF + 40, x, yB - 40, 'EQUIP-DETAIL');
  for (const [x, y] of spots) plan.circle(x, y, 30, 'EQUIP-HIDDEN');

  return finish(v, { mesh, plan, description: `${n === 3 ? 'Three' : 'Two'}-seat upholstered sofa with loose seat and back cushions, padded arms and short tapered legs.` });
}
