/* SPDX-License-Identifier: Apache-2.0 */
/** fx-elec2.mjs - real 3D and plan for generic electrical, lighting, device and cabled security items that were plain boxes (R9 fix, slice elec2). Original geometry, built from boxes, tubes, ellipsoids. mm, z up, front at -Y, wall at y = 0. */
const PI = Math.PI;

// ---------- small helpers ----------
/** screw head on a front (-Y) face at (x, z), face at y */
function screw(a, x, y, z, r = 3.2, seg = 12) { a.ycyl(y - 2, y, x, z, r, seg); a.box(x - r * 0.9, y - 2.6, z - 0.5, x + r * 0.9, y - 2, z + 0.5); }
/** screw head on a ceiling-facing (down) face at (x, y), face at z */
function zscrew(a, x, y, z, r = 3, seg = 10) { a.cyl(x, y, z - 2, z, r, seg); a.box(x - r * 0.9, y - 0.5, z - 2.6, x + r * 0.9, y + 0.5, z - 2); }
/** small round LED lens on a front face */
function led(a, x, y, z, r = 1.6) { a.ell(x, y, z, r, r * 0.8, r, 8, 5); }
/** a path of short 2-point tubes with small joints (no twist at bends) */
function path(a, pts, r, seg = 10) { for (let i = 0; i < pts.length - 1; i++) a.tube([pts[i], pts[i + 1]], [r, r], seg); for (let i = 1; i < pts.length - 1; i++) a.ell(pts[i][0], pts[i][1], pts[i][2], r, r, r, 10, 6); }
/** a dome (ellipsoid) with meridian ribs, hanging below zc (ceiling facing down) */
function ribbedDome(a, cx, cy, zc, rx, rz, nr, rr = 1.1) {
  a.ell(cx, cy, zc, rx, rx, rz, 24, 10);
  for (let i = 0; i < nr; i++) {
    const g = (i / nr) * 2 * PI, pts = [];
    for (let k = 0; k <= 4; k++) { const t = (k / 4) * PI / 2, rad = rx * 1.02 * Math.cos(t); pts.push([cx + Math.cos(g) * rad, cy + Math.sin(g) * rad, zc - rz * 1.02 * Math.sin(t)]); }
    for (let k = 0; k < 4; k++) a.tube([pts[k], pts[k + 1]], [rr, rr], 5);
  }
}
/** wall plate (frame with an opening) */
function plateFrame(a, x0, z0, x1, z1, ox0, oz0, ox1, oz1, yf, t) {
  a.box(x0, yf, z0, ox0, yf + t, z1).box(ox1, yf, z0, x1, yf + t, z1).box(ox0, yf, z0, ox1, yf + t, oz0).box(ox0, yf, oz1, ox1, yf + t, z1);
}
/** a 1U rack unit shell: full-width front panel, narrower chassis, ears with slotted holes, top vent slots, handles */
function rack(a, o = {}) {
  const { X0, X1, YF, YB, Z0, Z1, cx } = a, t = 4, ear = o.ear ?? 20;
  a.outline();
  a.box(X0, YF, Z0, X1, YF + t, Z1);                                   // front panel with the ears
  a.box(X0 + ear, YF + t, Z0 + 1, X1 - ear, YB, Z1 - 1);                // chassis
  for (const sx of [-1, 1]) {
    const ex = sx < 0 ? X0 + ear / 2 : X1 - ear / 2;
    for (const dz of [-14, 14]) { a.ycyl(YF - 1.6, YF, ex, (Z0 + Z1) / 2 + dz, 3.4, 14); a.box(ex - 2.2, YF - 2, (Z0 + Z1) / 2 + dz - 0.5, ex + 2.2, YF - 1.6, (Z0 + Z1) / 2 + dz + 0.5); }
    a.line(sx < 0 ? X0 + ear : X1 - ear, YF, sx < 0 ? X0 + ear : X1 - ear, YB, 'EQUIP-HIDDEN');
  }
  // top vent slots and cover screws
  const nv = o.vents ?? 18;
  for (let i = 0; i < nv; i++) { const x = X0 + ear + 30 + ((X1 - X0 - 2 * ear - 60) * i) / (nv - 1); a.box(x - 1.5, YF + 60, Z1 - 1, x + 1.5, YB - 40, Z1 + 0.6); }
  for (const x of [X0 + ear + 14, X1 - ear - 14]) for (const y of [YF + 40, YB - 20]) a.cyl(x, y, Z1 - 0.5, Z1 + 1.2, 3.4, 12);
  // rubber feet
  for (const x of [X0 + ear + 25, X1 - ear - 25]) for (const y of [YF + 40, YB - 25])
  a.rect(X0 + ear, YF, X1 - ear, YB, 'EQUIP-HIDDEN');
}
/** an RJ45 port in a front panel at (x, z) */
function rj45(a, x, z, yf, w = 15.5, h = 13.5) {
  a.frame(x - w / 2, z - h / 2, x + w / 2, z + h / 2, yf - 2.4, yf + 8, 1.4);
  a.box(x - w / 2 + 1.4, yf + 6, z - h / 2 + 1.4, x + w / 2 - 1.4, yf + 8, z + h / 2 - 1.4);
  a.box(x - 3.5, yf + 3, z + h / 2 - 3.2, x + 3.5, yf + 6, z + h / 2 - 1.4);   // latch notch
  for (let k = -3; k <= 3; k++) a.box(x + k * 1.6 - 0.35, yf + 2, z - h / 2 + 1.4, x + k * 1.6 + 0.35, yf + 5, z - h / 2 + 3.4);   // contacts
}
/** a screw-terminal block on a front face: n ways of pitch p, at (x0, z) */
function terminals(a, x0, y, z, n, p = 5, h = 9, d = 9) {
  a.box(x0, y - d, z - h / 2, x0 + n * p, y, z + h / 2);
  for (let i = 0; i < n; i++) { const x = x0 + p * (i + 0.5); a.ycyl(y - d - 1.2, y - d, x, z + h * 0.15, p * 0.32, 10); a.box(x - p * 0.3, y - d - 1.6, z + h * 0.15 - 0.4, x + p * 0.3, y - d - 1.2, z + h * 0.15 + 0.4); a.box(x - p * 0.3, y - d - 0.2, z - h * 0.45, x + p * 0.3, y - d + 0.4, z - h * 0.2); }
}

// ---------- types ----------
function troffer(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  a.outline();
  const fz = Z0 + 14, bd = 26;
  a.box(X0, YF, Z0, X0 + bd, YB, fz).box(X1 - bd, YF, Z0, X1, YB, fz).box(X0 + bd, YF, Z0, X1 - bd, YF + bd, fz).box(X0 + bd, YB - bd, Z0, X1 - bd, YB, fz);   // door frame
  a.box(X0 + bd - 2, YF + bd - 2, Z0 + 5, X1 - bd + 2, YB - bd + 2, Z0 + 9);                                                                             // lens
  const pitch = 14;
  for (let x = X0 + bd + 6; x < X1 - bd - 4; x += pitch) a.box(x, YF + bd, Z0, x + 5, YB - bd, Z0 + 5);                                                  // prismatic ribs
  for (let y = YF + bd + 12; y < YB - bd - 8; y += 60) a.box(X0 + bd, y, Z0 + 1, X1 - bd, y + 3, Z0 + 5);                                                   // cross ribs
  a.box(X0 + 12, YF + 12, fz, X1 - 12, YB - 12, Z1 - 22);                                                                                                // housing
  a.box(X0 + 4, YF + 4, fz, X0 + 12, YB - 4, fz + 18).box(X1 - 12, YF + 4, fz, X1 - 4, YB - 4, fz + 18);                                                 // fold flanges
  a.box(cx - 90, cy - 30, Z1 - 22, cx + 90, cy + 30, Z1 - 6);                                                                                            // driver cover
  for (const x of [cx - 78, cx + 78]) a.cyl(x, cy, Z1 - 6, Z1 - 3, 4, 12);
  for (const dx of [-1, 1]) { const x = cx + dx * Math.min(W * 0.3, 300); a.cyl(x, YB - 22, Z1 - 22, Z1, 12, 14); a.cyl(x, YB - 22, Z1, Z1 + 0.02, 12, 14); }   // knockouts
  for (const y of [YF + D * 0.25, YB - D * 0.25]) a.box(X0 + 12, y - 12, Z1 - 24, X1 - 12, y + 12, Z1 - 22);                                              // hanger channels
  for (const x of [X0 + 70, X1 - 70]) for (const y of [YF + 16, YB - 16]) zscrew(a, x, y, Z0 + 14, 3);
  a.rect(X0 + bd, YF + bd, X1 - bd, YB - bd, 'EQUIP-DETAIL');
  for (let x = X0 + bd + 6; x < X1 - bd; x += pitch * 2) a.line(x, YF + bd, x, YB - bd, 'EQUIP-DETAIL');
  a.log('Added the door frame, the ribbed prismatic lens, the folded housing, driver cover and knockouts (plan and 3D).');
}

function underCabinet(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cy } = a;
  a.outline();
  a.box(X0 + 6, YF, Z0 + 9, X1 - 6, YB, Z1);                                           // housing
  a.box(X0 + 14, YF + 6, Z0 + 2, X1 - 14, YB - 14, Z0 + 9);                            // diffuser
  for (let x = X0 + 18; x < X1 - 18; x += 7) a.box(x, YF + 8, Z0, x + 2.4, YB - 16, Z0 + 2);   // lens ribs
  for (const [x0, x1] of [[X0, X0 + 6], [X1 - 6, X1]]) a.box(x0, YF, Z0 + 4, x1, YB, Z1);   // end caps
  a.xcyl(X1 - 6, X1 - 3, cy, Z0 + 16, 4, 10);                                              // link port
  a.box(X0 + 2, YF + 2, Z0 + 12, X0 + 6, YF + 14, Z0 + 20);                                // switch
  a.box(X0 + 12, YB - 14, Z0 + 4, X1 - 12, YB, Z0 + 9);                                   // back lip
  for (const x of [X0 + W * 0.2, X1 - W * 0.2]) { a.box(x - 18, YF - 0, Z1 - 3, x + 18, YF + 12, Z1); zscrew(a, x, YF + 6, Z1 - 0.01, 2.4); }
  const n = Math.round(W / 38);
  for (let i = 0; i < n; i++) { const x = X0 + 22 + ((W - 44) * (i + 0.5)) / n; a.ell(x, cy, Z0 + 2, 5, 5, 2, 10, 5); }
  a.line(X0 + 14, YF + 6, X1 - 14, YF + 6, 'EQUIP-DETAIL'); a.line(X0 + 14, YB - 14, X1 - 14, YB - 14, 'EQUIP-DETAIL');
  a.rect(X0 + 14, YF + 6, X1 - 14, YB - 14, 'EQUIP-DETAIL');
  a.log('Added the housing, ribbed diffuser, LED row, end caps, link port, switch and mounting clips (plan and 3D).');
}

