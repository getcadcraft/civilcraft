/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic aircraft galley trolley: one builder for half and full size; doors, drawers, open shelves, beverage top.
 * Length runs along x (v.w), width along y (v.d). As on this kind of trolley, doors and drawers are on the NARROW ENDS:
 * -X is the access end of a half size or drawer trolley; a full-size door trolley has a door at both ends.
 * Parts and formulas: docs/library-objects/families/foodservice-serving--aircraft-galley-trolley.md
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const WHEEL_R = 50, WALL = 7, POST = 24;
const COUNT = { two: 2, three: 3, four: 4 };

function options(v) {
  const n = v.name.toLowerCase();
  const full = n.includes('full size');
  const mode = n.includes('drawer') ? 'drawer' : n.includes('open shel') ? 'open' : 'door';
  const bev = n.includes('beverage');
  const word = /(two|three|four) drawers/.exec(n);
  return {
    full, mode, bev, tall: n.includes('tall'),
    drawers: word ? COUNT[word[1]] : 0,
    shelves: full ? 6 : 4,
    // access ends: -1 = the -X end, +1 = the +X end
    ends: mode === 'door' && full ? [-1, 1] : [-1],
  };
}

export const basic = null;
export const overCap = null;

export const changelog = (v) => {
  const o = options(v);
  const fit = o.mode === 'drawer' ? `${o.drawers} drawers with lift pulls and label holders at one end`
    : o.mode === 'open' ? `${o.shelves} shelves on side runners behind an open end`
      : `${o.ends.length === 2 ? 'a hinged door at each end' : 'a hinged door at one end'} with lift latch, retainer and card holder`;
  return `Detailed model: aluminum panels with corner extrusions and rivets, ${fit}, ${o.bev ? 'two coffee pots and a cup tray on the top deck, ' : o.tall ? 'an open tray bay under the top, ' : ''}rimmed top, end push handles, side bumper strips, red and green brake pedals, four swivel casters.`
    + ' Doors and drawers now sit on the narrow ends, where this kind of trolley has them.';
};

function describe(v, o) {
  const size = o.full ? 'Full-size' : 'Half-size';
  const fit = o.mode === 'drawer' ? `${o.drawers} drawers at one end`
    : o.mode === 'open' ? `${o.shelves} shelves on runners behind an open end`
      : o.ends.length === 2 ? 'a lift-latch door at each end' : 'one lift-latch door at one end';
  const top = o.bev ? 'two coffee pots and a cup tray on a railed top deck' : o.tall ? 'a rimmed top over an open tray bay' : 'a rimmed top tray';
  return `${size} ${o.bev ? 'beverage' : o.tall ? 'tall' : 'galley'} trolley: aluminum shell with ${fit}, ${top}, end push handles, bumper strips, brake pedals and four swivel casters.`;
}

