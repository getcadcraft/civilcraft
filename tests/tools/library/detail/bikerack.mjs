/* SPDX-License-Identifier: Apache-2.0 */
/** bikerack.mjs - generic inverted-U bike rack (site/landscape): steel tube loops with a flange foot and two anchor bolts each. Original geometry. */
import { Acc } from './com-core.mjs';

export function bikeRackDetail(base) {
  const a = new Acc(base.body);
  const W = a.W, H = a.H, cy = a.cy;
  const pitch = 750;
  const n = Math.max(1, Math.round(W / pitch));
  const span = W / n;
  const r = 21;                                   // 42 mm tube
  const loopW = Math.max(200, Math.min(span * 0.8, 650));   // outside width of one loop
  const hw = loopW / 2 - r, Rb = Math.min(hw, H * 0.35);      // centreline half width, bend radius
  const zTop = a.Z1 - r, zLeg = zTop - Rb;
  for (let i = 0; i < n; i++) {
    const cx = a.X0 + span * (i + 0.5);
    const pts = [[cx - hw, cy, a.Z0 + 8], [cx - hw, cy, zLeg]];
    for (let k = 1; k <= 8; k++) { const t = Math.PI / 2 * k / 8; pts.push([cx - hw + Rb - Math.cos(t) * Rb, cy, zLeg + Math.sin(t) * Rb]); }
    for (let k = 8; k >= 0; k--) { const t = Math.PI / 2 * k / 8, q = [cx + hw - Rb + Math.cos(t) * Rb, cy, zLeg + Math.sin(t) * Rb], l = pts[pts.length - 1]; if (Math.hypot(q[0] - l[0], q[2] - l[2]) > 1) pts.push(q); }
    pts.push([cx + hw, cy, a.Z0 + 8]);
    for (let k = 0; k < pts.length - 1; k++) a.tube([pts[k], pts[k + 1]], [r, r], 10);   // short straight pieces: no twist where the path bends
    for (let k = 1; k < pts.length - 1; k++) a.ell(pts[k][0], pts[k][1], pts[k][2], r, r, r, 10, 6);   // round the joints
    for (const sx of [-1, 1]) {
      const fx = cx + sx * hw;
      a.box(fx - 60, cy - 60, a.Z0, fx + 60, cy + 60, a.Z0 + 8);       // flange foot
      for (const dy of [-35, 35]) a.cyl(fx, cy + dy, a.Z0 + 8, a.Z0 + 20, 7, 8);   // anchor bolt heads
      a.circ(fx, cy, r);                                               // tube in plan
      a.rect(fx - 60, cy - 60, fx + 60, cy + 60);                      // foot in plan
    }
    a.line(cx - hw, cy, cx + hw, cy);                                  // the loop's line in plan
  }
  a.log('Added the inverted-U tube loops, flange feet and anchor bolts (plan and 3D).');
  return a.out();
}