function vanity(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a, n = W > 700 ? 4 : 3, zc = Z0 + 45;
  a.outline();
  a.box(X0, YB - 14, zc - 28, X1, YB, zc + 28);                                         // back plate
  a.box(X0 + 8, YB - 22, zc - 22, X1 - 8, YB - 14, zc + 22);
  a.box(X0 + 4, YB - 36, zc - 10, X1 - 4, YB - 22, zc + 10);                            // bar cover
  for (const x of [X0 + 30, X1 - 30]) { a.ycyl(YB - 16, YB - 14, x, zc, 5, 12); a.box(x - 3, YB - 16.5, zc - 0.5, x + 3, YB - 16, zc + 0.5); }
  for (let i = 0; i < n; i++) {
    const x = X0 + (W * (i + 0.5)) / n, r = Math.min(34, W / n * 0.32);
    a.ycyl(YB - 36, YB - 46, x, zc, 12, 12);
    a.cyl(x, YB - 46, zc, Z0 + 100, 8, 10); a.cyl(x, YB - 46, Z0 + 98, Z0 + 108, 14, 12);        // socket
    a.cone(x, YB - 46, Z0 + 100, Z0 + 140, r * 0.8, r, 20);                                     // shade
    a.cone(x, YB - 46, Z0 + 140, Z0 + 150, r, r * 0.97, 20);
    a.ell(x, YB - 46, Z0 + 114, 20, 20, 26, 14, 8);                                             // bulb
    a.circ(x, YB - 46, r);
  }
  a.line(X0, YB - 14, X1, YB - 14, 'EQUIP-DETAIL');
  a.log('Added the back plate, bar cover, ' + n + ' sockets with bulbs and glass shades (plan and 3D).');
}

function lantern(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const ly = YB - D * 0.62, hw = W * 0.34, zb = Z0 + 40;
  a.circ(cx, ly, hw * 1.2); a.rect(cx - 50, YB - 14, cx + 50, YB);
  a.box(cx - 40, YB - 12, Z0 + 110, cx + 40, YB, Z1 - 20); a.box(cx - 48, YB - 15, Z1 - 40, cx + 48, YB - 12, Z1 - 16); a.box(cx - 48, YB - 15, Z0 + 114, cx + 48, YB - 12, Z0 + 138);   // back plate with caps
  for (const z of [Z0 + 140, Z1 - 60]) screw(a, cx, YB - 15, z, 3);
  a.tube([[cx, YB - 12, Z1 - 80], [cx, YB - 40, Z1 - 80], [cx, ly + hw * 0.4, Z1 - 80], [cx, ly + hw * 0.1, Z1 - 100]], [8, 7, 7, 7], 10);          // arm
  a.ell(cx, YB - 40, Z1 - 80, 9, 9, 9, 10, 6);
  for (let i = 0; i < 4; i++) { const k = hw * (0.6 + 0.1 * i); a.box(cx - k, ly - k, zb + i * 6, cx + k, ly + k, zb + i * 6 + 6); }                    // stepped base
  a.box(cx - hw * 0.9, ly - hw * 0.9, zb + 24, cx + hw * 0.9, ly + hw * 0.9, zb + 40);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.cyl(cx + sx * hw * 0.84, ly + sy * hw * 0.84, zb + 40, Z1 - 100, 4.5, 10);                // posts
  const zt = Z1 - 100;
  for (const s of [-1, 1]) { a.box(cx + s * hw * 0.84 - 1, ly - hw * 0.8, zb + 44, cx + s * hw * 0.84 + 1, ly + hw * 0.8, zt - 4); a.box(cx - hw * 0.8, ly + s * hw * 0.84 - 1, zb + 44, cx + hw * 0.8, ly + s * hw * 0.84 + 1, zt - 4); }   // glass
  a.box(cx - hw * 0.95, ly - hw * 0.95, zt - 4, cx + hw * 0.95, ly + hw * 0.95, zt + 10);                                                         // top collar
  for (let i = 0; i < 6; i++) { const k = hw * (1.3 - 0.18 * i); a.box(cx - k, ly - k, zt + 10 + i * 6.5, cx + k, ly + k, zt + 10 + i * 6.5 + 6.5); }   // stepped pyramid roof
  a.cyl(cx, ly, zt + 49, zt + 52, hw * 0.3, 12); a.ell(cx, ly, zt + 60, 9, 9, 12, 10, 6);                                                        // finial
  a.ell(cx, ly, zb + 100, 16, 16, 26, 14, 8); a.cyl(cx, ly, zb + 40, zb + 76, 7, 10);                                                             // bulb and socket
  a.rect(cx - hw, ly - hw, cx + hw, ly + hw, 'EQUIP-DETAIL'); a.line(cx, YB - 14, cx, ly + hw, 'EQUIP-DETAIL');
  a.log('Added the wall plate and arm, the four-post lantern with glass panes, collar, pyramid roof, finial and bulb (plan and 3D).');
}

function sconce(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx } = a;
  const dbl = /double/i.test(name), zc = Z0 + H * 0.42;
  const R = Math.min(W * (dbl ? 0.2 : 0.3), D * 0.38, 62), pw = Math.min(W * 0.34, 60);
  a.rect(cx - pw / 2, YB - 16, cx + pw / 2, YB);
  a.box(cx - pw / 2, YB - 16, Z0 + H * 0.14, cx + pw / 2, YB - 8, Z1 - H * 0.14);          // back plate
  a.box(cx - pw / 2 + 5, YB - 20, Z0 + H * 0.18, cx + pw / 2 - 5, YB - 16, Z1 - H * 0.18);
  a.ell(cx, YB - 22, zc, pw * 0.3, 8, pw * 0.3, 14, 8);                                    // boss
  for (const z of [Z0 + H * 0.2, Z1 - H * 0.2]) a.ycyl(YB - 22, YB - 20, cx, z, 3.2, 10);
  const xs = dbl ? [X0 + W * 0.22, X1 - W * 0.22] : [cx];
  const yc = YB - Math.min(D * 0.64, D - R - 8);
  for (const x of xs) {
    const zb = zc - H * 0.06;
    path(a, [[cx, YB - 22, zc], [x === cx ? cx : cx + (x - cx) * 0.6, YB - 22 - (yc - (YB - 22)) * -0.0 - 14, zc - 4], [x, yc + 14, zb - 6], [x, yc, zb]], 5, 10);
    a.cyl(x, yc, zb, zb + 18, R * 0.34, 12);
    a.cone(x, yc, zb + 18, zb + H * 0.34, R * 0.55, R, 22);                                 // shade, widening upward
    a.cone(x, yc, zb + H * 0.34, zb + H * 0.37, R * 1.03, R * 1.03, 22);                    // rim
    a.ell(x, yc, zb + H * 0.3, R * 0.42, R * 0.42, R * 0.7, 12, 8);                         // lamp
    a.circ(x, yc, R); a.line(cx, YB - 16, x, yc);
  }
  a.log('Added the back plate and boss, ' + (dbl ? 'two' : 'one') + ' curved arm' + (dbl ? 's' : '') + ' and flared glass shade' + (dbl ? 's' : '') + ' with lamp (plan and 3D).');
}

function receptacle(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx } = a, zc = (Z0 + Z1) / 2, gfci = /gfci/i.test(name), fw = gfci ? 30 : 17;
  a.outline();
  const t = 4;
  plateFrame(a, X0, Z0, X1, Z1, cx - fw, zc - 50, cx + fw, zc + 50, YF, t);                     // wall plate with opening
  a.box(cx - fw, YF + 2, zc - 3, cx + fw, YF + 3.5, zc + 3);                                     // plate centre bar
  a.box(cx - 29, YF + 3.5, zc - 56, cx + 29, YB, zc + 56);                                       // device body and yoke
  a.box(cx - 15, YF + 3.5, zc - 62, cx + 15, YF + 6, zc + 62);                                   // yoke ears
  a.box(cx - fw + 1, YF + 2, zc - 49, cx + fw - 1, YF + 3.5, zc + 49);                           // face
  for (const dz of [-27, 27]) {
    const z = zc + dz;
    for (const s of [-1, 1]) a.box(cx + s * 6.5 - 1.1, YF + 1.2, z + (s > 0 ? 1.5 : 0) - 5, cx + s * 6.5 + 1.1, YF + 2, z + (s > 0 ? 1.5 : 0) + 5);   // blade slots
    a.ell(cx, YF + 2, z - 12, 3.4, 1.6, 3.4, 12, 7);                                             // ground hole
    a.box(cx - 13 - (gfci ? 7 : 0), YF + 1.4, z - 17, cx + 13 + (gfci ? 7 : 0), YF + 2, z + 17);
  }
  if (gfci) {
    a.box(cx - 24, YF + 1, zc - 6, cx - 10, YF + 2, zc + 5); a.box(cx + 10, YF + 1, zc - 6, cx + 24, YF + 2, zc + 5);   // TEST / RESET
    led(a, cx, YF + 1.5, zc + 1, 2);
  }
  screw(a, cx, YF, zc, 3.4, 14);
  for (const s of [-1, 1]) for (const z of [zc - 18, zc + 18]) a.xcyl(cx + s * 29, cx + s * 34, YB - 10, z, 3, 8);   // side terminals
  a.rect(cx - fw, YF, cx + fw, YB, 'EQUIP-DETAIL'); a.line(cx - fw, a.cy, cx + fw, a.cy, 'EQUIP-DETAIL');
  a.log('Added the wall plate, device body and yoke, two outlet faces with blade slots and ground holes' + (gfci ? ', TEST and RESET buttons and LED' : '') + ', screws and terminals (plan and 3D).');
}