export function build(v) {
  const o = options(v), { seg, level } = v.detail;
  const mesh = new Mesh(), plan = new Plan();
  const X1 = v.w / 2, X0 = -X1;
  const YB = -4, YF = YB - v.d, cy = (YF + YB) / 2;   // 4 mm forward of the wall line keeps the live insertion point
  const Z0 = v.z0, Z1 = v.h;
  const ex = X1 - 24;                                 // end face plane; hardware stands out up to 24 mm
  const yi0 = YF + 8, yi1 = YB - 8;                   // outer face of the long side walls
  const hw = (yi1 - yi0) / 2;                         // half width of the end face
  const zb = Z0 + 128, zf = zb + 46;                  // underside and top of the base frame
  const zDeck = o.bev ? Z1 - 215 : Z1 - 26;           // underside of the top
  const zBay = o.tall ? zDeck - 96 : zDeck;           // roof of the closed compartment
  const zo0 = zf + 6, zo1 = zBay - (o.bev ? 62 : 58); // end opening

  const shell = mesh.part('side panels', '#c8cdd2');
  const post = mesh.part('corner extrusions', '#a4abb3');
  const frameP = mesh.part('base frame, header and sill', '#8f969e');
  const inner = mesh.part('interior liner', '#8d949b');
  const top = mesh.part('top tray and rim', '#d9dde1');
  const rubber = mesh.part('bumpers and seals', '#33363b');
  const door = mesh.part(o.mode === 'drawer' ? 'drawer fronts' : 'doors', '#dde1e5');
  const metal = mesh.part('latches, hinges and handles', '#eef0f2');
  const red = mesh.part('red retainers and brake pedal', '#c23a2e');
  const green = mesh.part('green release pedal', '#2f8f55');
  const card = mesh.part('card holders', '#f7f3e4');
  const rivet = mesh.part('rivets', '#7c838b');

  /* ---------- end-face coordinates: u outward from the end plane, t across (positive = toward the -Y side at -X), z up */
  const P = (s, u, t, z) => [s * (ex + u), cy + s * t, z];
  const eb = (part, s, u0, u1, t0, t1, z0, z1, r = 2, k = 1) => {
    const a = P(s, u0, t0, z0), b = P(s, u1, t1, z1);
    part.rbox(Math.min(a[0], b[0]), Math.min(a[1], b[1]), z0, Math.max(a[0], b[0]), Math.max(a[1], b[1]), z1, r <= 1.5 ? 0 : r, k);   // r <= 1.5: thin plates and hidden pieces stay sharp
  };

  /* ---------- casters */
  const tyre = mesh.part('caster tyres', '#2a2c30');
  const hub = mesh.part('caster hubs and axles', '#b9bfc6');
  const fork = mesh.part('caster forks and swivels', '#7d848c');
  const casters = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * (ex - 52), y = cy + sy * (hw - 36), zc = Z0 + WHEEL_R, xw = x + sx * 8;
    casters.push([x, y, xw]);
    fork.rbox(x - 36, y - 32, zb - 8, x + 36, y + 32, zb + 1, 3, 1);
    fork.cyl([x, y, zb - 20], [x, y, zb - 7], 25, 28, seg(10));
    for (const k of [-1, 1]) {
      // fork cheek: wide at the swivel, narrowing to the axle (profile in x, z)
      fork.extrude([[x - 25, zb - 18], [x + 25, zb - 18], [xw + 14, zc - 4], [xw + 8, zc - 13], [xw - 8, zc - 13], [xw - 14, zc - 4]], 'y', y + k * 15, y + k * 20);
      hub.cyl([xw, y + k * 19, zc], [xw, y + k * 24, zc], 7, 7, seg(6));
    }
    fork.rbox(x - 24, y - 20, zb - 24, x + 24, y + 20, zb - 17, 3, 1);
    tyre.cyl([xw, y - 13, zc], [xw, y + 13, zc], WHEEL_R, WHEEL_R, seg(16), 8, 2);
    hub.cyl([xw, y - 14.5, zc], [xw, y + 14.5, zc], 27, 27, seg(12));
  }

  /* ---------- base frame, long sides, corner posts */
  frameP.rbox(-ex, yi0 + 1, zb, ex, yi1 - 1, zf, 8, 2);
  for (const [a, b] of [[yi0, yi0 + WALL], [yi1 - WALL, yi1]]) shell.rbox(-ex + POST - 4, a, zf - 4, ex - POST + 4, b, zDeck, 1.5, 1);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * ex, y = sy < 0 ? yi0 - 1.5 : yi1 + 1.5;
    post.rbox(Math.min(x, x - sx * POST), Math.min(y, y - sy * 22), zf - 2, Math.max(x, x - sx * POST), Math.max(y, y - sy * 22), zDeck + 2, 8, 2);
    // corner bumper at the base
    rubber.rbox(Math.min(x + sx * 10, x - sx * 52), Math.min(y + sy * 6, y - sy * 26), zb + 4, Math.max(x + sx * 10, x - sx * 52), Math.max(y + sy * 6, y - sy * 26), zf - 4, 11, 1);
  }
  // long-side bumper strips (they set the overall width) and the panel joint rails
  const zRail = zf + (zDeck - zf) * 0.52;
  for (const [a, b, face, out] of [[YF, yi0 + 2, yi0, -1], [yi1 - 2, YB, yi1, 1]]) {
    rubber.rbox(-ex + 36, a, zb + 12, ex - 36, b, zb + 36, 3.5, 1);
    rubber.rbox(-ex + POST, a + (out < 0 ? 2 : 0), zRail, ex - POST, b - (out > 0 ? 2 : 0), zRail + 20, 3, 1);
    for (const z of [zf + 14, zDeck - 16]) post.rbox(-ex + POST - 2, face + (out < 0 ? -2.5 : -1), z - 8, ex - POST + 2, face + (out < 0 ? 1 : 2.5), z + 8, 1.5, 1);
    const nx = Math.max(3, Math.round((2 * ex) / 180));
    for (let i = 0; i < nx; i++) {
      const x = -ex + 40 + ((2 * ex - 80) * i) / (nx - 1);
      for (const z of [zf + 14, zDeck - 16]) rivet.cyl([x, face + out * 2, z], [x, face + out * 4.2, z], 4, 2.6, seg(6));
    }
  }
  for (const s of [-1, 1]) for (const sy of [-1, 1]) {
    const y = sy < 0 ? yi0 - 1.5 : yi1 + 1.5, x = s * (ex - POST / 2), n = level >= 2 ? 8 : o.bev ? 3 : 4;
    for (let i = 0; i < n; i++) { const z = zf + 55 + ((zDeck - zf - 110) * i) / (n - 1); rivet.cyl([x, y - sy, z], [x, y + sy * 2.2, z], 4, 2.6, seg(6)); }
  }
  inner.rbox(-ex + 3, yi0 + WALL - 1, zf - 2, ex - 3, yi1 - WALL + 1, zf + 4, 1, 1);

  /* ---------- ends: header, sill, closed panel where there is no access */
  const tw = hw - 20;                                 // half width of the opening
  for (const s of [-1, 1]) {
    eb(frameP, s, -14, 0, -tw - 4, tw + 4, zf - 4, zo0, 2);
    eb(frameP, s, -14, 0, -tw - 4, tw + 4, zo1, zo1 + 14, 2);
    if (!o.tall) eb(shell, s, -10, -2, -tw - 2, tw + 2, zo1 + 12, zDeck, 1.5);
    if (!o.ends.includes(s)) {
      eb(shell, s, -10, -3, -tw - 2, tw + 2, zo0 - 2, zo1 + 2, 1.5);
      for (const f of [0.34, 0.67]) eb(post, s, -4, -0.5, -tw, tw, zo0 + (zo1 - zo0) * f - 9, zo0 + (zo1 - zo0) * f + 9, 1.5);
    }
  }

  /* ---------- tall version: an open tray bay between the compartment roof and the top */
  if (o.tall) {
    inner.rbox(-ex + 4, yi0 + WALL - 1, zBay - 8, ex - 4, yi1 - WALL + 1, zBay, 1, 1);
    for (const s of [-1, 1]) {
      eb(frameP, s, -14, 0, -tw - 4, tw + 4, zDeck - 12, zDeck + 1, 2);
      eb(metal, s, -6, 4, -tw, tw, zBay + 2, zBay + 12, 3);                     // retaining lip
    }
    top.rbox(-ex + 16, cy - tw + 6, zBay - 1, ex - 16, cy + tw - 6, zBay + 5, 2, 1); // the tray in the bay
  }

  /* ---------- doors */
  if (o.mode === 'door') for (const s of o.ends) {
    const z0 = zo0 + 3, z1 = zo1 - 3, t = tw - 3, H = z1 - z0;
    eb(rubber, s, -9, -3, -tw - 1, tw + 1, zo0 - 1, zo1 + 1, 1);                // seal shadow
    eb(door, s, -6, 6, -t, t, z0, z1, 5);
    // raised stiffening panel: a rounded bead round the lower field
    const bead = (a, b, c, d) => { const R = 22, pts = []; for (const [tc, zc, a0] of [[b - R, c + R, -90], [b - R, d - R, 0], [a + R, d - R, 90], [a + R, c + R, 180]]) for (let i = 0; i <= 3; i++) { const g = ((a0 + 30 * i) * Math.PI) / 180; pts.push(P(s, 6, tc + R * Math.cos(g), zc + R * Math.sin(g))); } door.sweep(pts, 3, seg(6, 4), true); };
    bead(-t + 24, t - 24, z0 + 28, z0 + H * 0.56);
    // hinges on the +t edge: three knuckles with their leaves
    for (const f of [0.1, 0.5, 0.9]) {
      const z = z0 + H * f;
      const a = P(s, 8, t + 3, z - 26), b = P(s, 8, t + 3, z + 26);
      metal.cyl(a, b, 6.5, 6.5, seg(8));
      eb(metal, s, 4, 9, t - 22, t + 3, z - 22, z + 22, 1.5);
    }
    // lift latch near the free edge: backplate, recess, lever with a finger lip
    const lz = z0 + H * 0.68, lt = -t + 50;
    eb(metal, s, 5, 10, lt - 32, lt + 32, lz - 55, lz + 55, 2.5);
    eb(rubber, s, 8, 11, lt - 23, lt + 23, lz - 42, lz + 42, 1);
    eb(metal, s, 10, 17, lt - 17, lt + 17, lz - 36, lz + 30, 3);
    eb(metal, s, 14, 22, lt - 19, lt + 19, lz - 40, lz - 26, 3.5);
    metal.cyl(P(s, 14, lt - 19, lz + 30), P(s, 14, lt + 19, lz + 30), 5, 5, seg(6));
    metal.cyl(P(s, 9, lt, lz - 66), P(s, 13, lt, lz - 66), 8, 8, seg(10));   // key lock
    eb(rubber, s, 12, 13.6, lt - 1.2, lt + 1.2, lz - 71, lz - 61, 0.4);
    // card holder: frame with the card behind it
    const cz = z1 - 78, cw = Math.min(62, t - 20);
    eb(metal, s, 5, 8.5, -cw, cw, cz - 36, cz + 36, 1.5);
    eb(card, s, 7, 9.5, -cw + 7, cw - 7, cz - 28, cz + 28, 0.8);
    for (const k of [-1, 1]) eb(metal, s, 8, 11, -cw, cw, cz + k * 32 - 5, cz + k * 32 + 5, 1.2);
    // secondary retainer: red turn button on the header, hanging over the door
    metal.cyl(P(s, -1, -tw + 52, zo1 + 8), P(s, 11, -tw + 52, zo1 + 8), 9, 9, seg(8));
    eb(red, s, 10, 17, -tw + 43, -tw + 61, zo1 - 26, zo1 + 18, 3.5);
    if (level >= 2) for (const k of [-1, 1]) for (const f of [0.05, 0.95]) rivet.cyl(P(s, 5.5, k * (t - 12), z0 + H * f), P(s, 8, k * (t - 12), z0 + H * f), 3.5, 2.5, seg(6));
  }

  /* ---------- drawers */
  if (o.mode === 'drawer') {
    const gap = 5, dh = (zo1 - zo0 - gap * (o.drawers + 1)) / o.drawers, t = tw - 3, s = -1;
    eb(rubber, s, -12, -4, -tw - 1, tw + 1, zo0 - 1, zo1 + 1, 1);
    for (let i = 0; i < o.drawers; i++) {
      const z0 = zo0 + gap + i * (dh + gap), z1 = z0 + dh, hz = z1 - 42, pw = Math.min(70, t - 30);
      eb(door, s, -7, 5, -t, t, z0, z1, 5);
      eb(rubber, s, 3, 6, -pw - 8, pw + 8, hz - 22, hz + 14, 1);               // finger recess
      for (const k of [-1, 1]) eb(metal, s, 4, 19, k * pw - 7, k * pw + 7, hz - 8, hz + 8, 3);
      metal.cyl(P(s, 16, -pw - 7, hz), P(s, 16, pw + 7, hz), 7.5, 7.5, seg(10), 2, 1);
      const cz = z0 + Math.min(70, dh * 0.36), cw = Math.min(52, t - 40);
      eb(metal, s, 4, 7.5, -cw, cw, cz - 27, cz + 27, 1.5);
      eb(card, s, 6, 8.5, -cw + 6, cw - 6, cz - 20, cz + 20, 0.8);
      eb(red, s, 4, 12, t - 30, t - 14, z1 - 24, z1 - 10, 2.5);                  // drawer stop catch
    }
  }

  /* ---------- open shelves on side runners */
  if (o.mode === 'open') {
    const step = (zo1 - zo0) / o.shelves, xa = -ex + 6, xb = ex - 12;
    for (const [a, b] of [[yi0 + WALL - 1, yi0 + WALL + 3], [yi1 - WALL - 3, yi1 - WALL + 1]]) inner.rbox(xa + 8, a, zf, xb, b, zBay - 4, 1, 1);
    for (let i = 0; i < o.shelves; i++) {
      const z = zo0 + step * i + 26;
      for (const k of [-1, 1]) {
        const y = cy + k * (hw - WALL - 2);
        metal.rbox(xa, Math.min(y, y - k * 17), z - 9, xb, Math.max(y, y - k * 17), z - 3, 2, 1);
      }
      top.rbox(xa + 12, cy - hw + WALL + 8, z - 3.5, xb - 8, cy + hw - WALL - 8, z + 3, 2, 1);
      for (const k of [-1, 1]) { const y = cy + k * (hw - WALL - 11); top.rbox(xa + 12, y - 4, z + 1, xb - 8, y + 4, z + 20, 2.5, 1); }
      for (const x of [xa + 16, xb - 12]) top.rbox(x - 4, cy - hw + WALL + 10, z + 1, x + 4, cy + hw - WALL - 10, z + 16, 2.5, 1);
    }
  }

  /* ---------- top: deck and raised rim */
  const dx = X1 - 12, ya = yi0 - 4, yb = yi1 + 4;
  top.rbox(-dx, ya, zDeck, dx, yb, zDeck + 12, 5, 2);
  const zr = zDeck + 26;                              // top of the rim
  for (const [x0, y0, x1, y1] of [[-dx, ya, dx, ya + 13], [-dx, yb - 13, dx, yb], [-dx, ya + 8, -dx + 13, yb - 8], [dx - 13, ya + 8, dx, yb - 8]]) top.rbox(x0, y0, zDeck + 7, x1, y1, zr, 5, 1);

  /* ---------- end push handles under the top, and brake pedals at the access ends */
  const hz = zDeck - 30;
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) eb(frameP, s, -6, 20, Math.min(k * (tw - 22), k * (tw + 2)), Math.max(k * (tw - 22), k * (tw + 2)), hz - 12, hz + 12, 4, 1);   // reaches into the corner post
    metal.cyl(P(s, 13, -tw + 12, hz), P(s, 13, tw - 12, hz), 9.5, 9.5, seg(12), 2, 1);
    rubber.cyl(P(s, 13, -tw * 0.5, hz), P(s, 13, tw * 0.5, hz), 11, 11, seg(12), 2.5, 1);
  }
  for (const s of o.full ? [-1, 1] : [-1]) {
    for (const [part, k] of [[red, 1], [green, -1]]) {
      const t = k * 36;
      eb(frameP, s, -26, 2, t - 10, t + 10, zb - 20, zb + 2, 3);
      const side = [[-4, zb - 22], [22, zb - 31], [23, zb - 20], [-2, zb - 11]];   // (u, z) of the sloped pedal
      part.extrude(side.map(([u, z]) => [s * (ex + u), z]), 'y', cy + s * t - 27, cy + s * t + 27);
      for (const u of level >= 2 ? [4, 10, 16] : [7, 15]) eb(rubber, s, u - 1.5, u + 1.5, t - 22, t + 22, zb - 18 - u * 0.4, zb - 14.5 - u * 0.4, 0.8);
    }
  }

  /* ---------- beverage top: pot rest with two coffee pots, cup tray with cups */
  const pots = [], cups = [];
  if (o.bev) {
    const pot = mesh.part('coffee pots', '#e6e8eb');
    const black = mesh.part('pot lids and handles', '#26282c');
    const cup = mesh.part('cups', '#f6f6f2');
    const zd = zDeck + 12, H = Z1 - zd, R = Math.min(62, hw - 50);
    top.rbox(X1 * 0.14, cy - hw + 18, zd - 1, X1 - 40, cy + hw - 18, zd + 8, 3, 1);   // pot rest plate
    for (const x of [X1 * 0.14 + R + 14, X1 - 40 - R - 14]) {
      pots.push([x, cy, R]);
      rubber.revolve([[zd + 6, R + 4], [zd + 18, R + 7], [zd + 18, R + 1], [zd + 10, R - 2]], x, cy, seg(10));  // locating ring
      pot.revolve([[zd + 8, R - 8], [zd + 18, R], [zd + H * 0.5, R - 2], [zd + H * 0.68, R - 12], [zd + H * 0.77, R * 0.55], [zd + H * 0.82, R * 0.58]], x, cy, seg(14));
      black.revolve([[zd + H * 0.81, R * 0.6], [zd + H * 0.87, R * 0.56], [zd + H * 0.91, R * 0.28], [zd + H * 0.93, 12], [Z1 - 6, 15], [Z1, 9]], x, cy, seg(10));
      black.sweep([[x, cy - R * 0.5, zd + H * 0.8], [x, cy - R - 12, zd + H * 0.77], [x, cy - R - 20, zd + H * 0.55], [x, cy - R - 14, zd + H * 0.32], [x, cy - R + 5, zd + H * 0.26]], 8, seg(6, 5));
      pot.sweep([[x, cy + R - 14, zd + H * 0.55], [x, cy + R + 4, zd + H * 0.7], [x, cy + R + 16, zd + H * 0.8]], 9, seg(6, 5));
    }
    // cup tray
    const tx0 = -X1 + 42, tx1 = -X1 * 0.06, ty0 = cy - hw + 24, ty1 = cy + hw - 24;
    metal.rbox(tx0, ty0, zd - 1, tx1, ty1, zd + 6, 2, 1);
    for (const [a, b, c, d] of [[tx0, ty0, tx1, ty0 + 7], [tx0, ty1 - 7, tx1, ty1], [tx0, ty0 + 4, tx0 + 7, ty1 - 4], [tx1 - 7, ty0 + 4, tx1, ty1 - 4]]) metal.rbox(a, b, zd + 3, c, d, zd + 28, 3, 1);
    const cr = 34, nx = Math.max(2, Math.floor((tx1 - tx0 - 20) / (2 * cr + 12))), pitch = (tx1 - tx0 - 20) / nx;
    for (let i = 0; i < nx; i++) for (const k of [-1, 1]) {
      const x = tx0 + 10 + pitch * (i + 0.5), y = cy + k * 48, n = (i + (k > 0 ? 1 : 0)) % 2 ? 4 : 3;
      cups.push([x, y, cr]);
      const prof = [[zd + 5, cr * 0.68]];
      for (let j = 0; j < n; j++) { const z = zd + 70 + j * 15; prof.push([z, cr], [z + 3, cr - 5]); }   // nested rims
      prof.push([zd + 60 + (n - 1) * 15, cr * 0.7]);   // dished mouth of the top cup
      cup.revolve(prof, x, y, seg(8));
    }
    // guard rail round the deck
    const zg = zr + 52, rx = dx - 8, r0 = ya + 7, r1 = yb - 7;
    const loop = [];
    for (const [xc, yc, a0] of [[rx - 30, r0 + 30, -90], [rx - 30, r1 - 30, 0], [-rx + 30, r1 - 30, 90], [-rx + 30, r0 + 30, 180]]) for (let i = 0; i <= 2; i++) { const g = ((a0 + 45 * i) * Math.PI) / 180; loop.push([xc + 30 * Math.cos(g), yc + 30 * Math.sin(g), zg]); }
    metal.sweep(loop, 6, seg(6, 5), true);
    for (const x of [-rx + 30, 0, rx - 30]) for (const y of [r0, r1]) metal.cyl([x, y, zr - 8], [x, y, zg], 5.5, 5.5, seg(6));
  }

  /* ---------- plan symbol */
  plan.rrect(-dx, ya, dx, yb, 8);
  plan.rrect(-dx + 13, ya + 13, dx - 13, yb - 13, 6, 'EQUIP-DETAIL');
  for (const [a, b] of [[YF, ya], [yb, YB]]) plan.rect(-ex + 36, a, ex - 36, b, 'EQUIP-DETAIL');
  for (const s of [-1, 1]) {
    const hx = s * (ex + 13);
    plan.rect(hx - 9.5, cy - tw + 12, hx + 9.5, cy + tw - 12);
    for (const k of [-1, 1]) plan.line(s * dx, cy + k * (tw - 14), s * (ex + 4), cy + k * (tw - 14), 'EQUIP-DETAIL');
  }
  for (const [x, y, xw] of casters) { plan.circle(x, y, 28, 'EQUIP-HIDDEN'); plan.rect(xw - WHEEL_R, y - 13, xw + WHEEL_R, y + 13, 'EQUIP-HIDDEN'); }
  for (const a of [yi0 + WALL, yi1 - WALL]) plan.line(-ex + POST, a, ex - POST, a, 'EQUIP-HIDDEN');
  for (const s of [-1, 1]) if (!o.ends.includes(s)) plan.line(s * (ex - 8), cy - tw, s * (ex - 8), cy + tw, 'EQUIP-HIDDEN');
  if (o.mode === 'door') for (const s of o.ends) {
    const lw = 2 * (tw - 3), hy = cy + s * (tw - 3), hx = s * (ex + 6);
    plan.line(hx, cy - tw + 3, hx, cy + tw - 3, 'EQUIP-DETAIL');
    plan.arc(hx, hy, lw, s < 0 ? 90 : 270, s < 0 ? 180 : 360, 'EQUIP-SWING');
    plan.rect(Math.min(hx, hx + s * lw), Math.min(hy, hy - s * 14), Math.max(hx, hx + s * lw), Math.max(hy, hy - s * 14), 'EQUIP-SWING');
  }
  if (o.mode === 'drawer') {
    const out = Math.min(300, v.w * 0.7), x = -(ex + 5);
    plan.rect(x - out, cy - tw + 8, x, cy + tw - 8, 'EQUIP-SWING');           // drawer pulled out
    plan.line(x - out + 16, cy - 70, x - out + 16, cy + 70, 'EQUIP-SWING');
    plan.line(-ex + 6, cy - tw, -ex + 6, cy + tw, 'EQUIP-HIDDEN');
  }
  if (o.mode === 'open') {
    plan.rect(-ex + 18, cy - hw + WALL + 8, ex - 20, cy + hw - WALL - 8, 'EQUIP-HIDDEN');
    for (const k of [-1, 1]) plan.line(-ex + 6, cy + k * (hw - WALL - 19), ex - 12, cy + k * (hw - WALL - 19), 'EQUIP-HIDDEN');
  }
  if (o.bev) {
    for (const [x, y, r] of pots) { plan.circle(x, y, r); plan.circle(x, y, 15, 'EQUIP-DETAIL'); plan.line(x, y - r, x, y - r - 20, 'EQUIP-DETAIL'); plan.line(x, y + r, x, y + r + 16, 'EQUIP-DETAIL'); }
    plan.rect(-X1 + 42, cy - hw + 24, -X1 * 0.06, cy + hw - 24);
    for (const [x, y, r] of cups) plan.circle(x, y, r, 'EQUIP-DETAIL');
  }

  return finish(v, { mesh, plan, description: describe(v, o) });
}
