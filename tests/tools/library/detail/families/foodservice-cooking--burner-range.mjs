/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic freestanding gas restaurant range: open burners (2 rows) over one standard oven.
 * Parts and formulas: docs/library-objects/families/foodservice-cooking--burner-range.md
 * y0 = front of the landing ledge, y1 = back, h = top of the grates. Own code, own numbers.
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const C = { steel: '#c3c9ce', door: '#d3d8dc', field: '#c9cfd4', ledge: '#dfe3e6', trim: '#9aa2a9', dark: '#3a3f44', deck: '#55595e', iron: '#25272a', burner: '#4a4d52', cap: '#34363a', port: '#0f1011', knob: '#1d1f22', mark: '#eef0f1', brass: '#b89a56', leg: '#aab1b8' };
const WORDS = { two: 2, four: 4, six: 6, eight: 8, ten: 10 };
const LEG = 152;

function read(v) {
  const m = /\b(two|four|six|eight|ten|\d+)[- ]burner/i.exec(v.name);
  const n = m ? WORDS[m[1].toLowerCase()] ?? Number(m[1]) : 2 * Math.max(1, Math.round(v.w / 305));
  return { n, cols: Math.max(1, Math.ceil(n / 2)) };
}

export const changelog = (v) => {
  const { n } = read(v);
  return `Detailed model: ${n} open gas burners (heads with flame ports, caps, mixing tubes) under separate cast iron grates, pilot tips, a slotted rear flue riser, a rounded front landing ledge, pull-out crumb tray, ${n} burner knobs and an oven thermostat knob, a drop-down oven door with bar handle and hinges, side and rear panels, a gas inlet and four adjustable legs. New plan symbol with grates, burners, knobs and the open oven door.`;
};
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { n, cols } = read(v);
  const { x0: X0, x1: X1, y0: Y0, y1: Y1, z0: Z0 } = v;
  const H = Z0 + v.h, cx = (X0 + X1) / 2, W = X1 - X0;
  const yF = Y0 + 75;                      // front face of door and control panel
  const yR = Y1 - 22;                      // rear skin
  const zb = Z0 + LEG;                     // body bottom
  const zDeck = H - 92;                    // burner deck
  const yLedge = Y0 + 125;                 // back of the landing ledge
  const yFlue = Y1 - 130;                  // front of the flue riser
  const SIDE = 16;
  const soft = level >= 2 ? 2 : 1;         // edge steps on the flat panels

  /* ---------------------------------------------------------------- legs */
  const leg = mesh.part('legs', C.leg), foot = mesh.part('adjustable feet', C.trim);
  for (const x of [X0 + 48, X1 - 48]) for (const y of [yF + 55, Y1 - 70]) {
    leg.box(x - 34, y - 34, zb - 10, x + 34, y + 34, zb);
    leg.cyl([x, y, Z0 + 46], [x, y, zb - 9], 23, 23, seg(12));
    foot.cyl([x, y, Z0 + 22], [x, y, Z0 + 47], 15, 15, seg(8));
    foot.cyl([x, y, Z0], [x, y, Z0 + 23], 21, 25, seg(12), 4, 1);
  }

  /* ---------------------------------------------------------------- cabinet */
  const sides = mesh.part('side panels', C.steel);
  for (const [a, b] of [[X0, X0 + SIDE], [X1 - SIDE, X1]]) sides.rbox(a, yF, zb, b, yR, zDeck, 5, soft);
  mesh.part('body', C.trim).box(X0 + SIDE - 1, yF + 40, zb + 4, X1 - SIDE + 1, yR - 6, zDeck - 3);
  mesh.part('rear panel', C.trim).rbox(X0 + SIDE, yR - 8, zb + 8, X1 - SIDE, yR, zDeck - 4, 2, 1);
  mesh.part('lower front rail', C.steel).rbox(X0 + SIDE + 1, yF + 3, zb, X1 - SIDE - 1, yF + 42, zb + 52, 5, soft);

  /* ---------------------------------------------------------------- oven door */
  const dx0 = X0 + SIDE + 4, dx1 = X1 - SIDE - 4, dz0 = zb + 58, dz1 = H - 282;
  mesh.part('oven door', C.door).rbox(dx0, yF, dz0, dx1, yF + 38, dz1, 8, soft);
  mesh.part('door raised field', C.field).rbox(dx0 + 42, yF - 5, dz0 + 42, dx1 - 42, yF + 4, dz1 - 82, 4, soft);
  const hz = dz1 - 38, hy = Y0 + 36, hx0 = dx0 + 40, hx1 = dx1 - 40;
  const handle = mesh.part('oven door handle', C.ledge), posts = mesh.part('handle posts', C.trim);
  handle.cyl([hx0, hy, hz], [hx1, hy, hz], 13, 13, seg(14), 4, seg(2));
  for (const x of [hx0 + 26, hx1 - 26]) {
    posts.cyl([x, hy, hz], [x, yF + 1, hz], 9, 9, seg(10));
    posts.cyl([x, yF - 6, hz], [x, yF + 1, hz], 17, 17, seg(12));
  }
  const hinge = mesh.part('door hinges', C.dark);
  for (const x of [dx0 + 55, dx1 - 55]) hinge.cyl([x - 28, yF + 6, dz0 - 3], [x + 28, yF + 6, dz0 - 3], 6, 6, seg(8), 1.5, 1);

  /* ---------------------------------------------------------------- control panel and knobs */
  const pz0 = H - 274, pz1 = H - 142;
  mesh.part('control panel', C.steel).rbox(X0 + SIDE - 1, yF, pz0, X1 - SIDE + 1, yF + 45, pz1, 7, soft);
  const kz = (pz0 + pz1) / 2 - 6;
  const slots = n + 1, pitch = (W - 2 * SIDE - 30) / slots, kr = Math.min(27, pitch * 0.3);
  const bez = mesh.part('knob bezels', C.trim), knobs = mesh.part('burner knobs', C.knob), marks = mesh.part('knob markers', C.mark), thermo = mesh.part('thermostat knob', C.knob), dial = mesh.part('thermostat dial', C.mark);
  const knobX = [];
  for (let i = 0; i < slots; i++) {
    const x = X0 + SIDE + 15 + pitch * (i + 0.5), oven = i === n;   // the thermostat sits at the right end
    knobX.push(x);
    if (oven) dial.cyl([x, yF - 4, kz], [x, yF + 1, kz], kr + 11, kr + 11, seg(20), 1.5, 1);
    else bez.cyl([x, yF - 5, kz], [x, yF + 1, kz], kr + 4, kr + 6, seg(14));
    const k = oven ? thermo : knobs, r = oven ? kr + 1 : kr;
    k.cyl([x, yF - 24, kz], [x, yF - 3, kz], r - 3, r, seg(14), 3, 1);
    k.rbox(x - 7, yF - 42, kz - r + 4, x + 7, yF - 22, kz + r - 4, 5, 1);      // grip bar
    marks.box(x - 2, yF - 43.5, kz + r * 0.25, x + 2, yF - 41, kz + r - 7);
    if (level >= 2) marks.rbox(x - 2, yF - 1.5, kz + r + 14, x + 2, yF + 1, kz + r + 22, 0.8, 1);
  }

  /* ---------------------------------------------------------------- crumb tray and landing ledge */
  mesh.part('crumb tray front', C.door).rbox(X0 + SIDE + 8, yF - 4, H - 137, X1 - SIDE - 8, yF + 30, H - 89, 5, soft);
  mesh.part('crumb tray pull', C.ledge).rbox(cx - W * 0.17, yF - 24, H - 108, cx + W * 0.17, yF - 2, H - 99, 3.5, soft);
  mesh.part('ledge support', C.trim).box(X0 + SIDE - 1, yF + 28, H - 142, X1 - SIDE + 1, yLedge - 4, H - 80);
  // rounded nose: profile in (y, z), swept along x
  const lz1 = H - 24, lz0 = H - 82, R = 28, prof = [[yLedge, lz0]];
  const ns = seg(7);
  for (let i = 0; i <= ns; i++) { const a = -Math.PI / 2 - (i / ns) * Math.PI / 2; prof.push([Y0 + R + R * Math.cos(a), lz0 + R + R * Math.sin(a)]); }
  for (let i = 0; i <= ns; i++) { const a = Math.PI - (i / ns) * Math.PI / 2; prof.push([Y0 + R + R * Math.cos(a), lz1 - R + R * Math.sin(a)]); }
  prof.push([yLedge, lz1]);
  mesh.part('landing ledge', C.ledge).extrude(prof, 'x', X0, X1);

  /* ---------------------------------------------------------------- top: deck and side rails */
  mesh.part('burner deck', C.deck).box(X0 + SIDE - 1, yLedge - 6, zDeck - 6, X1 - SIDE + 1, yFlue + 4, zDeck);
  const rails = mesh.part('top side rails', C.steel);
  for (const [a, b] of [[X0, X0 + SIDE - 2], [X1 - SIDE + 2, X1]]) rails.rbox(a, yLedge - 1, zDeck - 1, b, yFlue, H - 24, 5, soft);

  /* ---------------------------------------------------------------- burners and grates */
  const ax0 = X0 + SIDE - 1, ax1 = X1 - SIDE + 1, ay0 = yLedge + 1, ay1 = yFlue - 2;
  const gw = (ax1 - ax0) / cols, gd = (ay1 - ay0) / 2;
  const base = mesh.part('burner bases', C.burner), head = mesh.part('burner heads', C.burner), ports = mesh.part('flame ports', C.port);
  const caps = mesh.part('burner caps', C.cap), tubes = mesh.part('mixing tubes', C.burner), grate = mesh.part('grates', C.iron), fing = mesh.part('grate fingers', C.iron);
  const pilot = mesh.part('pilot tips', C.brass);
  const br = Math.min(66, Math.min(gw, gd) * 0.25);

  // a cast bar from a to b (xy) with chamfered top edges
  const bar = (part, a, b, wa, wb, z0, z1) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), px = -(b[1] - a[1]) / L, py = (b[0] - a[0]) / L, c = 3;
    part.loft([[a, wa], [b, wb]].map(([p, w]) => [[-w / 2, z0], [w / 2, z0], [w / 2, z1 - c], [w / 2 - c, z1], [-w / 2 + c, z1], [-w / 2, z1 - c]].map(([o, z]) => [p[0] + px * o, p[1] + py * o, z])));
  };
  const centers = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < 2; r++) {
    const gx0 = ax0 + c * gw + 2, gx1 = ax0 + (c + 1) * gw - 2, gy0 = ay0 + r * gd + 2, gy1 = ay0 + (r + 1) * gd - 2;
    const mx = (gx0 + gx1) / 2, my = (gy0 + gy1) / 2;
    centers.push({ mx, my, gx0, gx1, gy0, gy1 });
    // burner
    base.revolve([[zDeck - 1, br * 0.62], [zDeck + 8, br * 0.58], [zDeck + 24, br * 0.45]], mx, my, seg(10));
    head.revolve([[zDeck + 22, br * 0.55], [zDeck + 28, br * 0.95], [zDeck + 38, br], [zDeck + 42, br * 0.9], [zDeck + 43, br * 0.6]], mx, my, seg(14));
    const np = seg(8);
    for (let i = 0; i < np; i++) {
      const t = (2 * Math.PI * (i + 0.5)) / np, u = [Math.cos(t), Math.sin(t)];
      const at = (k, o) => [mx + u[0] * br * k - u[1] * o, my + u[1] * br * k + u[0] * o];
      ports.loft([zDeck + 40, zDeck + 44.5].map((z) => [at(0.64, -3), at(0.9, -4.5), at(0.9, 4.5), at(0.64, 3)].map(([x, y]) => [x, y, z])), { caps: true });
    }
    caps.revolve([[zDeck + 42, br * 0.56], [zDeck + 48, br * 0.52], [zDeck + 53, br * 0.36], [zDeck + 55, br * 0.12]], mx, my, seg(12));
    // mixing tube toward the front; the rear burner's runs beside the front burner
    if (r === 0) tubes.cyl([mx, gy0 - 8, zDeck + 14], [mx, my - br * 0.4, zDeck + 18], 17, 13, seg(10));
    else tubes.sweep([[mx - br * 0.4, my, zDeck + 10], [mx - br - 12, my - br * 0.5, zDeck + 10], [mx - br - 16, my - br - 14, zDeck + 10], [mx - br - 16, ay0 - 5, zDeck + 10]], 11, seg(8));

    // grate: square rim, four straight and four diagonal fingers, four feet
    const t = 15, zr0 = H - 30;
    bar(grate, [gx0, gy0 + t / 2], [gx1, gy0 + t / 2], t, t, zr0, H - 4);
    bar(grate, [gx0, gy1 - t / 2], [gx1, gy1 - t / 2], t, t, zr0, H - 4);
    bar(grate, [gx0 + t / 2, gy0 + t - 1], [gx0 + t / 2, gy1 - t + 1], t, t, zr0 + 1, H - 5);
    bar(grate, [gx1 - t / 2, gy0 + t - 1], [gx1 - t / 2, gy1 - t + 1], t, t, zr0 + 1, H - 5);
    for (const x of [gx0 + 1, gx1 - t + 1]) for (const y of [gy0 + 1, gy1 - t + 1]) grate.box(x, y, zDeck - 1, x + t - 2, y + t - 2, zr0 + 2);
    const inner = br * 0.34;
    for (const [from, u] of [[[gx0 + t - 3, my], [1, 0]], [[gx1 - t + 3, my], [-1, 0]], [[mx, gy0 + t - 3], [0, 1]], [[mx, gy1 - t + 3], [0, -1]]]) bar(fing, from, [mx - u[0] * inner, my - u[1] * inner], 15, 10, H - 19, H);
    for (const [x, y] of [[gx0 + t - 4, gy0 + t - 4], [gx1 - t + 4, gy0 + t - 4], [gx1 - t + 4, gy1 - t + 4], [gx0 + t - 4, gy1 - t + 4]]) {
      const L = Math.hypot(x - mx, y - my), k = (br * 0.78) / L;
      bar(fing, [x, y], [mx + (x - mx) * k, my + (y - my) * k], 14, 9, H - 20, H - 1);
    }
  }
  for (let c = 0; c < cols; c++) {
    const x = ax0 + (c + 0.5) * gw + br * 0.9, y = ay0 + gd;
    pilot.cyl([x, y, zDeck - 1], [x, y, zDeck + 34], 5, 5, seg(6));
    pilot.cyl([x, y, zDeck + 32], [x, y, zDeck + 42], 8, 6, seg(6));
  }

  /* ---------------------------------------------------------------- flue riser, flush with the grates */
  mesh.part('flue riser', C.steel).rbox(X0, yFlue, zDeck - 1, X1, Y1 - 8, H - 22, 6, soft);
  const fx0 = X0 + 20, fx1 = X1 - 20, fy0 = yFlue + 14, fy1 = Y1 - 22;
  mesh.part('flue opening', C.port).box(fx0, fy0, H - 23, fx1, fy1, H - 20);
  const cover = mesh.part('flue cover frame', C.ledge);
  cover.rbox(X0 + 4, yFlue + 2, H - 23, X1 - 4, fy0 + 2, H - 2, 4, soft);
  cover.rbox(X0 + 4, fy1 - 2, H - 23, X1 - 4, Y1 - 10, H - 2, 4, soft);
  for (const [a, b] of [[X0 + 4, fx0 + 2], [fx1 - 2, X1 - 4]]) cover.rbox(a, fy0, H - 22, b, fy1, H - 3, 4, 1);
  const slat = mesh.part('flue slats', C.trim), ns2 = Math.round((fx1 - fx0) / 52);
  for (let i = 1; i < ns2; i++) { const x = fx0 + ((fx1 - fx0) * i) / ns2; bar(slat, [x, fy0], [x, fy1], 12, 12, H - 22, H - 5); }

  /* ---------------------------------------------------------------- gas inlet at the back */
  const gx = X1 - 90, gz = zb + 90;
  const gas = mesh.part('gas inlet', C.brass);
  gas.cyl([gx, yR - 2, gz], [gx, Y1, gz], 13, 13, seg(12), 1, 1);
  gas.cyl([gx, yR - 1, gz], [gx, yR + 11, gz], 20, 20, 6);   // hex union: six flats at every detail level

  /* ---------------------------------------------------------------- plan */
  plan.rect(X0, Y0, X1, Y1);
  plan.line(X0, yLedge, X1, yLedge);
  plan.line(X0, yFlue, X1, yFlue);
  plan.line(X0, yF, X1, yF, 'EQUIP-HIDDEN');
  plan.rect(fx0, fy0, fx1, fy1, 'EQUIP-DETAIL');
  for (let i = 1; i < ns2; i++) { const x = fx0 + ((fx1 - fx0) * i) / ns2; plan.line(x, fy0, x, fy1, 'EQUIP-DETAIL'); }
  for (const { mx, my, gx0, gx1, gy0, gy1 } of centers) {
    plan.rrect(gx0, gy0, gx1, gy1, 8, 'EQUIP-DETAIL');
    plan.circle(mx, my, br);
    plan.circle(mx, my, br * 0.55, 'EQUIP-DETAIL');
    plan.line(gx0, my, mx - br, my, 'EQUIP-DETAIL'); plan.line(mx + br, my, gx1, my, 'EQUIP-DETAIL');
    plan.line(mx, gy0, mx, my - br, 'EQUIP-DETAIL'); plan.line(mx, my + br, mx, gy1, 'EQUIP-DETAIL');
  }
  for (const x of knobX) plan.rect(x - kr, yF - 42, x + kr, yF - 18, 'EQUIP-HIDDEN');   // knobs under the ledge
  plan.line(hx0, hy, hx1, hy, 'EQUIP-HIDDEN');
  const open = Math.round(dz1 - dz0);
  plan.rect(dx0, Y0 - open, dx1, Y0, 'EQUIP-HIDDEN');
  plan.line(hx0, Y0 - open + 38, hx1, Y0 - open + 38, 'EQUIP-HIDDEN');

  const r1 = (a) => Math.round(a * 10) / 10;
  const clearances = [
    { name: 'oven door', x: r1(dx0), y: r1(Y0 - open), z: Z0, w: r1(dx1 - dx0), d: open, h: v.h },
    { name: 'service', x: X0, y: r1(Y0 - 914.4), z: Z0, w: r1(W), d: 914.4, h: 2032 },
  ];
  const word = Object.keys(WORDS).find((k) => WORDS[k] === n) || String(n);
  return finish(v, { mesh, plan, clearances, description: `${word[0].toUpperCase()}${word.slice(1)} open gas burners with cast iron grates over a standard oven with a drop-down door; front knobs, landing ledge, rear flue and adjustable legs.` });
}