function lightSwitch(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, cx } = a, zc = (Z0 + Z1) / 2, dim = /dimmer/i.test(name);
  a.outline();
  plateFrame(a, X0, Z0, X1, Z1, cx - (dim ? 17 : 6), zc - (dim ? 52 : 17), cx + (dim ? 17 : 6), zc + (dim ? 52 : 17), YF, 4);
  a.box(cx - 29, YF + 4, zc - 56, cx + 29, YB, zc + 56);                                         // device body
  a.box(cx - 15, YF + 4, zc - 62, cx + 15, YF + 6, zc + 62);                                     // yoke ears
  a.box(cx - 22, YF + 4, zc - 15, cx + 22, YF + 7, zc + 15);
  if (!dim) {
    a.box(cx - 6, YF + 2, zc - 17, cx + 6, YF + 4, zc + 17);                                     // escutcheon slot floor
    a.tube([[cx, YF + 3, zc + 2], [cx, YF - 9, zc + 11], [cx, YF - 14, zc + 12]], [3.2, 3.6, 4], 14);   // toggle
    a.ell(cx, YF - 14, zc + 12, 4.8, 4.4, 4.8, 12, 7);
    a.ell(cx, YF + 3, zc, 8, 3, 8, 12, 6);
    screw(a, cx, YF, zc - 30, 3.2); screw(a, cx, YF, zc + 30, 3.2);
  } else {
    a.box(cx - 17, YF + 2, zc - 52, cx + 17, YF + 3, zc + 52);                                    // face
    a.box(cx - 3.5, YF - 1, zc - 38, cx + 3.5, YF + 2, zc + 22);                                  // slider track
    a.box(cx - 9, YF - 5, zc - 9, cx + 9, YF - 0.5, zc + 3);                                      // slider cap
    for (let i = 0; i < 7; i++) led(a, cx + 11, YF + 1.5, zc - 36 + i * 8.6, 1.5);                // level LEDs
    a.box(cx - 13, YF - 2.5, zc + 28, cx + 13, YF + 2, zc + 46);                                  // paddle
    a.ell(cx, YF - 1, zc + 37, 7, 2.5, 3.5, 10, 6);
    for (let i = 0; i < 6; i++) a.box(X0 + 4, YB - 6 - i * 6, zc - 54, X1 - 4, YB - 4 - i * 6, zc - 53);   // heat fins
    screw(a, cx, YF, zc - 52, 3); screw(a, cx, YF, zc + 52, 3);
  }
  a.rect(cx - 29, YF, cx + 29, YB, 'EQUIP-HIDDEN'); a.line(X0, a.cy, X1, a.cy, 'EQUIP-DETAIL');
  a.log('Added the wall plate, device body and yoke, ' + (dim ? 'slider with level LEDs and paddle' : 'bat-handle toggle') + ' and screws (plan and 3D).');
}

function dataBox(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0 + 4, YF + 8, Z0 + 4, X1 - 4, YB, Z1 - 4);                                              // back box
  a.box(X0, YF, Z0, X1, YF + 8, Z1);                                                              // faceplate
  for (const s of [-1, 1]) { a.cyl(cx + s * 34, YB - 6, Z1 - 4, Z1, 6, 10); a.cyl(cx + s * 34, YB - 6, Z0, Z0 + 4, 6, 10); }   // box ears
  for (const z of [Z0 + 12, Z1 - 12]) screw(a, cx, YF, z, 3.5);
  for (const s of [-1, 1]) {
    const x = cx + s * 22;
    a.frame(x - 14, zc - 14, x + 14, zc + 14, YF - 6, YF, 3);                                        // keystone surround
    a.box(x - 11, YF - 4, zc - 11, x + 11, YF + 8, zc + 11);                                         // jack body
    a.box(x - 8, YF - 2, zc - 7, x + 8, YF + 4, zc + 7);                                             // port cavity
    for (let k = -3; k <= 3; k++) a.box(x + k * 1.9 - 0.4, YF + 2, zc - 7, x + k * 1.9 + 0.4, YF + 5, zc - 4);
    a.box(x - 9, YF - 3, zc + 17, x + 9, YF, zc + 22);                                               // label tab
    a.box(x - 5, YF + 2, zc - 20, x + 5, YF + 6, zc - 15);
  }
  a.box(cx - 2, YF - 1, zc - 12, cx + 2, YF + 1, zc + 12);
  a.rect(X0 + 4, YF + 8, X1 - 4, YB, 'EQUIP-HIDDEN'); a.rect(cx - 36, YF, cx + 36, YF + 8, 'EQUIP-DETAIL');
  a.log('Added the faceplate, back box, two keystone jacks with port cavities and contacts, label tabs and screws (plan and 3D).');
}

function floorBox(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  a.outline();
  a.box(X0, YF, Z1 - 7, X1, YB, Z1);                                                              // flange
  a.box(X0 + 14, YF + 14, Z0, X1 - 14, YB - 14, Z1 - 7);                                          // box
  a.box(X0 + 14, YF + 14, Z0, X1 - 14, YB - 14, Z0 + 4);
  for (const [x, y] of [[X0 + 10, YF + 10], [X1 - 10, YF + 10], [X0 + 10, YB - 10], [X1 - 10, YB - 10]]) { a.cyl(x, y, Z1 - 9, Z1 + 2.5, 4.6, 14); a.box(x - 3.8, y - 0.5, Z1 + 2.5, x + 3.8, y + 0.5, Z1 + 3.2); }
  a.box(X0 + 24, YF + 24, Z1, X1 - 24, YB - 24, Z1 + 0.6);                                        // lid plate (flush)
  a.frame(X0 + 36, Z1 - 7 - 20, X1 - 36, Z1 - 7, YF + 36, YB - 36, 3);
  for (const dx of [-1, 1]) {
    const x = cx + dx * 20;
    a.box(x - 15, YF + 38, Z1 - 6, x + 15, YB - 38, Z1 - 3);                                      // receptacle face
    for (const dy of [-8, 8]) a.box(x - 10, cy + dy - 1, Z1 - 3.3, x + 10, cy + dy + 1, Z1 - 2.6);
    a.ell(x, cy, Z1 - 2.8, 3.2, 3.2, 1.4, 10, 5);
  }
  a.rect(X0 + 24, YF + 24, X1 - 24, YB - 24, 'EQUIP-DETAIL'); a.line(cx, YF + 24, cx, YB - 24, 'EQUIP-DETAIL');
  a.box(cx - 6, YB - 24, Z1 - 4, cx + 6, YB - 14, Z1 + 2); a.box(cx - 5, YF + 14, Z1, cx + 5, YF + 26, Z1 + 1.2);   // hinge and latch
  for (const dx of [-1, 1]) { a.xcyl(cx + dx * (W / 2 - 14), cx + dx * (W / 2 - 1), cy, Z1 - 30, 10, 14); a.xcyl(cx + dx * (W / 2 - 5), cx + dx * (W / 2 - 1), cy, Z1 - 30, 12.5, 14); }   // conduit hubs
  for (let i = 0; i < 6; i++) { const x = X0 + 28 + i * (W - 56) / 5; a.box(x - 2, YF + 12, Z0 + 4, x + 2, YF + 14, Z1 - 12); a.box(x - 2, YB - 14, Z0 + 4, x + 2, YB - 12, Z1 - 12); }   // body ribs
  a.log('Added the flange, floor box shell, flush hinged lid with latch, screws, two receptacle faces and conduit hubs (plan and 3D).');
}

/** ceiling discs: occupancy, motion, smoke and combination devices (face down, mounted at Z1) */
function ceilingDisc(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  const R = W / 2, smoke = /smoke/i.test(name), combo = /CO alarm/i.test(name), motion = /motion/i.test(name);
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.72, 'EQUIP-DETAIL');
  if (smoke) {
    a.cyl(cx, cy, Z1 - 8, Z1, R * 0.95, 32);                                                         // mounting base
    a.cone(cx, cy, Z1 - 40, Z1 - 8, R * 0.8, R * 0.98, 32);                                          // housing skirt
    a.cone(cx, cy, Z0 + 4, Z1 - 40, R * 0.38, R * 0.8, 32);                                          // face bowl
    a.cyl(cx, cy, Z0 + 2, Z0 + 6, R * 0.3, 28);
    a.cyl(cx, cy, Z0, Z0 + 2.4, R * 0.18, 24);                                                       // test button
    a.circ(cx, cy, R * 0.18, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.3, 'EQUIP-DETAIL');
    for (let ring = 0; ring < 2; ring++) {
      const n = 20 + ring * 8, rr = R * (0.52 + ring * 0.15);
      for (let i = 0; i < n; i++) { const g = (i / n) * 2 * PI + ring * 0.1; const z = Z0 + 4 + (Z1 - 40 - Z0 - 4) * ((rr - R * 0.38) / (R * 0.42)); a.tube([[cx + Math.cos(g) * (rr - 6), cy + Math.sin(g) * (rr - 6), z - 2], [cx + Math.cos(g) * (rr + 6), cy + Math.sin(g) * (rr + 6), z + 3]], [1.4, 1.4], 6); }
    }
    a.cyl(cx + R * 0.52, cy - R * 0.2, Z0 + 14, Z0 + 18, 2.6, 10);
    led(a, cx + R * 0.55, cy + R * 0.22, Z0 + 12, 2);
    if (combo) { led(a, cx - R * 0.55, cy + R * 0.22, Z0 + 12, 2); a.box(cx - R * 0.6, cy - R * 0.3, Z0 + 11, cx - R * 0.35, cy - R * 0.18, Z0 + 14); a.cyl(cx - R * 0.46, cy - R * 0.24, Z0 + 10, Z0 + 12, 4, 12); }
    for (let i = 0; i < 3; i++) { const g = i * 2 * PI / 3 + 0.5; zscrew(a, cx + Math.cos(g) * R * 0.87, cy + Math.sin(g) * R * 0.87, Z1 - 7.5, 2.4); }
  } else if (motion) {
    a.box(X0, YF, Z1 - 9, X1, YB, Z1);                                                               // square base
    a.box(X0 + 10, YF + 10, Z1 - 20, X1 - 10, YB - 10, Z1 - 9);
    a.cone(cx, cy, Z0 + 14, Z1 - 20, R * 0.48, R * 0.6, 28);
    ribbedDome(a, cx, cy, Z0 + 18, R * 0.46, 18, 12);
    a.cyl(cx, cy, Z0 + 16, Z0 + 20, R * 0.5, 28);
    for (const sx of [-1, 1]) { a.cyl(cx + sx * R * 0.8, cy + R * 0.0, Z0 + 28, Z0 + 31, 3.4, 12); }
    for (const [x, y] of [[X0 + 8, YF + 8], [X1 - 8, YF + 8], [X0 + 8, YB - 8], [X1 - 8, YB - 8]]) zscrew(a, x, y, Z1 - 8.5, 3);
    a.cyl(cx + R * 0.64, cy - R * 0.5, Z0 + 31, Z0 + 38, 2, 10); led(a, cx - R * 0.6, cy - R * 0.5, Z0 + 29, 2);
    a.rect(X0, YF, X1, YB, 'EQUIP');
  } else {
    a.cyl(cx, cy, Z1 - 7, Z1, R, 32);
    a.cone(cx, cy, Z1 - 20, Z1 - 7, R * 0.82, R * 0.96, 32);
    a.cone(cx, cy, Z0 + 18, Z1 - 20, R * 0.56, R * 0.82, 32);
    ribbedDome(a, cx, cy, Z0 + 20, R * 0.56, 20, 16);
    a.cyl(cx, cy, Z0 + 18, Z0 + 22, R * 0.62, 32);
    for (const g of [0.5, 2.6, 4.7]) zscrew(a, cx + Math.cos(g) * R * 0.9, cy + Math.sin(g) * R * 0.9, Z1 - 6.5, 2.2);
    led(a, cx + R * 0.62, cy, Z0 + 20, 2); a.cyl(cx - R * 0.65, cy, Z0 + 17, Z0 + 21, 2.6, 10);
  }
  a.log('Added the mounting base, housing, ' + (smoke ? 'vented face with test button and LEDs' : 'ribbed lens dome with LED and trimmer') + ' and screws (plan and 3D).');
}

function wallOccupancy(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  plateFrame(a, X0, Z0, X1, Z1, cx - 18, Z0 + 12, cx + 18, Z0 + 30, YF + 22, 4);
  a.box(X0 + 2, YF + 24, Z0 + 2, X1 - 2, YB, Z1 - 2);                                              // body
  a.box(X0, YF + 18, Z0, X1, YF + 26, Z1);                                                         // faceplate
  ribbedDome(a, cx, YF + 14, Z0 + 66, 22, 10, 12);                                                  // lens facets
  a.ell(cx, YF + 10, Z1 - 36, 30, 16, 30, 24, 10);
  for (let i = 0; i < 8; i++) { const g = i / 8 * 2 * PI; a.tube([[cx, YF + 8, Z1 - 36], [cx + Math.cos(g) * 30, YF + 20, Z1 - 36 + Math.sin(g) * 30]], [0.9, 0.9], 5); }
  a.box(cx - 16, YF + 16, Z0 + 14, cx + 16, YF + 20, Z0 + 20);                                     // slider
 
  a.ycyl(YF + 12, YF + 18, cx - 22, Z0 + 12, 4, 12); a.ycyl(YF + 12, YF + 18, cx + 22, Z0 + 12, 4, 12);   // dials
  led(a, cx - 24, YF + 16, Z0 + 34, 2); led(a, cx + 24, YF + 16, Z0 + 34, 2);
  for (const z of [Z0 + 6, Z1 - 6]) screw(a, cx, YF + 18, z, 2.4);
  a.rect(X0, YF + 18, X1, YB, 'EQUIP-DETAIL'); a.circ(cx, YF + 22, 22, 'EQUIP-DETAIL');
  a.log('Added the faceplate, faceted lens dome, LED, two dials, sensitivity slider and screws (plan and 3D).');
}

function photocell(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a;
  a.circ(cx, cy, 36); a.circ(cx, cy, 20, 'EQUIP-DETAIL'); a.rect(cx - 38, cy - 38, cx + 38, cy + 38, 'EQUIP-HIDDEN');
  a.box(cx - 38, cy - 38, Z0, cx + 38, cy + 38, Z0 + 5);                                          // base plate
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.cyl(cx + sx * 30, cy + sy * 30, Z0 + 5, Z0 + 11, 4.4, 6); a.cyl(cx + sx * 30, cy + sy * 30, Z0 + 5, Z0 + 12, 2.2, 10); }
  a.cyl(cx, cy, Z0 + 5, Z0 + 22, 14, 18);                                                          // stem
  a.cyl(cx, cy, Z0 + 22, Z0 + 26, 22, 24); a.cyl(cx, cy, Z0 + 26, Z0 + 52, 28, 28);               // twist-lock body
  for (let i = 0; i < 14; i++) { const g = i / 14 * 2 * PI; a.tube([[cx + Math.cos(g) * 28.6, cy + Math.sin(g) * 28.6, Z0 + 28], [cx + Math.cos(g) * 28.6, cy + Math.sin(g) * 28.6, Z0 + 50]], [1.1, 1.1], 5); }
  a.cone(cx, cy, Z0 + 52, Z0 + 58, 28, 22, 24);
  a.ell(cx, cy, Z0 + 58, 20, 20, 15, 22, 9);                                                       // sensor dome
  a.cyl(cx + 26, cy, Z0 + 28, Z0 + 38, 3.2, 10);                                                    // test pin
  a.xcyl(cx + 28, cx + 36, cy, Z0 + 16, 4, 10);                                                     // gland
  a.log('Added the base plate with anchor bolts, stem, twist-lock body with ribs and sensor dome (plan and 3D).');
}

function thermostat(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0 + 4, YF + 12, Z0 + 4, X1 - 4, YB, Z1 - 4);                                              // sub-base
  a.box(X0, YF + 5, Z0, X1, YF + 14, Z1);                                                          // body
  a.box(X0 + 3, YF + 2, Z0 + 3, X1 - 3, YF + 6, Z1 - 3);                                           // front bezel
  a.box(cx - 36, YF + 0, zc + 4, cx + 36, YF + 2.4, zc + 62);                                      // display window
  a.box(cx - 30, YF - 0.6, zc + 22, cx + 30, YF, zc + 56);
  for (let i = 0; i < 3; i++) a.box(cx - 24 + i * 17, YF - 0.8, zc + 30, cx - 13 + i * 17, YF, zc + 52);   // digits
  a.ell(cx, YF + 0.5, zc - 24, 22, 4, 22, 24, 8);                                                  // dial
  for (let i = 0; i < 16; i++) { const g = i / 16 * 2 * PI; a.tube([[cx + Math.cos(g) * 22, YF - 3, zc - 24 + Math.sin(g) * 22], [cx + Math.cos(g) * 22.5, YF - 0.5, zc - 24 + Math.sin(g) * 22.5]], [0.8, 0.8], 5); }
  for (let i = 0; i < 2; i++) a.box(X0 + 14 + i * 56, YF - 1.2, zc - 56, X0 + 40 + i * 56, YF, zc - 50);   // buttons
  for (let i = 0; i < 10; i++) a.box(X0 + 3, YF + 6, Z1 - 12 - i * 2.4, X1 - 3, YF + 14, Z1 - 11 - i * 2.4);   // vent slots (grooves)
  led(a, X0 + 14, YF + 0.5, Z1 - 12, 1.8);
  a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.circ(cx, a.cy, 12, 'EQUIP-DETAIL');
  a.log('Added the sub-base, body and bezel, display with digits, rotary dial, buttons, vent slots and LED (plan and 3D).');
}

function pullStation(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0, YB - 22, Z0, X1, YB, Z1);                                                              // back box flange
  a.box(X0 + 6, YF + 14, Z0 + 6, X1 - 6, YB - 22, Z1 - 6);                                         // cover shell
  a.box(X0 + 14, YF + 4, Z0 + 14, X1 - 14, YF + 14, Z1 - 14);                                       // raised face
  a.box(X0 + 20, YF + 2, Z0 + 20, X1 - 20, YF + 4, Z1 - 20);
  // pull handle lever
  a.box(cx - 24, YF - 6, zc - 22, cx + 24, YF + 2, zc + 12);
  a.box(cx - 22, YF - 12, zc - 26, cx + 22, YF - 6, zc - 16);                                      // lever lip
  a.xcyl(cx - 10, cx + 10, YF - 4, zc + 4, 5, 14);                                                  // finger hole boss
  // PULL lettering (raised blocks)
  const z = zc + 24;
  for (const [x, w] of [[-26, 10], [-12, 10], [2, 10], [16, 10]]) a.box(cx + x, YF + 1, z, cx + x + w, YF + 2.2, z + 14);
  a.box(cx - 30, YF + 1, zc - 38, cx + 30, YF + 2.2, zc - 36);                                     // text bar
  // key lock and hinge
  a.ycyl(YF + 1, YF + 3, cx + 30, Z1 - 14, 5, 14); a.box(cx + 29, YF + 0.4, Z1 - 15, cx + 31, YF + 1, Z1 - 12);
  a.xcyl(cx - 18, cx + 18, YF + 6, Z1 - 11, 2.4, 10);
  for (const x of [X0 + 10, X1 - 10]) for (const z2 of [Z0 + 10, Z1 - 10]) screw(a, x, YF + 14, z2, 3);
  a.cyl(X0 + 5, a.cy, Z0 + 20, Z1 - 20, 2, 6);
  a.rect(X0 + 6, YF + 14, X1 - 6, YB - 22, 'EQUIP-DETAIL'); a.rect(cx - 24, YF - 12, cx + 24, YF + 2, 'EQUIP-DETAIL');
  a.log('Added the back box, cover shell, raised face, pull lever with hole, PULL lettering, key lock, hinge and screws (plan and 3D).');
}

function ductSmoke(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, zc = (Z0 + Z1) / 2;
  const fy = YB - 56;
  a.outline();
  a.box(X0, fy, Z0, X1, fy + 5, Z1);                                                               // duct flange
  for (const x of [X0 + 12, X1 - 12]) for (const z of [Z0 + 12, Z1 - 12]) a.ycyl(fy - 1.4, fy, x, z, 3.4, 12);
  a.box(X0 + 8, YF, Z0 + 4, X1 - 8, fy, Z1 - 4);                                                   // housing
  a.box(X0 + 14, YF - 0, Z0 + 10, X1 - 14, YF + 5, Z1 - 10);                                      // cover
  a.box(cx - 40, YF - 2, zc - 20, cx + 40, YF, zc + 22);                                           // clear window
  a.box(cx - 36, YF - 3, zc - 16, cx + 36, YF - 2, zc + 18);
  for (let i = 0; i < 4; i++) led(a, cx - 30 + i * 12, YF - 3, zc - 4, 2.2);
  a.ycyl(YF - 5, YF, cx + 56, zc + 20, 4.4, 12); a.ycyl(YF - 5, YF, cx + 56, zc - 12, 4.4, 12);   // test and reset
  for (const x of [X0 + 18, X1 - 18]) for (const z of [Z0 + 14, Z1 - 14]) screw(a, x, YF, z, 3.6);
  a.xcyl(X1 - 8, X1 - 1, YB - 80, zc, 7, 14); a.xcyl(X0 + 1, X0 + 8, YB - 80, zc, 7, 14);          // conduit knockouts
  a.tube([[cx - 24, fy + 5, zc], [cx - 24, YB, zc]], [8, 8], 14);                                  // sampling tube
  a.tube([[cx + 24, fy + 5, zc], [cx + 24, YB, zc]], [8, 8], 14);                                  // exhaust tube
 
  for (const x of [cx - 24, cx + 24]) for (let y = fy + 12; y < YB - 4; y += 9) a.ycyl(y, y + 3, x, zc + 8, 2.6, 8);   // sampling ports
  a.rect(X0 + 8, YF, X1 - 8, fy, 'EQUIP-DETAIL'); a.rect(X0, fy, X1, fy + 5, 'EQUIP-DETAIL'); a.circ(cx - 24, YB - 30, 8); a.circ(cx + 24, YB - 30, 8);
  a.log('Added the duct flange, housing with clear window cover, LEDs, test and reset buttons, knockouts and sampling and exhaust tubes (plan and 3D).');
}

function heater(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  a.outline();
  a.box(X0, YF + 30, Z0 + 30, X1, YB, Z1);                                                         // cabinet
  a.box(X0 + 6, YF, Z0 + 56, X1 - 6, YF + 30, Z1 - 12);                                            // front panel
  for (let z = Z0 + 92; z < Z0 + 140; z += 8) a.box(X0 + 20, YF - 4, z, X0 + W * 0.62, YF, z + 4);   // intake louvres
  a.box(X0 + 10, YF + 20, Z0 + 6, X1 - 10, YF + 40, Z0 + 56);                                      // discharge plenum
  for (let i = 0; i < 9; i++) { const x = X0 + 20 + (W - 40) * i / 8; a.box(x - 1.6, YF + 22, Z0 - 0, x + 1.6, YF + 38, Z0 + 52); }   // discharge fins (vertical)
  for (let z = Z0 + 14; z < Z0 + 50; z += 12) a.box(X0 + 14, YF + 28, z, X1 - 14, YF + 34, z + 3);
  // control panel
  a.box(X0 + W * 0.68, YF - 6, Z0 + 150, X1 - 20, YF, Z1 - 28);
  a.ycyl(YF - 20, YF - 6, X0 + W * 0.78, Z0 + 270, 22, 20); a.box(X0 + W * 0.78 - 1.5, YF - 22, Z0 + 276, X0 + W * 0.78 + 1.5, YF - 20, Z0 + 290);
  led(a, X0 + W * 0.9, YF - 6, Z0 + 290, 4); a.box(X0 + W * 0.7, YF - 8, Z0 + 330, X1 - 28, YF - 6, Z0 + 340);
  // top: conduit box and hanger
  a.box(X1 - 160, YF + 50, Z1, X1 - 40, YB - 50, Z1 + 0.5);
 
  a.cyl(X0 + 80, cy, Z1 - 20, Z1, 12, 14); a.cyl(X1 - 80, cy, Z1 - 20, Z1, 12, 14);                // knockouts
  for (const x of [X0 + 120, X1 - 120]) a.box(x - 25, YF + 40, Z0 + 24, x + 25, YB - 10, Z0 + 32);   // mounting angles
  for (const x of [X0 + 14, X1 - 14]) for (const z of [Z0 + 70, Z1 - 30]) screw(a, x, YF, z, 5);
  a.rect(X0 + 6, YF, X1 - 6, YF + 30, 'EQUIP-DETAIL'); a.line(X0, YF + 30, X1, YF + 30, 'EQUIP-DETAIL');
  a.log('Added the cabinet, intake louvres, discharge fins, thermostat dial, indicator, conduit knockouts and mounting angles (plan and 3D).');
}

function meterSocket(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a;
  a.outline();
  a.box(X0, YF + 22, Z0, X1, YB, Z1 - 20);                                                         // enclosure
  a.prism([[X0 - 4, YF + 22], [X1 + 4, YF + 22], [X1 + 4, YB], [X0 - 4, YB]], Z1 - 20, Z1 - 12);    // drip cap
  a.box(X0 + 6, YF + 4, Z0 + 20, X1 - 6, YF + 22, Z0 + 230);                                       // lower cover
  a.box(X0 + 10, YF + 2, Z0 + 28, X1 - 10, YF + 4, Z0 + 222);
  a.box(cx - 26, YF - 6, Z0 + 196, cx + 26, YF + 2, Z0 + 212);                                     // seal tab
  a.ycyl(YF - 9, YF - 5, cx, Z0 + 204, 3.6, 10);
  const mz = Z0 + 420, R = 98;
  a.ycyl(YF + 4, YF + 24, cx, mz, R + 8, 36);                                                      // ring flange
  a.ycyl(YF - 8, YF + 6, cx, mz, R + 8, 36);                                                       // sealing ring
  a.ycyl(YF - 12, YF - 8, cx, mz, R - 6, 36);
  a.ell(cx, YF - 8, mz, R - 10, 36, R - 10, 30, 12);                                              // meter glass
  a.ycyl(YF - 4, YF, cx, mz, R * 0.8, 30);
  a.ycyl(YF - 2, YF, cx, mz, R * 0.5, 24);
  for (let i = 0; i < 5; i++) { const g = -2.3 + i * 0.58; a.box(cx + Math.cos(g) * R * 0.55 - 3, YF - 5, mz + Math.sin(g) * R * 0.55 - 5, cx + Math.cos(g) * R * 0.55 + 3, YF - 2, mz + Math.sin(g) * R * 0.55 + 5); }   // dial boxes
  a.box(cx + R + 6, YF - 4, mz - 14, cx + R + 22, YF + 18, mz + 14); a.ycyl(YF - 8, YF - 4, cx + R + 14, mz, 4, 10);   // ring lever / lock
  for (let i = 0; i < 12; i++) { const g = i / 12 * 2 * PI; a.ycyl(YF - 10, YF - 8, cx + Math.cos(g) * (R + 0), mz + Math.sin(g) * (R + 0), 3, 8); }
 
 
  a.cyl(cx - 60, YB - 40, Z0 + 4, Z0 + 28, 20, 18); a.cyl(cx + 60, YB - 40, Z0 + 4, Z0 + 28, 20, 18);   // conduit hubs
  for (const x of [X0 + 12, X1 - 12]) { a.box(x - 12, YB - 6, Z0 + 40, x + 12, YB, Z0 + 60); a.box(x - 12, YB - 6, Z1 - 70, x + 12, YB, Z1 - 50); }
  a.rect(X0 + 6, YF + 4, X1 - 6, YF + 22, 'EQUIP-DETAIL'); a.circ(cx, YF + 14, R + 8, 'EQUIP-DETAIL');
  a.log('Added the enclosure with drip cap, meter ring and glass, sealing lever, lower cover with seal tab, conduit hubs and mounting ears (plan and 3D).');
}

function heaterDummy() {}

// ---- cabled devices ----
function domeCamera(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a, R = W / 2;
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.7, 'EQUIP-DETAIL'); a.circ(cx, cy, 24, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z1 - 6, Z1, R, 34);                                                                // base ring
  a.cone(cx, cy, Z1 - 24, Z1 - 6, R * 0.92, R, 34);                                                // body skirt
  a.cyl(cx, cy, Z1 - 30, Z1 - 24, R * 0.94, 34);
  a.ell(cx, cy, Z1 - 30, R * 0.84, R * 0.84, 56, 30, 12);                                          // clear dome
  a.cyl(cx, cy, Z1 - 29, Z1 - 24, R * 0.72, 30);                                                   // shroud inside
  a.ell(cx, cy, Z1 - 52, 25, 25, 18, 20, 9);                                                       // gimbal
  a.cyl(cx, cy, Z1 - 70, Z1 - 52, 14, 18);
  a.ell(cx + 4, cy, Z1 - 74, 12, 10, 12, 14, 8);                                                    // lens
  a.ycyl(cy - 14, cy + 14, cx, Z1 - 60, 5, 12);
  for (let i = 0; i < 6; i++) { const g = i / 6 * 2 * PI; led(a, cx + Math.cos(g) * 20, cy + Math.sin(g) * 20, Z1 - 58, 1.8); }
  for (const g of [0.5, 2.6, 4.7]) zscrew(a, cx + Math.cos(g) * R * 0.78, cy + Math.sin(g) * R * 0.78, Z1 - 6, 2.2);
  a.box(cx + R * 0.5, cy - 3, Z1 - 6, cx + R + 4, cy + 3, Z1 - 3);                                // cable notch
  a.log('Added the base ring, body skirt, clear dome, gimbal, lens, IR LEDs and screws (plan and 3D).');
}

function ptzCamera(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a, R = W / 2;
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.55, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z1 - 8, Z1, R * 0.5, 28);                                                          // mount flange
  a.cyl(cx, cy, Z1 - 46, Z1 - 8, R * 0.3, 24);                                                     // neck
  a.cone(cx, cy, Z1 - 70, Z1 - 46, R * 0.95, R * 0.4, 30);                                        // shoulder
  a.cyl(cx, cy, Z1 - 150, Z1 - 70, R * 0.95, 34);                                                  // housing
  a.cyl(cx, cy, Z1 - 154, Z1 - 150, R * 0.98, 34);
  for (let i = 0; i < 24; i++) { const g = i / 24 * 2 * PI; a.tube([[cx + Math.cos(g) * R * 0.96, cy + Math.sin(g) * R * 0.96, Z1 - 148], [cx + Math.cos(g) * R * 0.96, cy + Math.sin(g) * R * 0.96, Z1 - 76]], [1.2, 1.2], 5); }
  a.ell(cx, cy, Z1 - 154, R * 0.92, R * 0.92, 52, 30, 12);                                         // clear dome
  a.ell(cx, cy, Z1 - 184, 34, 34, 30, 20, 9);                                                      // pan-tilt yoke
  a.ycyl(cy - 40, cy + 40, cx, Z1 - 184, 10, 14);
  a.ycyl(cy - 44, cy - 20, cx + 8, Z1 - 184, 18, 20);                                              // lens barrel
  a.ell(cx + 8, cy - 46, Z1 - 184, 14, 4, 14, 14, 7);
  for (let i = 0; i < 8; i++) { const g = i / 8 * 2 * PI; led(a, cx + 8 + Math.cos(g) * 24, cy - 40, Z1 - 184 + Math.sin(g) * 24, 2.4); }
  for (const g of [0.6, 2.7, 4.8]) zscrew(a, cx + Math.cos(g) * R * 0.42, cy + Math.sin(g) * R * 0.42, Z1 - 8, 3);
  a.log('Added the mount flange, neck, shoulder, housing with ribs, clear dome, pan-tilt yoke, lens barrel and IR LED ring (plan and 3D).');
}

function bulletCamera(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a;
  a.outline();
  a.box(cx - 32, YB - 40, Z1 - 6, cx + 32, YB, Z1);                                                // wall mount plate on the ceiling side
  a.cyl(cx, YB - 20, Z1 - 22, Z1 - 6, 8, 12);
  a.ell(cx, YB - 20, Z1 - 24, 12, 12, 12, 14, 8);                                                  // ball joint
  a.tube([[cx, YB - 20, Z1 - 26], [cx, YB - 40, Z0 + 56 + 28 + 26]], [6, 7], 10);
  a.box(cx - 22, YB - 80, Z0 + 56 + 28 - 4, cx + 22, YB - 20, Z0 + 56 + 28 + 26);
  const bz = Z0 + 56, br = 28;
  a.ycyl(YF + 6, YB - 20, cx, bz, br, 28);                                                         // body
  a.ycyl(YF, YF + 8, cx, bz, br * 0.82, 24);                                                       // front collar
  a.ell(cx, YF + 3, bz, br * 0.62, 7, br * 0.62, 20, 8);                                           // lens glass
  for (let i = 0; i < 10; i++) { const g = i / 10 * 2 * PI; led(a, cx + Math.cos(g) * br * 0.72, YF, bz + Math.sin(g) * br * 0.72, 2.2); }   // IR ring
  a.box(cx - br - 4, YF + 4, bz + br - 2, cx + br + 4, YB - 40, bz + br + 3);                      // sunshield top
  a.box(cx - br - 4, YF + 4, bz + br + 2, cx - br - 1, YB - 40, bz + br + 3);
  for (let i = 0; i < 4; i++) a.box(cx - br + 4, YF + 24 + i * 14, bz + br + 3, cx + br - 4, YF + 26 + i * 14, bz + br + 4);
  a.ycyl(YB - 20, YB - 6, cx, bz, 7, 12);                                                          // cable
  a.tube([[cx, YB - 8, bz], [cx, YB, bz - 20]], [4, 4], 8);
  a.circ(cx, cy, br); a.rect(cx - 32, YB - 40, cx + 32, YB); a.line(cx, YF, cx, YB - 40, 'EQUIP-DETAIL');
  a.log('Added the ceiling mount with ball joint, cylindrical body, lens glass with IR ring, sunshield, bracket and cable (plan and 3D).');
}

function cardReader(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0, YF + 4, Z0, X1, YB, Z1);                                                               // housing
  a.box(X0 + 3, YF, Z0 + 3, X1 - 3, YF + 5, Z1 - 3);                                               // bezel
  a.box(X0 + 6, YF - 1.4, Z0 + 12, X1 - 6, YF + 1, Z1 - 12);                                       // face
  a.box(X0 + 9, YF - 2.2, Z1 - 30, X1 - 9, YF - 1.4, Z1 - 20);                                     // light bar window
  led(a, cx, YF - 2.6, Z1 - 25, 2);
  a.ell(cx, YF - 1.8, zc - 6, 13, 1.6, 13, 18, 7);                                                 // reader icon disc
  for (let i = 0; i < 3; i++) a.box(cx - 8 + i * 6, YF - 2.2, zc - 12, cx - 5 + i * 6, YF - 1.4, zc - 2);
  a.box(cx - 10, YF - 2.2, Z0 + 14, cx + 10, YF - 1.4, Z0 + 20);                                  // logo area
  for (const z of [Z0 + 6, Z1 - 6]) a.ycyl(YF - 0.8, YF, cx, z, 1.7, 10);
  a.tube([[cx, YB, Z0 + 10], [cx, YB + 0, Z0 + 4]], [2, 2], 6);
  a.box(cx - 6, YB - 4, Z0 - 0, cx + 6, YB, Z0 + 4);                                               // wire tail
  a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.rect(X0 + 3, YF, X1 - 3, YF + 5, 'EQUIP-DETAIL');
  a.log('Added the housing, bezel, face with light bar and LED, reader icon, logo area, screws and wire tail (plan and 3D).');
}

function doorController(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx, cy } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0, YB - 18, Z0, X1, YB, Z1);                                                              // back pan
  for (const [x0, y0, x1, y1] of [[X0, YF + 30, X1, YB - 18]]) { a.box(X0, YB - 24, Z0, X0 + 3, YB - 18, Z1); a.box(X1 - 3, YB - 24, Z0, X1, YB - 18, Z1); }
  a.box(X0 + 4, YB - 22, Z0 + 4, X1 - 4, YB - 20, Z1 - 4);                                         // PCB
  for (const [x, z] of [[X0 + 8, Z0 + 8], [X1 - 8, Z0 + 8], [X0 + 8, Z1 - 8], [X1 - 8, Z1 - 8]]) { a.ycyl(YB - 30, YB - 22, x, z, 4, 8); a.ycyl(YB - 32, YB - 30, x, z, 2.4, 8); }
  terminals(a, X0 + 14, YB - 24, Z0 + 12, 14, 12, 12, 16);                                          // bottom terminal rail
  terminals(a, X0 + 14, YB - 24, Z1 - 12, 14, 12, 12, 16);
  a.box(X0 + 14, YB - 38, zc - 28, X0 + 60, YB - 24, zc + 6);                                      // MCU module
  a.box(X0 + 66, YB - 32, zc - 24, X0 + 96, YB - 24, zc + 2);
  a.box(cx + 10, YB - 36, zc - 30, cx + 40, YB - 24, zc + 0); a.box(cx + 44, YB - 28, zc - 28, cx + 70, YB - 24, zc - 8);   // power IC and relay
  for (const x of [cx + 82, cx + 98]) a.box(x - 6, YB - 34, zc - 32, x + 6, YB - 24, zc - 6);       // relays
  a.box(X1 - 52, YB - 36, zc - 14, X1 - 14, YB - 24, zc + 10);                                     // RJ45
  a.frame(X1 - 50, zc - 12, X1 - 16, zc + 8, YB - 38, YB - 34, 2);
  for (let i = 0; i < 8; i++) led(a, X0 + 16 + i * 10, YB - 24, zc + 16, 1.6);
  a.box(X0 + 14, YB - 26, zc + 20, X0 + 40, YB - 24, zc + 26);
  a.ycyl(YB - 34, YB - 24, X0 + 112, zc + 14, 3.4, 10);
  a.rect(X0, YB - 24, X1, YB, 'EQUIP-DETAIL'); a.rect(X0 + 14, YB - 38, X1 - 14, YB - 24, 'EQUIP-DETAIL');
  a.log('Added the back pan with PCB, standoffs, two terminal rails, MCU, relays, Ethernet jack and status LEDs (plan and 3D).');
}

function electricStrike(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, H, cx, cy } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0, YF, Z0, X1, YF + 5, Z1);                                                               // faceplate
  a.frame(X0 + 5, zc - 30, X1 - 5, zc + 28, YF - 0.6, YF + 5, 4);                                  // pocket surround
  a.box(X0 + 7, YF + 5, zc - 24, X1 - 7, YB - 6, zc + 22);                                         // body
  a.box(X0 + 14, YF + 2, zc - 8, X1 - 10, YF + 6, zc + 10);                                        // keeper
  a.ycyl(YF + 4, YF + 8, X1 - 14, zc + 14, 3, 10);
  a.box(X0 + 8, YB - 22, zc - 18, X1 - 8, YB - 6, zc + 16);                                        // solenoid housing
  a.xcyl(X0 + 10, X1 - 10, YB - 15, zc - 4, 8, 14);                                                // solenoid coil
  a.ycyl(YB - 6, YB, cx, zc, 3.6, 8);                                                              // wire exit
  for (const z of [Z0 + 8, Z1 - 8]) screw(a, cx, YF + 0.01, z, 3.2);
  a.box(X0 - 0, YB - 8, Z0 + 4, X1, YB, Z0 + 14);
  a.ell(X0 + 10, YB - 15, zc - 4, 4, 8, 8, 14, 8); a.ell(X1 - 10, YB - 15, zc - 4, 4, 8, 8, 14, 8);
  for (let i = 0; i < 6; i++) a.box(X0 + 11 + i * 3.6, YB - 24, zc + 8, X0 + 13 + i * 3.6, YB - 20, zc + 13);
  a.ell(cx, YF + 2, zc - 14, 7, 2, 4, 14, 7);
  a.tube([[cx, YB, zc], [cx - 6, YB, zc - 24], [cx - 6, YB, Z0 + 4]], [1.6, 1.6, 1.6], 6);
  a.tube([[cx + 4, YB, zc], [cx + 8, YB, zc - 22], [cx + 8, YB, Z0 + 6]], [1.6, 1.6, 1.6], 6);
  a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); a.rect(X0 + 5, YF, X1 - 5, YF + 5, 'EQUIP-DETAIL');
  a.log('Added the faceplate with pocket surround, keeper, body, solenoid coil, screws and lead wires (plan and 3D).');
}

function doorContact(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx, cy } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  const sw = W * 0.58;
  a.box(X0, YF, Z0, X0 + sw, YB, Z1);                                                              // sensor body
  a.box(X0 + 1, YF + 1, Z1 - 1, X0 + sw - 1, YB - 1, Z1 + 0.2);
  a.ell(X0 + sw / 2, cy, Z1, sw / 2 - 2, D / 2 - 2, 1.6, 20, 6);                                   // cover swell
  a.box(X0 + sw + 3, YF + 1, Z0 + 1, X1, YB - 1, Z1 - 1);                                          // magnet
  a.ell(X0 + sw + 3 + (W - sw - 3) / 2, cy, Z1 - 1, (W - sw - 3) / 2 - 1.4, D / 2 - 2, 1.4, 16, 6);
  for (const x of [X0 + 5, X0 + sw - 5]) { a.cyl(x, cy, Z1, Z1 + 1.2, 1.9, 14); a.box(x - 1.6, cy - 0.35, Z1 + 1.2, x + 1.6, cy + 0.35, Z1 + 1.6); }
  a.cyl(X1 - 6, cy, Z1 - 1, Z1 + 0.3, 1.8, 14);
  a.xcyl(X0 - 6, X0, cy, zc, 1.8, 10);                                                              // lead
  path(a, [[X0, cy, zc], [X0 - 4, cy, zc - 1], [X0 - 8, cy, zc + 1]], 1.7, 10);
  for (let i = -1; i <= 1; i++) a.box(X0 + sw / 2 - 5, YF - 0.1, zc + i * 3 - 1, X0 + sw / 2 + 5, YF + 0.6, zc + i * 3 + 0.4);
  a.line(X0 + sw + 1.5, YF, X0 + sw + 1.5, YB, 'EQUIP-DETAIL');
  a.log('Added the sensor body and magnet with a gap, cover swells, screws and a lead wire (plan and 3D).');
}

function exitButton(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0 + 2, YF + 8, Z0 + 2, X1 - 2, YB, Z1 - 2);                                               // back box
  a.box(X0, YF, Z0, X1, YF + 8, Z1);                                                               // plate
  a.ycyl(YF - 4, YF + 1, cx, zc + 8, 20, 36);                                                      // button bezel
  a.ycyl(YF - 8, YF - 4, cx, zc + 8, 17, 36);
  a.ell(cx, YF - 8, zc + 8, 14.6, 3, 14.6, 22, 8);                                                 // push button
  led(a, cx + 20, YF - 1, zc - 22, 1.8);
  for (const [x, w] of [[-18, 8], [-6, 8], [6, 8], [18, 8]]) a.box(cx + x - w / 2, YF - 1, zc - 22, cx + x + w / 2, YF, zc - 14);   // EXIT letters
  for (const z of [Z0 + 4.5, Z1 - 4.5]) screw(a, cx, YF, z, 2.6);
  a.circ(cx, a.cy, 20, 'EQUIP-DETAIL'); a.rect(X0 + 2, YF + 8, X1 - 2, YB, 'EQUIP-HIDDEN');
  a.log('Added the plate and back box, push button with bezel, LED, EXIT lettering and screws (plan and 3D).');
}

function ceilingSpeaker(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx, cy } = a, R = W / 2;
  a.circ(cx, cy, R); a.circ(cx, cy, R * 0.82, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.6, 'EQUIP-DETAIL');
  a.cyl(cx, cy, Z0, Z0 + 5, R, 40);                                                                // trim flange
  a.cyl(cx, cy, Z0 + 5, Z0 + 12, R * 0.84, 36);                                                    // rim
  a.cyl(cx, cy, Z0 + 4, Z0 + 6, R * 0.8, 36);                                                      // grille
  for (let i = 0; i < 4; i++) { const r = R * (0.2 + 0.18 * i); for (let k = 0; k < 24; k++) { const g = k / 24 * 2 * PI, g2 = (k + 1) / 24 * 2 * PI; a.tube([[cx + Math.cos(g) * r, cy + Math.sin(g) * r, Z0 - 0.5], [cx + Math.cos(g2) * r, cy + Math.sin(g2) * r, Z0 - 0.5]], [0.9, 0.9], 5); } }
  for (let i = 0; i < 12; i++) { const g = i / 12 * 2 * PI; a.tube([[cx + Math.cos(g) * R * 0.1, cy + Math.sin(g) * R * 0.1, Z0 - 0.5], [cx + Math.cos(g) * R * 0.8, cy + Math.sin(g) * R * 0.8, Z0 - 0.5]], [0.9, 0.9], 5); }
  a.ell(cx, cy, Z0 + 1, R * 0.09, R * 0.09, 5, 12, 6);                                             // tweeter dome visible
  a.cone(cx, cy, Z0 + 12, Z0 + 52, R * 0.8, R * 0.7, 32);                                          // speaker cone / basket
  a.cyl(cx, cy, Z0 + 52, Z1 - 12, R * 0.5, 28);                                                    // magnet
  a.cyl(cx, cy, Z1 - 12, Z1, R * 0.72, 32);                                                        // back can
  a.cone(cx, cy, Z1 - 40, Z1 - 12, R * 0.4, R * 0.72, 32);
  for (let i = 0; i < 4; i++) { const g = i / 4 * 2 * PI + 0.78; const x = cx + Math.cos(g) * R * 0.9, y = cy + Math.sin(g) * R * 0.9; a.cyl(x, y, Z0 + 4, Z0 + 20, 3.6, 10); a.cyl(x, y, Z0 + 20, Z0 + 26, 6, 10); }   // dog-ear clamps
  a.box(cx - 10, cy + R * 0.6, Z1 - 12, cx + 10, cy + R * 0.8, Z1);                                // terminal block
  a.log('Added the trim flange, perforated grille rings, tweeter dome, cone basket, magnet, back can, clamps and terminal (plan and 3D).');
}

function amplifier(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx } = a, zc = (Z0 + Z1) / 2;
  rack(a, { vents: 22 });
  const kx0 = X0 + 150;
  for (let i = 0; i < 4; i++) {
    const x = kx0 + i * 60;
    a.ycyl(YF - 12, YF, x, zc - 3, 9, 24); a.ycyl(YF - 13, YF - 12, x, zc - 3, 7.5, 24); a.box(x - 0.8, YF - 14, zc + 1, x + 0.8, YF - 12, zc + 8);
    for (let k = 0; k < 4; k++) led(a, x - 9 + k * 6, YF - 0.5, zc + 15, 1.5);
    a.ell(x, YF - 0.5, zc - 17, 3.8, 1.4, 3.8, 10, 5);
  }
  a.box(X0 + 90, YF - 2, zc - 8, X0 + 120, YF, zc + 12);                                           // zone select
  a.ycyl(YF - 8, YF, X0 + 60, zc, 8, 20); a.ell(X0 + 60, YF - 8, zc, 6, 2, 6, 10, 5);              // power switch
  led(a, X0 + 60, YF - 0.5, zc + 14, 2);
  a.box(X1 - 110, YF - 2, zc - 12, X1 - 50, YF, zc + 10);                                          // display window
  for (let i = 0; i < 6; i++) a.box(X1 - 106 + i * 9, YF - 2.6, zc - 6, X1 - 100 + i * 9, YF - 2, zc + 2 + i * 0.8);
  a.log('Added the rack ears, front panel with four level knobs, LED ladders, power switch, zone select, display and top vents (plan and 3D).');
}

function nvr(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, cx } = a, zc = (Z0 + Z1) / 2;
  rack(a, { vents: 22 });
  a.box(X0 + 80, YF - 4, Z0 + 4, X0 + 260, YF, Z1 - 4);                                            // drive bay door
  for (let i = 0; i < 12; i++) a.box(X0 + 90 + i * 14, YF - 5, Z0 + 8, X0 + 94 + i * 14, YF - 4, Z1 - 8);   // grille slots
  a.box(X0 + 70, YF - 2, Z0 + 4, X0 + 80, YF, Z1 - 4); a.ycyl(YF - 8, YF - 4, X0 + 260, zc, 3, 10);   // latch
  a.box(X0 + 275, YF - 1.6, zc - 6, X0 + 330, YF, zc + 10);                                        // display window
  a.box(X0 + 277, YF - 2.2, zc - 4, X0 + 328, YF - 1.6, zc + 8);
  for (let i = 0; i < 6; i++) led(a, X0 + 276 + i * 9, YF - 2.4, zc - 8, 1.4);
  for (let i = 0; i < 4; i++) a.ycyl(YF - 3, YF, X0 + 340 + i * 12, zc + 6, 3.4, 12);              // buttons
  for (const x of [X1 - 70, X1 - 50]) a.ycyl(YF - 1, YF + 8, x, zc + 6, 6, 12);                    // USB
  a.frame(X1 - 80, zc, X1 - 40, zc + 12, YF - 2, YF, 1);
  a.ycyl(YF - 7, YF, X1 - 90, zc - 8, 7, 18); a.ell(X1 - 90, YF - 7, zc - 8, 5, 2, 5, 10, 5);      // power button
  led(a, X1 - 70, YF - 0.5, zc - 8, 1.8); led(a, X1 - 56, YF - 0.5, zc - 8, 1.8);
  a.log('Added the rack ears, drive bay door with grille slots and latch, display, buttons, USB ports, power button and top vents (plan and 3D).');
}

function netSwitch(a, name) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a, zc = (Z0 + Z1) / 2;
  const poe = /poe/i.test(name), n = /8 port/.test(name) ? 8 : 24;
  if (n === 24) {
    rack(a, { vents: 20 });
    const pitch = 17.4, x0 = X0 + 60;
    for (let i = 0; i < 12; i++) {
      const x = x0 + i * pitch + (i >= 6 ? 8 : 0);
      rj45(a, x, zc + 9.5, YF); rj45(a, x, zc - 9.5, YF);
      led(a, x - 4.5, YF - 0.5, zc + 18.5, 1); led(a, x + 4.5, YF - 0.5, zc + 18.5, 1); led(a, x - 4.5, YF - 0.5, zc - 18.5, 1); led(a, x + 4.5, YF - 0.5, zc - 18.5, 1);
    }
    for (let i = 0; i < 4; i++) { const x = X1 - 100 + i * 20; a.frame(x - 8, zc - 5 + 4, x + 8, zc + 5 + 4, YF - 3, YF + 8, 1.4); a.box(x - 6, YF + 2, zc + 1, x + 6, YF + 7, zc + 7); }   // SFP cages
    a.box(X0 + 24, YF - 1, zc + 4, X0 + 54, YF, zc + 18);                                         // label
    a.ycyl(YF - 2, YF, X0 + 38, zc - 8, 4, 12);                                                    // reset
    if (poe) { a.box(x0 - 2, YF - 0.8, zc + 16.5, x0 + 12 * pitch + 12, YF, zc + 17.4); a.box(X0 + 24, YF - 1.4, zc - 16, X0 + 54, YF, zc - 9); }
  } else {
    a.outline();
    a.box(X0, YF + 4, Z0, X1, YB, Z1 - 2);                                                         // case
    a.box(X0 + 1, YF, Z0 + 1, X1 - 1, YF + 5, Z1 - 3);                                             // front plate
    for (let i = 0; i < 8; i++) { const x = X0 + 24 + i * 29; rj45(a, x, zc + 2, YF); led(a, x - 5, YF - 0.5, zc + 14, 1.2); led(a, x + 5, YF - 0.5, zc + 14, 1.2); if (poe) a.box(x - 5, YF - 0.8, zc - 8, x + 5, YF, zc - 7); }
    a.box(X0 + 1, YB - 12, Z1 - 2, X1 - 1, YB, Z1);                                                // lid lip
    for (let i = 0; i < 12; i++) a.box(X0 + 8 + i * 22, YF + 30, Z1 - 2.6, X0 + 12 + i * 22, YB - 30, Z1 + 0.5);   // top vent slots
    for (const [x, y] of [[X0 + 20, YF + 20], [X1 - 20, YF + 20], [X0 + 20, YB - 20], [X1 - 20, YB - 20]])
    for (const x of [X0 + 22, X1 - 22]) a.box(x - 12, YB - 4, Z0 + 4, x + 12, YB, Z1 - 8);        // wall mount ears
    led(a, X0 + 8, YF - 0.5, Z1 - 8, 1.6); led(a, X0 + 14, YF - 0.5, Z1 - 8, 1.6);
    for (const x of [X0 + 6, X1 - 6]) screw(a, x, YF, Z1 - 12, 2);
    a.rect(X0, YF, X1, YB, 'EQUIP'); a.line(X0, YF + 5, X1, YF + 5, 'EQUIP-DETAIL');
  }
  a.log('Added the ' + (n === 24 ? 'rack ears and ' : 'case and ') + n + ' RJ45 ports with contacts and link LEDs' + (n === 24 ? ', SFP cages, label, reset' : '') + (poe ? ', PoE indicator strip' : '') + ' and vents (plan and 3D).');
}

function plc(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, D, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  a.box(X0 + 4, YB - 6, Z0, X1 - 4, YB, Z1);                                                       // DIN rail
  a.box(X0 + 8, YB - 12, Z0 + 4, X1 - 8, YB - 6, Z0 + 14);                                         // DIN clip
  a.box(X0, YF + 14, Z0 + 20, X1, YB - 6, Z1 - 20);                                                // body
  a.box(X0 + 4, YF + 8, Z0 + 24, X1 - 4, YF + 14, Z1 - 24);                                        // front cover
  a.box(X0 + 14, YF + 5, zc - 10, X0 + 84, YF + 8, zc + 30);                                       // LCD bezel
  a.box(X0 + 18, YF + 3, zc - 6, X0 + 80, YF + 5, zc + 26);                                        // LCD
  for (let i = 0; i < 4; i++) a.box(X0 + 22, YF + 2.4, zc - 2 + i * 6.5, X0 + 22 + 36 - i * 5, YF + 3, zc + 2 + i * 6.5);
  for (let i = 0; i < 4; i++) a.box(X1 - 64 + (i % 2) * 20, YF + 4, zc - 6 + Math.floor(i / 2) * 18, X1 - 52 + (i % 2) * 20, YF + 8, zc + 4 + Math.floor(i / 2) * 18);   // arrow keys
  for (let i = 0; i < 6; i++) led(a, X0 + 14 + i * 9, YF + 8, zc + 40, 1.5);
  terminals(a, X0 + 8, YF + 14, Z1 - 10, 20, 8, 12, 14);                                           // top terminal rail
  terminals(a, X0 + 8, YF + 14, Z0 + 10, 20, 8, 12, 14);                                           // bottom terminal rail
  a.box(X1 - 30, YF + 6, Z0 + 24, X1 - 8, YF + 14, Z0 + 38);                                       // RJ45 service port
  for (const z of [Z0 + 18, Z1 - 18]) a.box(X0 - 2, YF + 22, z - 4, X0, YB - 12, z + 4);
  a.box(X0 + 14, YF + 4, Z1 - 46, X0 + 50, YF + 8, Z1 - 38);                                       // label
  a.rect(X0, YF + 14, X1, YB - 6, 'EQUIP-DETAIL'); a.rect(X0 + 4, YF + 8, X1 - 4, YF + 14, 'EQUIP-DETAIL');
  a.log('Added the DIN rail clip, body, front cover with LCD and arrow keys, status LEDs, two 20-way terminal rails and service port (plan and 3D).');
}

function relayModule(a) {
  const { X0, X1, YF, YB, Z0, Z1, W, H, cx } = a, zc = (Z0 + Z1) / 2;
  a.outline();
  const pz0 = Z0 + 4, pz1 = Z1 - 4, py = YB - 10;
  a.box(X0, py, pz0, X1, py + 2, pz1);                                                             // PCB board (vertical)
  for (const [x, z] of [[X0 + 5, pz0 + 5], [X1 - 5, pz0 + 5], [X0 + 5, pz1 - 5], [X1 - 5, pz1 - 5]]) { a.ycyl(py + 2, YB, x, z, 3.6, 10); a.ycyl(py - 6, py, x, z, 2, 10); a.ycyl(py - 6, py - 4, x, z, 3, 8); }   // standoffs and screws
  const pitch = (W - 20) / 8;
  for (let i = 0; i < 8; i++) {
    const x = X0 + 10 + pitch * (i + 0.5);
    a.box(x - 8, py - 15.6, zc - 6, x + 8, py, zc + 12);                                           // relay body
    a.box(x - 7, py - 16.4, zc - 5, x + 7, py - 15.6, zc + 11);
    a.box(x - 3, py - 17, zc + 2, x + 3, py - 16.4, zc + 6);                                       // label mark
    led(a, x, py - 0.5, zc - 14, 1.5);                                                             // LED
    a.box(x - 3, py - 3, zc - 24, x + 3, py, zc - 18); a.box(x - 2, py - 3, zc - 32, x + 2, py, zc - 28);   // transistor and resistor
    terminals(a, x - 8, py, pz0 + 10, 3, 5.2, 10, 10);
    a.box(x - 4, py - 4, pz1 - 24, x + 4, py, pz1 - 18);                                           // optocoupler
    for (const dx of [-3, 3]) a.box(x + dx - 0.5, py - 4, pz1 - 26, x + dx + 0.5, py - 1, pz1 - 24);
  }
  for (let i = 0; i < 10; i++) a.box(X0 + 10 + i * 5, py - 8, pz1 - 8, X0 + 11 + i * 5, py, pz1 - 6);   // header pins
  a.box(X0 + 8, py - 9, pz1 - 9, X0 + 60, py - 7, pz1 - 5);
  a.box(X1 - 40, py - 10, pz1 - 16, X1 - 12, py, pz1 - 6);                                         // power block
  a.rect(X0, py, X1, YB, 'EQUIP-DETAIL'); a.rect(X0 + 5, py - 16, X1 - 5, py, 'EQUIP-HIDDEN');
  a.log('Added the PCB on four standoffs with eight relays, LEDs, optocouplers, transistors, three-way terminals, header pins and power block (plan and 3D).');
}

export default [
  [/troffer/i, troffer],
  [/under-cabinet light/i, underCabinet],
  [/vanity light/i, vanity],
  [/wall lantern/i, lantern],
  [/wall sconce/i, sconce],
  [/GFCI receptacle|duplex receptacle/i, receptacle],
  [/light switch|dimmer/i, lightSwitch],
  [/data outlet box/i, dataBox],
  [/floor box/i, floorBox],
  [/occupancy sensor, wall/i, wallOccupancy],
  [/ceiling.*(smoke|motion|occupancy)|(smoke|motion|occupancy).*ceiling|smoke and CO alarm/i, ceilingDisc],
  [/photocell/i, photocell],
  [/thermostat/i, thermostat],
  [/pull station/i, pullStation],
  [/duct smoke detector/i, ductSmoke],
  [/electric heater/i, heater],
  [/meter socket/i, meterSocket],
  [/IP camera, dome/i, domeCamera],
  [/IP camera, PTZ/i, ptzCamera],
  [/analog camera, bullet/i, bulletCamera],
  [/card reader/i, cardReader],
  [/door controller/i, doorController],
  [/electric strike/i, electricStrike],
  [/door contact/i, doorContact],
  [/exit button/i, exitButton],
  [/ceiling speaker/i, ceilingSpeaker],
  [/amplifier/i, amplifier],
  [/network video recorder/i, nvr],
  [/network switch/i, netSwitch],
  [/programmable controller/i, plc],
  [/relay module/i, relayModule],
];
