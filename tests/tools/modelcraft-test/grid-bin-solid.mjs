#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * grid-bin-solid.mjs — known answers for Grid bin and baseplate (0.13 MW.102; grid-bin-solid.js).
 *   node tools/modelcraft-test/grid-bin-solid.mjs      on its own
 *   run({ok, close, section, APP})                      from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const B = await imp('grid-bin-solid.js'), PS = await imp('print-solid.js'), S = await imp('solids.js');
  const MF = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  const cut = (keep, cutters) => PS.booleanTris(MF, [keep], [cutters], 'subtract');
  const join = (list) => PS.booleanTris(MF, list, [], 'union');
  const L = { cut, join };
  section('Grid bin and baseplate (0.13 MW.102)');
  const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
  const check = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    let bad = 0;
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    return { bad, vol: B.volume(tris) };
  };
  const throws = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
  const fit = B.cleanFit();
  const G = B.GRID;

  // the table and the rings
  ok(close(B.FOOT_HEIGHT, 4.75) && close(B.SOCKET_HEIGHT, 4.65) && close(B.LIP_HEIGHT, 4.4), 'foot 4.75, socket 4.65, lip 4.4 high');
  const lv = B.footLevels(fit);
  ok(lv.length === 4 && close(lv[0][1] * 2, 35.6) && close(lv[1][1] * 2, 37.2) && close(lv[2][1] * 2, 37.2) && close(lv[3][1] * 2, 41.5), 'foot: 35.6 at the bottom, 37.2 along the straight part, 41.5 at the top');
  ok(close(lv[0][2], 0.8) && close(lv[1][2], 1.6) && close(lv[3][2], 3.75) && close(lv[1][0], 0.8) && close(lv[2][0], 2.6) && close(lv[3][0], 4.75), 'foot: corner radius 0.8, 1.6, 3.75 and levels 0, 0.8, 2.6, 4.75');
  const sl = B.socketLevels();
  ok(close(sl[0][1] * 2, 36.3) && close(sl[1][1] * 2, 37.7) && close(sl[3][1] * 2, 42) && close(sl[3][2], 4) && close(sl[3][0], 4.65), 'socket: 36.3 at the bottom, 37.7 straight, 42 across at the top (radius 4), 4.65 high');
  const n0 = B.footRing(0, fit)[1].length;
  ok([0, 1, 2, 3].every((k) => B.footRing(k, fit)[1].length === n0 && B.socketRing(k)[1].length === n0), 'the same number of points (' + n0 + ') at every level of foot and socket');
  const f2 = B.cleanFit({ clearance: 9, magnetD: 'x', screwH: -3 });
  ok(f2.clearance === 1 && f2.magnetD === 6.5 && f2.screwH === 1, 'cleanFit clamps and falls back');
  // fit worked out from the two profiles
  const cs = B.fitClearances(fit, 'socket');
  const csMin = Math.min(...cs.map((x) => x.c));
  ok(csMin >= 0.25 - 1e-9 && cs.filter((x) => x.h >= 0.1).every((x) => close(x.c, 0.25, 1e-9)), 'bin in socket: clearance ' + csMin.toFixed(4) + ' at every level (0.25 from 0.1 up, 0.35 at the very bottom edge, never negative)');
  const cl = B.fitClearances(fit, 'lip');
  ok(Math.min(...cl.map((x) => x.c)) >= 0 && Math.min(...cl.filter((x) => x.q <= 3.9).map((x) => x.c)) >= 0.25 - 1e-9, 'bin on lip: clearance at least 0.25 up to 3.9 above the rim base, never negative (smallest ' + Math.min(...cl.map((x) => x.c)).toFixed(3) + ' at the thin top edge)');

  // bins
  const bin = (o) => B.binSolid({ ...L, ...o });
  const cases = {
    '1x1x3 lip': { u: 1, v: 1, n: 3 },
    '2x1x3 two compartments, magnets': { u: 2, v: 1, n: 3, nx: 2, holes: 'magnet' },
    '2x1x3 scoop and shelf': { u: 2, v: 1, n: 3, nx: 2, scoop: true, shelf: true },
    '3x2x4 2x2 compartments, both holes, scoop, shelf': { u: 3, v: 2, n: 4, nx: 2, ny: 2, holes: 'both', scoop: true, shelf: true },
    '1x1x2 no lip': { u: 1, v: 1, n: 2, lip: false },
    '1x1x3 screw holes': { u: 1, v: 1, n: 3, holes: 'screw' },
    'open 2x2, 30 high': { kind: 'open', u: 2, v: 2, height: 30 },
    'open 1x1 with magnets': { kind: 'open', u: 1, v: 1, height: 25, holes: 'magnet' },
  };
  const res = {};
  for (const [name, o] of Object.entries(cases)) {
    const r = bin(o); res[name] = r;
    const c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0 && close(c.vol / 1000, r.stats.volume, 1e-6), 'bin ' + name + ': one closed skin, outward, volume ' + r.stats.volume.toFixed(2) + ' cm³');
    ok(r.tris.length <= B.MAX_TRIS && r.stats.triangles === r.tris.length && close(r.stats.lo[2], 0, 1e-4), 'bin ' + name + ': ' + r.tris.length + ' triangles within the limit, bottom on z = 0');
  }
  let st = res['1x1x3 lip'].stats;
  ok(close(st.width, 41.5, 0.05) && close(st.depth, 41.5, 0.05) && close(st.height, 25.4, 0.05), '1 × 1 × 3 with lip: 41.5 × 41.5 × 25.4 (' + st.size.map((v) => v.toFixed(3)).join(' × ') + ')');
  st = res['2x1x3 two compartments, magnets'].stats;
  ok(close(st.width, 83.5, 0.05) && close(st.depth, 41.5, 0.05), '2 × 1: 83.5 × 41.5 outside');
  ok(res['1x1x3 lip'].stats.volume > 0 && res['1x1x3 lip'].stats.volume < 41.5 * 41.5 * 25.4 / 1000 * 0.5, 'a hollow bin is under half of its block');
  // holes: magnet hole of 6.5 at 13 from the centre, 2.4 deep
  const hv = res['2x1x3 two compartments, magnets'].tris.flat().filter((p) => close(p[2], 2.4, 1e-3));
  const near = (cx, cy) => hv.filter((p) => close(Math.hypot(p[0] - cx, p[1] - cy), 3.25, 0.02)).length;
  ok([-1, 1].every((ux) => [-1, 1].every((sx) => [-1, 1].every((sy) => near(ux * 21 + sx * 13, sy * 13) >= 20))), 'two feet, eight magnet holes of 6.5 at 13 from each unit centre, top at 2.4');
  ok(res['2x1x3 two compartments, magnets'].stats.holes === 8 && res['3x2x4 2x2 compartments, both holes, scoop, shelf'].stats.holes === 24, 'hole counts 8 and 24');
  // feet: below the body there are U x V feet; the bottom at z = 0 has U x V x (square of 35.6)
  const bot = res['1x1x3 lip'].tris.flat().filter((p) => close(p[2], 0, 1e-4));
  ok(close(Math.max(...bot.map((p) => p[0])) - Math.min(...bot.map((p) => p[0])), 35.6, 0.01), 'the bottom is 35.6 across');
  // scoop and shelf add material, open box has no lip
  ok(res['2x1x3 scoop and shelf'].stats.volume > bin({ u: 2, v: 1, n: 3, nx: 2 }).stats.volume + 1, 'scoop and shelf add material');
  ok(close(res['open 2x2, 30 high'].stats.height, 30, 0.01) && close(res['open 2x2, 30 high'].stats.width, 83.5, 0.05), 'open box 2 × 2: 83.5 wide, 30 high, no lip');
  ok(close(res['1x1x2 no lip'].stats.height, 14, 0.01), 'no lip: a flat rim at 14');
  // a second bin set on the first: the upper foot 0.1 above the rim base is clear of the lower bin (lip, walls, floor)
  const low = bin({ u: 1, v: 1, n: 2 }).tris;
  const upperAt = (dz) => low.map((t) => t.map((q) => [q[0], q[1], q[2] + dz]));
  const ov = (dz) => { const up = upperAt(dz), un = join([low, up]); return B.volume(low) + B.volume(up) - B.volume(un); };
  ok(Math.abs(ov(14 + G.stackSeat)) < 0.01, 'bin on bin: the upper bin stands on the lip with no overlap (' + ov(14 + G.stackSeat).toFixed(4) + ' mm³)');
  ok(ov(13.5) > 5, 'and 0.6 lower the feet do cut into the lip (the test can see an overlap)');
  // clearance typed over
  const w4 = bin({ u: 1, v: 1, n: 3, fit: { clearance: 0.4 } }).stats;
  ok(close(w4.width, 41.2, 0.05), 'clearance 0.4: 41.2 wide');
  // refusals
  ok(throws(() => bin({ u: 1, v: 1, n: 3, wall: 0.3 }), 'wall'), 'wall under 0.4 refused');
  ok(throws(() => bin({ u: 1, v: 1, n: 3, nx: 12 }), 'compartment'), 'compartments thinner than twice the wall refused');
  ok(throws(() => bin({ u: 1, v: 1, n: 1, scoop: true }), 'height'), 'under 2 units with a lip and a scoop refused');
  ok(throws(() => bin({ u: 1, v: 1, n: 3, floor: 6, holes: 'screw' }), 'holes'), 'holes under 0.6 of material refused');
  ok(throws(() => bin({ u: 9, v: 1, n: 3 }), 'units'), 'a bin of 9 units refused');
  ok(throws(() => B.binSolid({ u: 1, v: 1, n: 3 }), 'cut'), 'no solid library: said in words');
  // the largest the window offers
  const big = bin({ u: B.MAX_BIN_UNITS, v: B.MAX_BIN_UNITS, n: 6, nx: 4, ny: 4, holes: 'both', scoop: true, shelf: true });
  ok(big.tris.length <= B.MAX_TRIS && check(big.tris).bad === 0, 'the largest bin offered (' + B.MAX_BIN_UNITS + ' × ' + B.MAX_BIN_UNITS + ', all options): ' + big.tris.length + ' triangles, closed');

  // compartments drawn from above (MW.679)
  const even = B.evenLayout(6, 4);
  ok(B.layoutRects(even).length === 24, 'an even 6 × 4 grid is 24 single compartments');
  const slotRow = B.joinCells(even, [0, 0], [5, 0]);
  ok(B.layoutRects(slotRow).length === 19 && slotRow.cells[0].every((v) => v === 0), 'the back row joined: one long compartment and 18 single ones');
  const grid43 = B.joinCells(B.evenLayout(4, 3), [3, 0], [0, 0]);
  ok(B.layoutRects(grid43).length === 9, '4 × 3 with the back row joined: one long compartment and eight cups');
  ok(B.layoutRects(B.splitCell(slotRow, [3, 0])).length === 24, 'a split gives the single cells back');
  const grown = B.joinCells(B.joinCells(even, [1, 1], [2, 2]), [2, 2], [3, 2]);
  const gr = B.layoutRects(grown).find((q) => q.c1 > q.c0);
  ok(gr.c0 === 1 && gr.c1 === 3 && gr.r0 === 1 && gr.r1 === 2 && B.layoutRects(grown).length === 19, 'a drag that cuts into a joined compartment takes all of it: still a rectangle');
  ok(B.layoutRects(B.resizeLayout(slotRow, 3, 2)).length === 4 && B.layoutRects(B.resizeLayout(slotRow, 8, 4)).length === 27 && slotRow.cols === 6, 'a smaller or larger grid keeps the compartments, cut off at the edge');
  const ell = { cols: 2, rows: 2, cells: [[0, 0], [0, 1]] };
  ok(throws(() => B.layoutRects(ell), 'shape') && throws(() => bin({ u: 2, v: 2, n: 3, layout: ell }), 'shape'), 'an L-shaped compartment is refused');
  ok(throws(() => B.layoutRects({ cols: 3, rows: 1, cells: [[0, 1, 0]] }), 'shape') && throws(() => B.layoutRects({ cols: 2, rows: 2, cells: [[0, 1]] }), 'shape') && throws(() => B.evenLayout(13, 1), 'units'), 'a broken compartment, a short table and 13 cells are refused');
  // is a point inside the material: crossings of a ray along +x
  const solidAt = (tris, p) => {
    let hits = 0;
    for (const [a, b, c] of tris) {
      const d = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      if (Math.abs(d) < 1e-12) continue;
      const v = ((p[1] - a[1]) * (c[2] - a[2]) - (p[2] - a[2]) * (c[1] - a[1])) / d, w = ((b[1] - a[1]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[1] - a[1])) / d;
      if (v >= 0 && w >= 0 && v + w <= 1 && a[0] + v * (b[0] - a[0]) + w * (c[0] - a[0]) > p[0]) hits++;
    }
    return hits % 2 === 1;
  };
  // the floors of the compartments: separate patches of triangles at the floor's height
  const floors = (tris, z) => {
    const par = new Map(), find = (k) => { while (par.get(k) !== k) k = par.get(k); return k; };
    for (const t of tris) {
      if (!t.every((q) => close(q[2], z, 1e-4))) continue;
      const ks = t.map(key);
      for (const k of ks) if (!par.has(k)) par.set(k, k);
      par.set(find(ks[1]), find(ks[0])); par.set(find(ks[2]), find(ks[0]));
    }
    return new Set([...par.keys()].map(find)).size;
  };
  for (const [name, layout, n] of [['6 × 4', slotRow, 19], ['4 × 3', grid43, 9]]) {
    const r = bin({ u: 3, v: 2, n: 3, layout }), c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0 && r.stats.compartments === n && floors(r.tris, 7) === n, 'bin 3 × 2 drawn ' + name + ': one closed skin, ' + n + ' compartment floors (' + floors(r.tris, 7) + '), ' + r.tris.length + ' triangles');
    const W = 125.5, D = 83.5, sw = (W - 2.4 - (layout.cols - 1) * 1.2) / layout.cols, sd = (D - 2.4 - (layout.rows - 1) * 1.2) / layout.rows;
    const divX = (i) => -W / 2 + 1.2 + i * sw + (i - 1) * 1.2 + 0.6, mid = (j) => D / 2 - 1.2 - j * (sd + 1.2) - sd / 2;
    let across = 0, back = 0;
    for (let i = 1; i < layout.cols; i++) { if (solidAt(r.tris, [divX(i), mid(1) + 0.013, 12.017])) across++; if (solidAt(r.tris, [divX(i), mid(0) + 0.013, 12.017])) back++; }
    ok(across === layout.cols - 1 && back === 0, name + ': ' + across + ' dividers across the second row, none in the long back compartment');
  }
  const single = bin({ u: 3, v: 2, n: 3, layout: B.evenLayout(3, 2), scoop: false }), evenBin = bin({ u: 3, v: 2, n: 3, nx: 3, ny: 2 });
  ok(close(single.stats.volume, evenBin.stats.volume, 1e-6), 'every cell single is the even layout (' + single.stats.volume.toFixed(3) + ' cm³)');
  const tray = bin({ kind: 'open', u: 3, v: 2, height: 30, layout: slotRow }), tc = check(tray.tris);
  ok(tc.bad === 0 && tc.vol > 0 && tray.stats.compartments === 19 && !tray.stats.lipOn && close(tray.stats.height, 30, 0.01) && floors(tray.tris, 7) === 19, 'open tray with the same layout: closed, 30 high, no lip, 19 compartment floors');
  ok(throws(() => bin({ kind: 'open', u: 3, v: 2, height: 30, nx: 2 }), 'compartment'), 'an open box without a drawn layout still has no dividers');
  const full = bin({ u: 3, v: 2, n: 4, layout: slotRow, scoop: true, label: 'shelf' });
  ok(check(full.tris).bad === 0 && full.stats.volume > bin({ u: 3, v: 2, n: 4, layout: slotRow }).stats.volume + 5, 'scoop and shelf in every compartment: closed, more material');
  const slots = bin({ u: 3, v: 2, n: 4, layout: grid43, label: 'slot-front' }), ss = slots.stats.slot;
  ok(check(slots.tris).bad === 0 && ss.at.length === 9 && ss.sizes.length === 9 && ss.sizes[0][0] > ss.sizes[1][0] * 3, 'slots in a drawn layout: one in each of 9 compartments, the long one wider (' + ss.sizes[0][0].toFixed(1) + ' against ' + ss.sizes[1][0].toFixed(1) + ')');
  const most = bin({ u: 8, v: 8, n: 6, layout: B.evenLayout(12, 12), scoop: true, label: 'shelf', holes: 'both' });
  ok(most.tris.length <= B.MAX_TRIS && check(most.tris).bad === 0, 'the fullest drawing on the largest bin (144 compartments, scoops, shelves, holes): ' + most.tris.length + ' triangles, closed');

  // height 3 with a lip and dividers: the divider tops once ended on the lip's starting plane and left slivers
  const thin = (tris) => tris.reduce((k, t) => k + (new Set(t.map((q) => q.map((x) => Math.round(x * 1e3)).join(','))).size < 3 ? 1 : 0), 0);
  for (const label of ['none', 'shelf', 'slot-front']) {
    const r = bin({ u: 3, v: 2, n: 3, label, layout: grid43 }), e = bin({ u: 3, v: 2, n: 3, label, nx: 4, ny: 3 });
    ok(thin(r.tris) === 0 && thin(e.tris) === 0, 'height 3, ' + label + ': no triangle thinner than 0.001 mm, drawn or even');
  }

  // label slot and label plates
  const SF = await imp('strokefont.js'), T3 = await imp('text3d.js');
  const font = {
    strokes: (t, h) => SF.textStrokes(t, { h }),
    solid: (t, h, weight) => {
      const cs = T3.textOutlines(MF, t, { height: h, weight }), man = MF.Manifold.extrude(cs, 1), g = man.getMesh(), out = [];
      const P = (i) => [0, 1, 2].map((k) => Math.round(g.vertProperties[i * g.numProp + k] * 1e5) / 1e5);
      for (let i = 0; i < g.triVerts.length; i += 3) out.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]);
      cs.delete(); man.delete(); return out;
    },
  };
  ok(JSON.stringify(B.labelWords('M3, M4, M5')) === '[["M3"],["M4"],["M5"]]' && JSON.stringify(B.labelWords('M3 screws|1,5 mm;x')) === '[["M3 screws","1,5 mm"],["x"]]' && JSON.stringify(B.labelWords('  ')) === '[[]]', 'label names: commas and ; part them, a decimal comma stays, | is a second line, nothing gives one blank');
  ok(throws(() => B.labelWords('a|b|c'), 'labels') && throws(() => B.labelWords('a;'.repeat(25)), 'labels'), 'three lines or 25 labels refused');
  const shifted = (t, dx, dy, dz) => t.map((q) => q.map((p) => [p[0] + dx, p[1] + dy, p[2] + dz]));
  const shared = (a, b) => B.volume(a) + B.volume(b) - B.volume(join([a, b]));
  for (const [name, o] of Object.entries({ '2x1x3 front': { u: 2, v: 1, n: 3, label: 'slot-front' }, '1x1x2 back, no lip': { u: 1, v: 1, n: 2, lip: false, label: 'slot-back' }, '3x2x4 2x2 compartments, scoop': { u: 3, v: 2, n: 4, nx: 2, ny: 2, scoop: true, label: 'slot-front' } })) {
    const r = bin(o), s = r.stats.slot, c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0 && s && s.at.length === (o.nx || 1), 'slot ' + name + ': closed, ' + (s && s.at.length) + ' slot(s) ' + (s && s.w.toFixed(2) + ' × ' + s.d.toFixed(2)));
    const lab = B.labelSolid({ ...L, slot: s, font, lines: ['M3 screws'], height: 6 });
    const lc = check(lab.tris);
    ok(lc.bad === 0 && close(lab.stats.width, s.w, 1e-4) && close(lab.stats.depth, s.d, 1e-4) && close(lab.stats.height, s.t + G.letterRise, 1e-4), 'label for ' + name + ': closed, plate the size of the slot, letters ' + G.letterRise + ' high (' + lab.stats.height.toFixed(3) + ')');
    const front = s.side === 'front', [cx, wy] = s.at[0];
    const seat = (slide, dx = 0, dz = 0) => shifted(lab.tris, cx + dx, front ? wy + s.gap + slide : wy - s.gap - s.d - slide, s.z + dz);
    ok([0, 3, 7].every((k) => Math.abs(shared(r.tris, seat(k, 0, 0.02))) < 0.01), name + ': the label slides to the wall without touching');
    ok(shared(r.tris, seat(0, s.gap + 0.3)) > 0.05 && shared(r.tris, seat(0, 0, s.gap + 0.3)) > 0.5, name + ': pushed sideways it meets the side wall, lifted it meets the lip');
    ok(s.w <= r.stats.width - (o.lip === false ? 0 : 2 * (21 - G.clearance - B.lipHalf(0, fit))) - 0.39, name + ': the plate is narrow enough to drop through the rim');
  }
  const s21 = bin({ u: 2, v: 1, n: 3, label: 'slot-front' }).stats.slot;
  ok(close(s21.gap, 0.2) && close(bin({ u: 2, v: 1, n: 3, label: 'slot-front', fit: { labelGap: 0.35 } }).stats.slot.gap, 0.35), 'the label clearance is 0.2 and can be typed over');
  const short = B.labelSolid({ ...L, slot: s21, font, lines: ['M3'], height: 6 }), long = B.labelSolid({ ...L, slot: s21, font, lines: ['M3 countersunk screws, long ones'], height: 6 });
  ok(!short.stats.shrunk && close(short.stats.letter, 6) && long.stats.shrunk && long.stats.letter < 6, 'a long name is made smaller (' + long.stats.letter.toFixed(2) + ' mm) and says so');
  ok(long.stats.hi[0] <= s21.w / 2 + 1e-6 && long.stats.lo[0] >= -s21.w / 2 - 1e-6 && check(long.tris).bad === 0, 'and stays on the plate, closed');
  const two = B.labelSolid({ ...L, slot: s21, font, lines: ['M3', 'screws'], height: 6, style: 'cut' });
  ok(check(two.tris).bad === 0 && close(two.stats.height, s21.t, 1e-6) && two.stats.volume * 1000 < s21.w * s21.d * s21.t - 1, 'two cut lines: closed, no taller than the plate, material removed');
  const blank = B.labelSolid({ ...L, slot: s21, font, lines: [] });
  ok(close(blank.stats.volume * 1000, s21.w * s21.d * s21.t, 1e-6), 'a blank label is the plate alone');
  ok(bin({ u: 1, v: 1, n: 3, shelf: true }).stats.volume === bin({ u: 1, v: 1, n: 3, label: 'shelf' }).stats.volume && !bin({ u: 1, v: 1, n: 3 }).stats.slot, 'the old shelf setting makes the same shelf');
  ok(throws(() => bin({ u: 1, v: 1, n: 1, label: 'slot-front' }), 'slot') && throws(() => bin({ u: 1, v: 1, n: 3, ny: 4, label: 'slot-back' }), 'slot'), 'too low or too shallow for a slot: refused in words');

  // label pocket in the outside of the front or back wall (MW.905)
  const pb0 = { u: 2, v: 1, n: 3 }, none = bin(pb0), thinTris = (tris) => tris.reduce((k, t) => k + (new Set(t.map((q) => q.map((x) => Math.round(x * 1e3)).join(','))).size < 3 ? 1 : 0), 0);
  // x, y, z extents and triangle sets to compare
  const sameBox = (a, b) => [0, 1, 2].every((k) => close(a.stats.lo[k], b.stats.lo[k], 1e-6) && close(a.stats.hi[k], b.stats.hi[k], 1e-6));
  for (const side of ['front', 'back']) {
    const r = bin({ ...pb0, label: 'pocket-' + side }), q = r.stats.pocket, c = check(r.tris), sg = side === 'front' ? -1 : 1, face = 20.75;
    ok(c.bad === 0 && c.vol > 0 && thinTris(r.tris) === 0 && r.stats.label === 'pocket-' + side && q.side === side && q.closedTop, 'pocket ' + side + ': one closed skin, no slivers, ' + q.w.toFixed(2) + ' × ' + q.h.toFixed(2) + ' plate');
    ok(sameBox(r, none), 'pocket ' + side + ': the bounding box is that of the bin with no label');
    // section through the middle of the wall: s runs in from the outside face
    const at = (s, z, x = 0.013) => solidAt(r.tris, [x, sg * (face - s), z]);
    ok(!at(0.4, 12.017) && !at(1.6, 12.017) && at(2.6, 12.017) && at(3.3, 12.017) && !at(3.6, 12.017), 'pocket ' + side + ': recess 2.2 deep, 1.2 of wall behind it, pad to 3.4 inside');
    ok(at(0.4, 12.017, q.w / 2) && !at(1.6, 12.017, q.w / 2), 'pocket ' + side + ': the side lip covers the end of the plate, the channel runs behind it');
    // pad beyond the wall (2.2 deep, pocket width + two rails, floor to H − 0.6) less lip opening and channel
    const pw = q.w + 2 * q.gap, hp = 21 - 1.2 - (B.FOOT_HEIGHT + G.pocketBase), pad = 2.2 * (pw + 2 * G.slotRail) * (21 - G.slotBase - 7);
    const hole = (pw - 2 * G.slotOver) * G.slotLip * hp + pw * (G.labelT + q.gap) * hp, got = (r.stats.volume - none.stats.volume) * 1000;
    ok(Math.abs(got - (pad - hole)) < 0.01 * Math.abs(pad - hole), 'pocket ' + side + ': volume changes by pad less pocket (' + got.toFixed(1) + ' against ' + (pad - hole).toFixed(1) + ' mm³)');
    ok(close(q.w, Math.min(83.5 - 2.4 - 8, 80) - 2 * q.gap) && close(q.t, G.labelT), 'pocket ' + side + ': plate width is the pocket less two gaps, ' + G.labelT + ' thick');
    const lab = B.labelSolid({ ...L, pocket: q, font, lines: ['M3 screws'], height: 6 });
    ok(check(lab.tris).bad === 0 && close(lab.stats.width, q.w, 1e-4) && close(lab.stats.depth, q.h, 1e-4) && !lab.stats.shrunk, 'pocket ' + side + ': one closed plate ' + lab.stats.width.toFixed(2) + ' × ' + lab.stats.depth.toFixed(2) + ' with 6 mm letters');
    // stood upright at stats.pocket.at, letters facing out
    const stood = lab.tris.map((t) => t.map(([x, y, z]) => [-sg * x + q.at[0], q.at[1] + sg * (z - q.t / 2), q.at[2] - q.h / 2 + y]));
    ok(B.volume(stood) > 0 && Math.abs(shared(r.tris, stood)) < 1e-3, 'pocket ' + side + ': the plate stood in place does not cut the bin');
    ok(shared(r.tris, shifted(stood, 0, sg * 0.5, 0)) > 1, 'pocket ' + side + ': pulled straight out it meets the lips');
    // a second bin still sits on the lip: nothing differs from 0.6 under the rim up
    const top = (t) => B.volume(cut(t, B.loft([[-1, [[-99, -99], [99, -99], [99, 99], [-99, 99]]], [21 - 0.6 + 1e-4, [[-99, -99], [99, -99], [99, 99], [-99, 99]]]])));
    ok(close(top(r.tris), top(none.tris), 1e-3), 'pocket ' + side + ': the rim and lip are as without a label');
  }
  const four = bin({ u: 2, v: 1, n: 3, layout: B.evenLayout(2, 2), label: 'pocket-front' });
  ok(check(four.tris).bad === 0 && thinTris(four.tris) === 0 && four.stats.compartments === 4 && four.stats.pocket && !four.stats.slot, 'four drawn compartments: still one pocket, closed');
  for (const o of [{ scoop: true }, { floor: 5.35 }, { nx: 4 }, { u: 8, v: 8, n: 6, layout: B.evenLayout(12, 12), scoop: true, holes: 'both' }]) {
    const r = bin({ ...pb0, ...o, label: 'pocket-front' });
    ok(check(r.tris).bad === 0 && thinTris(r.tris) === 0 && r.tris.length <= B.MAX_TRIS, 'pocket with ' + Object.keys(o).join(', ') + ': closed, no slivers');
  }
  const open = bin({ u: 2, v: 1, n: 3, lip: false, label: 'pocket-front' });
  ok(check(open.tris).bad === 0 && !open.stats.pocket.closedTop && !solidAt(open.tris, [0.013, -20.75 + 1.6, 20.9]) && solidAt(bin({ u: 2, v: 1, n: 3, label: 'pocket-front' }).tris, [0.013, -20.75 + 0.4, 20.5]), 'with no lip the pocket is open at the rim; under a lip it is closed at the top');
  const tray2 = bin({ kind: 'open', u: 2, v: 2, height: 30, layout: B.evenLayout(2, 2), label: 'pocket-back' });
  ok(check(tray2.tris).bad === 0 && tray2.stats.pocket, 'an open tray with a drawn layout takes a pocket');
  const why = (o) => { try { bin(o); } catch (e) { return [e.code, e.why, e.min]; } return []; };
  const tooLow = why({ u: 2, v: 1, n: 1, label: 'pocket-front' }), deep = why({ u: 1, v: 1, n: 3, ny: 8, label: 'pocket-back' });
  ok(tooLow[0] === 'pocket' && close(tooLow[2], 13.35), 'a bin 1 unit high is refused, naming the height needed (' + tooLow[2] + ')');
  ok(deep[0] === 'pocket' && deep[1] === 'deep' && close(deep[2], 4.6), 'too shallow compartments at that wall refused (' + deep[2] + ' deep needed)');
  ok(throws(() => B.pocketWords('M3, M4'), 'labels') && B.pocketWords('M3|screws')[0].length === 2 && B.pocketWords('')[0].length === 0, 'the pocket takes one name (two lines with |), "M3, M4" refused');
  // the older choices make the same triangles as before this row
  const hash = (o) => createHash('sha256').update(JSON.stringify(bin(o).tris.map((t) => t.map((p) => p.map((v) => Math.round(v * 1e5)))))).digest('hex').slice(0, 16);
  const before = { shelf: '01ca86046bac4701', 'slot-front': 'e44d01128b364943', 'slot-back': '06fa2b89d3fec4bf' };
  for (const [label, h] of Object.entries(before)) ok(hash({ u: 2, v: 1, n: 3, nx: 2, scoop: true, label }) === h, label + ': the same triangles as before the pocket (' + h + ')');

  // baseplates
  const plate = (o) => B.baseplateSolids({ ...L, ...o });
  const p = plate({ u: 3, v: 2 });
  ok(p.length === 1 && close(p[0].stats.width, 126, 0.01) && close(p[0].stats.depth, 84, 0.01) && close(p[0].stats.height, 4.65, 0.001), 'plain plate 3 × 2: 126 × 84 × 4.65');
  let c = check(p[0].tris);
  ok(c.bad === 0 && c.vol > 0, 'plain plate: closed, ' + p[0].tris.length + ' triangles');
  const pm = plate({ u: 2, v: 2, floor: 3.4, holes: 'magnet' });
  c = check(pm[0].tris);
  ok(c.bad === 0 && close(pm[0].stats.height, 8.05, 0.001), 'plate with floor 3.4 and magnet holes: closed, 8.05 high');
  const pb = plate({ u: 2, v: 2, floor: 3.4, holes: 'both' });
  ok(check(pb[0].tris).bad === 0, 'plate with magnet and screw holes: closed (screw hole through the 3.4 floor)');
  const pg = plate({ u: 2, v: 2, margin: 3 });
  ok(close(pg[0].stats.width, 90, 0.01) && check(pg[0].tris).bad === 0, 'plate with a 3 mm margin: 90 wide, closed');
  // a bin on a plate: every level 0.25, the body's bottom on the plate's top
  ok(close(G.seat, 0.1) && close(B.FOOT_HEIGHT - G.seat, B.SOCKET_HEIGHT), 'the bin seats 0.1 low: its body bottom meets the plate top at 4.65');
  // the solids themselves: the 2 × 1 bin on the 3 × 2 plain plate, shifted 0.1 down: the two do not overlap (union volume = sum)
  const b21 = res['2x1x3 two compartments, magnets'];
  const moved = b21.tris.map((t) => t.map((q) => [q[0] + 42, q[1] + 21, q[2] - G.seat]));
  const un = join([moved, p[0].tris]);
  const overlap = B.volume(moved) + B.volume(p[0].tris) - B.volume(un);
  ok(Math.abs(overlap) < 0.5, 'the 2 × 1 bin seated on the 3 × 2 plate does not cut into it (overlap ' + overlap.toFixed(3) + ' mm³)');
  const raised = b21.tris.map((t) => t.map((q) => [q[0] + 42, q[1] + 21, q[2] + 1]));
  const un2 = join([raised, p[0].tris]);
  ok(Math.abs(B.volume(raised) + B.volume(p[0].tris) - B.volume(un2)) < 0.5, 'and 1 mm higher it is clear of it');
  const tilted = b21.tris.map((t) => t.map((q) => [q[0] + 42.3, q[1] + 21, q[2] - G.seat]));
  const un3 = join([tilted, p[0].tris]);
  ok(B.volume(tilted) + B.volume(p[0].tris) - B.volume(un3) > 5, 'pushed 0.3 sideways the foot does cut into the plate (the test can see an overlap)');
  // the split
  const bed = { w: 150, d: 150 };
  const sp = plate({ u: 5, v: 4, floor: 3.4, holes: 'magnet', bed, tabs: true });
  ok(sp.length === 4 && sp.every((q) => q.stats.pieces === 4), '5 × 4 on a 150 bed: 4 pieces (' + sp.map((q) => q.cells.join('x')).join(', ') + ')');
  ok(sp.every((q) => q.stats.width <= 150 && q.stats.depth <= 150 && check(q.tris).bad === 0), 'each piece fits 150 × 150 and is closed');
  const whole = plate({ u: 5, v: 4, floor: 3.4, holes: 'magnet' });
  ok(whole.length === 1 && close(whole[0].stats.width, 210, 0.01), 'the same plate unsplit: one piece 210 wide (' + whole[0].tris.length + ' triangles)');
  ok(plate({ u: 5, v: 4, floor: 3.4, holes: 'magnet', bed: { w: 220, d: 220 }, tabs: true }).length === 1, '5 × 4 is 210 × 168: it fits a 220 bed whole, one piece');
  const nt = plate({ u: 5, v: 4, floor: 3.4, holes: 'magnet', bed });
  const sum = nt.reduce((a, q) => a + q.stats.volume, 0);
  ok(Math.abs(sum - whole[0].stats.volume) / whole[0].stats.volume < 0.01, 'pieces add up to the unsplit volume within 1 % (' + sum.toFixed(2) + ' against ' + whole[0].stats.volume.toFixed(2) + ' cm³)');
  const sum2 = sp.reduce((a, q) => a + q.stats.volume, 0);
  ok(Math.abs(sum2 - whole[0].stats.volume) / whole[0].stats.volume < 0.01, 'with tabs too (' + sum2.toFixed(2) + ' cm³)');
  // the tab and its socket: the tab stands out past the cut, the neighbour starts at the cut line and has the socket
  const a0 = sp.find((q) => q.index[0] === 0 && q.index[1] === 0), b0 = sp.find((q) => q.index[0] === 1 && q.index[1] === 0);
  ok(close(a0.stats.hi[0] - a0.cells[0] * 42, G.tabDepth, 0.02), 'the first piece carries a tab ' + G.tabDepth + ' out past its cut');
  ok(close(b0.stats.lo[0], a0.cells[0] * 42, 1e-3), 'the neighbour starts at the cut line');
  // the socket is the tab grown by the gap: cut the tab out of the socket piece's block and what is left is the gap all round
  const plain = nt.find((q) => q.index[0] === 1 && q.index[1] === 0), tabbed = b0;
  ok(plain.stats.volume - tabbed.stats.volume > 0.005 && plain.stats.volume - tabbed.stats.volume < 0.2, 'sockets remove ' + ((plain.stats.volume - tabbed.stats.volume) * 1000).toFixed(0) + ' mm³ from the neighbour (the tab and its gap)');
  const tabV = (a0.stats.volume - nt.find((q) => q.index[0] === 0 && q.index[1] === 0).stats.volume) * 1000;
  ok(tabV > 0 && tabV < 200, 'the tabs add ' + tabV.toFixed(0) + ' mm³ to the first piece');
  // pieces by bed
  ok(B.splitCells(5, 0, 0, 220, false).length === 1 && B.splitCells(6, 0, 0, 220, false).length === 2 && B.splitCells(10, 0, 0, 220, false).length === 2, 'split counts: 5 → 1, 6 → 2, 10 → 2 on a 220 bed');
  ok(B.splitCells(5, 0, 0, 100, false).map((x) => x[1]).join() === '2,2,1' || B.splitCells(5, 0, 0, 100, false).length === 3, '5 cells on a 100 bed: 3 pieces');
  ok(throws(() => B.splitCells(3, 0, 0, 30, false), 'bed'), 'a bed under one unit refused in words');
  ok(throws(() => plate({ u: 2, v: 2, bed: { w: 40, d: 40 } }), 'bed'), 'a plate on a 40 mm bed refused');
  ok(throws(() => plate({ u: 2, v: 2, holes: 'magnet' }), 'holes'), 'holes without a floor refused');
  ok(throws(() => plate({ u: 2, v: 2, floor: 2.5, holes: 'magnet' }), 'holes'), 'a magnet hole leaving under 0.6 refused');
  ok(throws(() => plate({ u: 2, v: 2, margin: -1 }), 'margin'), 'a negative margin refused');
  // a plate for a measured drawer
  const d1 = B.drawerFit(370, 290);
  ok(d1.nx === 8 && d1.ny === 6 && close(d1.leftX, 34) && close(d1.leftY, 38) && d1.plates === 1 && d1.restX === 0, 'a 370 x 290 drawer: 8 x 6 units, 34 and 38 left over, one plate');
  const m1 = B.drawerMargins(d1), m2 = B.drawerMargins(d1, 'one');
  ok(m1.l === 17 && m1.r === 17 && m1.f === 19 && m1.b === 19 && m2.l === 0 && m2.r === 34 && m2.f === 0 && m2.b === 38, 'left over shared on each side, or all right and back');
  for (const m of [m1, m2]) { const p = plate({ u: 8, v: 6, margin: m }); ok(close(p[0].stats.width, 370, 0.01) && close(p[0].stats.depth, 290, 0.01) && check(p[0].tris).bad === 0, 'the filled plate is 370 x 290, closed'); }
  const d2 = B.drawerFit(600, 100);
  ok(d2.nx === 12 && d2.wholeX === 14 && close(d2.restX, 96) && d2.plates === 2 && B.drawerMargins(d2).l === 0 && B.drawerMargins(d2).f === 8, '600 wide: 12 units on one plate, 96 mm for a second plate, no margin on that axis');
  const d3 = B.drawerFit(41, 300);
  ok(d3.nx === 0 && d3.ny === 7 && B.drawerFit(0, NaN).nx === 0 && B.drawerFit(42, 42).nx === 1, 'under one unit: nothing fits; 42 is one');
  ok(throws(() => plate({ u: 2, v: 2, margin: 43 }), 'margin'), 'a margin over one unit refused');
  ok(throws(() => B.baseplateSolids({ u: 2, v: 2 }), 'cut'), 'plate without the solid library: said in words');
  ok(throws(() => plate({ u: 13, v: 2 }), 'units'), 'a plate of 13 units refused');
  const bigp = plate({ u: 10, v: 10, floor: 3.4, holes: 'magnet', bed: { w: 220, d: 220 }, tabs: true });
  ok(bigp.every((q) => q.tris.length <= B.MAX_TRIS), 'a 10 × 10 plate split to 220: ' + bigp.length + ' pieces, the largest ' + Math.max(...bigp.map((q) => q.tris.length)) + ' triangles');
  ok(throws(() => plate({ u: B.MAX_PLATE_UNITS, v: B.MAX_PLATE_UNITS, floor: 3.4, holes: 'both' }), 'size'), 'a 12 × 12 unsplit plate with holes is over the triangle limit and said so');
  // pull ridges on the outside of the walls
  section('Grid bin: pull ridges');
  {
  const P = { u: 2, v: 1, n: 3 }, noR = bin(P);
  const extra = (h, out, len) => len * (h * out - out * out / 2) / 1000;
  const zero = bin({ ...P, ridge: { front: 0, back: 0, left: 0, right: 0 } });
  ok(zero.tris.length === noR.tris.length && close(zero.stats.volume, noR.stats.volume, 1e-9) && !zero.stats.ridges, 'every ridge 0: the same triangles (' + noR.tris.length + ') as without');
  const one = bin({ ...P, ridge: { front: 5 } }), rg = one.stats.ridges;
  ok(check(one.tris).bad === 0 && close(one.stats.depth, 44.5, 1e-4) && close(one.stats.width, 83.5, 1e-4) && close(one.stats.lo[1], -23.75, 1e-4) && close(one.stats.hi[1], 20.75, 1e-4), 'front 5: one closed skin, 83.5 wide, 44.5 deep, the ridge on the -y side');
  ok(rg.length === 1 && rg[0].side === 'front' && rg[0].out === 3 && close(rg[0].len, 74) && close(rg[0].z0, 5.75), 'front 5: reach 3, 74 long, from z 5.75');
  ok(close(one.stats.volume - noR.stats.volume, extra(5, 3, 74), 1e-3), 'front 5: the volume grows by the ridge (' + (one.stats.volume - noR.stats.volume).toFixed(4) + ' cm³)');
  const at = one.tris.flat().filter((p) => p[1] < -20.75 - 1e-3);
  ok(at.every((p) => p[2] >= 5.75 - 1e-4 && p[2] <= 10.75 + 1e-4 && -p[1] - 20.75 <= p[2] - 5.75 + 1e-4 && Math.abs(p[0]) <= 37 + 1e-4), 'front 5: from z 5.75 to 10.75, the underside no flatter than 45 degrees, within 74');
  const four = bin({ ...P, ridge: { front: 5, back: 5, left: 5, right: 5 } });
  ok(check(four.tris).bad === 0 && close(four.stats.width, 89.5, 1e-4) && close(four.stats.depth, 47.5, 1e-4) && four.stats.ridges.length === 4, 'four walls 5: 89.5 x 47.5, one closed skin');
  ok(close(four.stats.volume - noR.stats.volume, 2 * extra(5, 3, 74) + 2 * extra(5, 3, 32), 2e-3), 'four walls: the volume grows by the four ridges');
  for (const side of ['back', 'left', 'right']) { const r = bin({ ...P, ridge: { [side]: 5 } }); ok(check(r.tris).bad === 0 && close(r.stats.volume - noR.stats.volume, extra(5, 3, side === 'back' ? 74 : 32), 1e-3) && close(side === 'back' ? r.stats.hi[1] : side === 'left' ? -r.stats.lo[0] : r.stats.hi[0], side === 'back' ? 23.75 : 44.75, 1e-4), side + ' ridge alone: on its own side'); }
  ok(bin({ ...P, ridge: { front: 2.5 } }).stats.ridges[0].out === 1.5, 'front 2.5: the reach is 1.5, an upright face of 1 is kept');
  ok(bin({ ...P, ridge: { front: 5 }, fit: { ridgeOut: 5 } }).stats.ridges[0].out === 4 && close(bin({ ...P, ridge: { front: 8 }, fit: { ridgeOut: 5 } }).stats.depth, 46.5, 1e-4), 'reach 5 on the Fit page: height 5 keeps 4, height 8 stands out 5 (46.5 deep)');
  ok(B.cleanFit({ ridgeOut: 99 }).ridgeOut === 6 && B.cleanFit().ridgeOut === 3, 'cleanFit: ridge reach 1 to 6, 3 as given');
  const why = (o) => { try { bin(o); return null; } catch (e) { return e; } };
  for (const h of [1, 30, -3, 'x']) { const e = why({ ...P, ridge: { front: h } }); ok(e?.code === 'ridge' && !e.why && e.min === 2 && e.max === 15, 'front ' + h + ': refused with 2 to 15'); }
  const low = why({ u: 2, v: 1, n: 1, ridge: { front: 5 } });
  ok(low?.code === 'ridge' && low.why === 'low' && low.min === 2, '1 unit high with front 5: refused, least height 2 units');
  ok(bin({ u: 2, v: 1, n: 2, ridge: { front: 5 } }).stats.ridges.length === 1, '2 units high with front 5: made');
  const lowbox = why({ kind: 'open', u: 1, v: 1, height: 11, ridge: { left: 5 } });
  ok(lowbox?.why === 'lowopen' && close(lowbox.min, 11.75), 'open box 11 high with a ridge of 5: refused, least 11.75');
  const box = bin({ kind: 'open', u: 1, v: 1, height: 30, ridge: { left: 5 } });
  ok(check(box.tris).bad === 0 && close(box.stats.width, 44.5, 1e-4), 'open box with a left ridge: closed, 44.5 wide');
  // with a label pocket on the same wall the pocket starts above the ridge
  const pf = bin({ ...P, label: 'pocket-front' }), pr = bin({ ...P, label: 'pocket-front', ridge: { front: 5 } }), pb = bin({ ...P, label: 'pocket-back', ridge: { front: 5 } });
  const floorOf = (p) => p.at[2] - p.h / 2 - p.gap;
  ok(check(pr.tris).bad === 0 && close(floorOf(pr.stats.pocket), 11.75) && close(floorOf(pf.stats.pocket), 5.75) && close(pf.stats.pocket.h - pr.stats.pocket.h, 6), 'pocket and ridge at the front: the pocket floor moves from 5.75 to 11.75 and the plate is 6 shorter');
  const pb0 = bin({ ...P, label: 'pocket-back' });
  ok(check(pb.tris).bad === 0 && JSON.stringify(pb.stats.pocket) === JSON.stringify(pb0.stats.pocket), 'pocket at the back, ridge at the front: the pocket is where it was');
  const p2 = why({ u: 2, v: 1, n: 2, label: 'pocket-front', ridge: { front: 5 } });
  ok(p2?.code === 'pocket' && p2.min > why({ u: 2, v: 1, n: 1, label: 'pocket-front' }).min, '2 units high: the pocket says the rim must be ' + p2?.min?.toFixed(2) + ' high');
  const big = bin({ u: 8, v: 8, n: 3, holes: 'both', nx: 4, ny: 4, scoop: true, label: 'shelf', ridge: { front: 5, back: 5, left: 5, right: 5 } });
  ok(big.tris.length <= B.MAX_TRIS && check(big.tris).bad === 0, '8 x 8 with everything and four ridges: ' + big.tris.length + ' triangles'); 
  // finger scoops on any side (with a radius) and the sloped holder outside a wall
  {
    const wy = (o) => { try { bin(o); return null; } catch (e) { return e; } };
    const tri = (o) => JSON.stringify(bin(o).tris);
    const P4 = { u: 2, v: 2, n: 3, nx: 2, ny: 2 };
    ok(tri({ ...P4, scoop: true }) === tri({ ...P4, scoops: { front: true } }), 'scoop: true and Front alone give the same triangles');
    const hz = bin({ u: 2, v: 1, n: 3, nx: 2, scoops: { front: true }, label: 'none' });
    const hzo = bin({ u: 2, v: 1, n: 3, nx: 2, scoop: true, label: 'none' });
    ok(JSON.stringify(hz.tris) === JSON.stringify(hzo.tris), 'two compartments, Front alone: unchanged');
    const none = bin(P4), F = bin({ ...P4, scoops: { front: true }, scoopR: 8 }), L = bin({ ...P4, scoops: { left: true }, scoopR: 8 }), FL = bin({ ...P4, scoops: { front: true, left: true }, scoopR: 8 });
    const d = (x) => x.stats.volume - none.stats.volume;
    ok(check(FL.tris).bad === 0 && check(F.tris).bad === 0 && check(L.tris).bad === 0, 'Front, Left and both, radius 8: closed');
    ok(d(FL) > d(F) && d(FL) > d(L) && d(FL) <= d(F) + d(L) + 1e-6 && d(FL) > 0.9 * (d(F) + d(L)) && !FL.stats.scoop, 'Front + Left add the two fills (' + d(F).toFixed(3) + ' + ' + d(L).toFixed(3) + ' cm3, together ' + d(FL).toFixed(3) + ')');
    for (const s of ['back', 'left', 'right']) { const r = bin({ ...P4, scoops: { [s]: true }, scoopR: 8 }); ok(check(r.tris).bad === 0 && close(d(r), s === 'back' ? d(F) : d(L), 2e-3), s + ' alone: closed, the same volume as its twin'); }
    const all = bin({ u: 1, v: 1, n: 3, scoops: { front: true, back: true, left: true, right: true }, scoopR: 12 });
    ok(check(all.tris).bad === 0 && all.stats.scoop?.asked === 12 && all.stats.scoop.r < 12 && close(all.stats.scoop.r, all.stats.inside[0] / 4), 'all four, radius 12 on 1 x 1: cut to ' + all.stats.scoop?.r.toFixed(3) + ' and said so');
    ok(wy({ ...P4, scoops: { back: true }, label: 'shelf' })?.why === 'shelf', 'back scoop with the shelf: refused');
    ok(!wy({ ...P4, scoops: { front: true }, label: 'shelf' }) && !wy({ ...P4, scoops: { back: true }, label: 'slot-back' }), 'front scoop with shelf, back scoop with back slot: made');
    ok(wy({ u: 1, v: 1, n: 3, nx: 9, scoops: { left: true, right: true } })?.why === 'narrow', 'opposite scoops in compartments under 4 mm: refused');
    const drawn = bin({ u: 2, v: 2, n: 3, layout: B.joinCells(B.evenLayout(3, 3), [0, 0], [1, 1]), scoops: { front: true, right: true }, scoopR: 6 });
    ok(check(drawn.tris).bad === 0, 'drawn layout with two sides: closed');
    const huge = bin({ u: 8, v: 8, n: 3, holes: 'both', nx: 4, ny: 4, scoops: { front: true, back: true, left: true, right: true } });
    ok(huge.tris.length <= B.MAX_TRIS && check(huge.tris).bad === 0, '8 x 8, 16 compartments, four scoops: ' + huge.tris.length + ' triangles');
    let many = null; try { many = bin({ u: 8, v: 8, n: 3, nx: 12, ny: 12, scoops: { front: true, back: true, left: true, right: true } }).tris.length; } catch (e) { many = e.code; }
    ok(many === 'size' || many <= B.MAX_TRIS, '8 x 8, 144 compartments, four scoops: ' + many);

    const Q = { u: 2, v: 1, n: 4 }, plain = bin(Q);
    const flattest = (r) => {   // the most downward a face of the holder looks, the undersides of the slot lips left out
      const { side, angle } = r.stats.wedge, low = side === 'front' || side === 'left', axis = side === 'front' || side === 'back' ? 1 : 0;
      const face = Math.abs((low ? plain.stats.lo : plain.stats.hi)[axis]), sin = Math.sin(angle * Math.PI / 180);
      let worst = 0;
      for (const t of r.tris) {
        if (!t.every((p) => (low ? -p[axis] : p[axis]) >= face - 1e-4) || !t.some((p) => (low ? -p[axis] : p[axis]) > face + 1e-3)) continue;
        const e1 = [0, 1, 2].map((k) => t[1][k] - t[0][k]), e2 = [0, 1, 2].map((k) => t[2][k] - t[0][k]);
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
        if (l < 1e-9) continue;
        const z = n[2] / l, out = (low ? -n[axis] : n[axis]) / l;
        if (z < 0 && !(Math.abs(z + sin) < 1e-3 && out < 0)) worst = Math.max(worst, -z);
      }
      return worst;
    };
    for (const [side, angle] of [['front', 45], ['front', 30], ['front', 60], ['back', 45], ['left', 45], ['right', 45]]) {
      const r = bin({ ...Q, label: 'wedge-' + side, wedgeAngle: angle }), w = r.stats.wedge, axis = side === 'front' || side === 'back' ? 1 : 0, low = side === 'front' || side === 'left';
      const grew = low ? plain.stats.lo[axis] - r.stats.lo[axis] : r.stats.hi[axis] - plain.stats.hi[axis];
      const other = low ? r.stats.hi[axis] - plain.stats.hi[axis] : plain.stats.lo[axis] - r.stats.lo[axis];
      const top = Math.max(...r.tris.flat().filter((p) => (low ? -p[axis] : p[axis]) > Math.abs((low ? plain.stats.lo : plain.stats.hi)[axis]) + 1e-3).map((p) => p[2]));
      ok(check(r.tris).bad === 0 && close(grew, w.out, 1e-4) && close(other, 0, 1e-6) && close(r.stats.height, plain.stats.height, 1e-6), side + ' ' + angle + ': closed, grows by ' + w.out.toFixed(2) + ' on its side only');
      ok(close(top, 28 - 1, 1e-4) && w.z0 >= B.FOOT_HEIGHT + 1 - 1e-6, side + ' ' + angle + ': top 1 under the rim, bottom at ' + w.z0.toFixed(2) + ' above the foot');
      ok(flattest(r) <= Math.SQRT1_2 + 1e-4, side + ' ' + angle + ': no face flatter than 45 degrees (' + flattest(r).toFixed(4) + ')');
    }
    const fw = bin({ ...Q, label: 'wedge-front' }).stats.wedge, lw = bin({ ...Q, label: 'wedge-left' }).stats.wedge;
    ok(fw.w <= 80 && fw.slot.w < fw.w && close(fw.slot.w, fw.w - 3.2 - 0.4) && fw.slot.d === 12 && lw.w < fw.w, 'front holder ' + fw.w.toFixed(1) + ' wide, plate ' + fw.slot.w.toFixed(1) + ' x ' + fw.slot.d);
    ok(wy({ u: 2, v: 1, n: 2, label: 'wedge-front' })?.why === 'low' && wy({ u: 2, v: 1, n: 2, label: 'wedge-front' }).min === 4, '2 units high: refused, least height 4 units');
    ok(wy({ kind: 'open', u: 1, v: 1, height: 20, label: 'wedge-left' })?.why === 'lowopen' && !wy({ kind: 'open', u: 1, v: 1, height: 35, label: 'wedge-left' }), 'open box: refused when low, made at 35');
    ok(wy({ ...Q, label: 'wedge-front', ridge: { front: 5 } })?.why === 'ridge' && !wy({ ...Q, label: 'wedge-front', ridge: { back: 5 } }), 'ridge on the same wall refused, on another wall made');
    ok(!wy({ ...Q, label: 'wedge-front', lip: false }) && !wy({ ...Q, label: 'wedge-front', nx: 2, ny: 2, scoops: { front: true, left: true } }), 'with no lip, and with compartments and scoops: made');
    const font = { strokes: () => ({ lines: [[[0, 0], [1, 1]]], missing: 0 }), solid: (t2, h) => B.loft([[0, [[0, 0], [h, 0], [h, h], [0, h]]], [1, [[0, 0], [h, 0], [h, h], [0, h]]]]) };
    const mk = (lines) => B.labelSolid({ cut, join, slot: fw.slot, lines, style: 'raised', height: 6, weight: 0.14, font });
    const a = mk(['M3']), b = mk(['M4 x 12']);
    ok(check(a.tris).bad === 0 && check(b.tris).bad === 0 && close(a.stats.width, fw.slot.w, 1e-4) && close(b.stats.width, fw.slot.w, 1e-4) && close(b.stats.depth, 12, 1e-4), 'a holder plate made again with new text: closed, the same size');
    // MW.1165: the slot open at one end, the plate slides in
    {
      const hh = (o) => createHash('sha256').update(JSON.stringify(bin(o).tris.map((t2) => t2.map((p) => p.map((v) => Math.round(v * 1e5)))))).digest('hex').slice(0, 16);
      for (const [side, h] of Object.entries({ front: '6f7f569471d6cb34', back: '06f5c90d1dcd8d4b', left: '3c7408cda122fb8e', right: 'f33dc31d0affd1d9' })) ok(hh({ ...Q, label: 'wedge-' + side }) === h && hh({ ...Q, label: 'wedge-' + side, wedgeOpen: 'none' }) === h, side + ': bowed in (none or missing) gives the same triangles as before (' + h + ')');
      const shared = (a1, a2) => B.volume(a1) + B.volume(a2) - B.volume(join([a1, a2]));
      // which way along the wall the open end points, seen from outside: written out for the four walls
      const ENDS = { front: { right: [0, 1], left: [0, -1] }, back: { right: [0, -1], left: [0, 1] }, left: { right: [1, -1], left: [1, 1] }, right: { right: [1, 1], left: [1, -1] } };
      const Qs = { ...Q };
      for (const [side, ends] of Object.entries(ENDS)) for (const [open, [axis, end]] of Object.entries(ends)) for (const angle of side === 'front' && open === 'right' ? [45, 30, 60] : [45]) {
        const name = side + ' ' + open + ' ' + angle;
        const r = bin({ ...Qs, label: 'wedge-' + side, wedgeAngle: angle, wedgeOpen: open }), w = r.stats.wedge, sl = w.slot;
        const shut = bin({ ...Qs, label: 'wedge-' + side, wedgeAngle: angle });
        ok(check(r.tris).bad === 0 && w.open === open && sl.open === open && close(sl.d, 11, 1e-9) && close(sl.w, w.w - G.slotRail - sl.gap, 1e-9) && close(w.out, shut.stats.wedge.out, 1e-9) && close(r.stats.width, shut.stats.width, 1e-6) && close(r.stats.depth, shut.stats.depth, 1e-6), name + ': one closed skin, the holder the same size, plate ' + sl.w.toFixed(1) + ' x ' + sl.d);
        ok(flattest(r) <= Math.SQRT1_2 + 1e-4, name + ': no face flatter than 45 degrees but the rail faces (' + flattest(r).toFixed(4) + ')');
        const low = side === 'front' || side === 'left', face = Math.abs((low ? plain.stats.lo : plain.stats.hi)[axis === 0 ? 1 : 0]);
        const th = angle * Math.PI / 180, zt = w.z0 + shut.stats.wedge.out * 0 + (28 - G.ridgeRim - w.z0), deep = G.slotLip + sl.t + sl.gap, rise = Math.min(G.sideBump, sl.gap);
        const blank = B.labelSolid({ cut, join, slot: sl, lines: [], style: 'raised', height: 6, weight: 0.14, font }).tris;
        // the plate in the holder: a along the wall, u down the sloped face, n out of it; slide = how far it is pulled out
        const placed = (slide, du = 0, dn = 0) => {
          const t2 = blank.map((tr) => tr.map((p) => {
            const a = p[0] + end * ((G.slotRail + sl.gap) / 2 + slide), u = G.sideTop + sl.d - p[1] + du, n = -deep + rise + p[2] + dn;
            const sOut = G.wedgeTop + u * Math.sin(th) + n * Math.cos(th), z = zt - u * Math.cos(th) + n * Math.sin(th), o = (low ? -1 : 1) * (face + sOut);
            return axis === 0 ? [a, o, z] : [o, a, z];
          }));
          return B.volume(t2) < 0 ? t2.map(([p, q, s2]) => [p, s2, q]) : t2;
        };
        let worst = 0;
        for (let k = 0; k < 12; k++) worst = Math.max(worst, Math.abs(shared(r.tris, placed(k * (sl.w + 1) / 11))));
        ok(worst < 0.01, name + ': the plate slides in from the open end without sharing any volume, 12 steps (' + worst.toFixed(4) + ' mm³)');
        const held = [shared(r.tris, placed(0, 0, 0.5)), shared(r.tris, placed(0, -0.5)), shared(r.tris, placed(0, 0.5)), shared(r.tris, placed(-0.5))];
        ok(held.every((v) => v > 0.3), name + ': seated it meets a rail pulled out or slid up or down, and the closed end (' + held.map((v) => v.toFixed(1)).join(', ') + ' mm³)');
        if (angle === 45 && open === 'right') {
          const up = r.tris.map((tr) => tr.map((p) => [p[0], p[1], p[2] + 28 + G.stackSeat]));
          ok(Math.abs(shared(r.tris, up)) < 0.01, name + ': two such bins stack with no shared volume');
        }
      }
      ok(wy({ u: 2, v: 1, n: 2, label: 'wedge-front', wedgeOpen: 'right' })?.why === 'low' && wy({ ...Q, label: 'wedge-front', wedgeOpen: 'left', ridge: { front: 5 } })?.why === 'ridge', 'side open: too low and a ridge on the same wall are refused');
      ok(!wy({ u: 1, v: 1, n: 4, label: 'wedge-front', wedgeOpen: 'right' }) && check(bin({ kind: 'open', u: 1, v: 1, height: 35, label: 'wedge-left', wedgeOpen: 'left' }).tris).bad === 0, 'side open on a 1 x 1 bin and on an open box: made');
      const pl = B.labelSolid({ cut, join, slot: bin({ ...Q, label: 'wedge-front', wedgeOpen: 'right' }).stats.wedge.slot, lines: ['M3', 'x 12'], style: 'raised', height: 6, weight: 0.14, font });
      ok(check(pl.tris).bad === 0 && pl.stats.room[1] <= 11 - 2.4 + 1e-9, 'side plate with two lines: letters stay clear of the upper and lower rails (' + pl.stats.room[1].toFixed(1) + ' mm high)');
    }
  }
  }
  // dividers where you want them (MW.1705)
  {
    const u3 = { u: 3, v: 2, n: 3 }, W = 42 * 3 - 2 * fit.clearance, D = 42 * 2 - 2 * fit.clearance, Wi = W - 2 * G.wall, Di = D - 2 * G.wall, div = G.divider, min = 2 * G.wall;
    const xl = -W / 2 + G.wall, yf = -D / 2 + G.wall;
    const faces = (tris, k) => [...new Set(tris.flat().filter((p) => Math.abs(p[2] - G.floor) < 1e-6).map((p) => +p[k].toFixed(3)))];
    const has = (list, v) => list.some((x) => Math.abs(x - v) < 0.05);
    const three = B.evenLayout(3, 1);
    const even = bin({ ...u3, layout: three });
    const moved = B.moveDivider(three, 'x', 0, 30, Wi, div, min);
    const m = bin({ ...u3, layout: moved.layout });
    const fx = faces(m.tris, 0);
    ok(moved.pos === 30 && !moved.limit && has(fx, xl + 30 - div / 2) && has(fx, xl + 30 + div / 2) && check(m.tris).bad === 0, 'first divider at 30 mm: the first compartment is ' + (30 - div / 2) + ' mm inside, the next starts ' + (30 + div / 2) + ' from the left wall');
    ok(JSON.stringify(bin({ ...u3, layout: B.equalDividers(moved.layout) }).tris) === JSON.stringify(even.tris) && JSON.stringify(three) === JSON.stringify({ cols: 3, rows: 1, cells: [[0, 1, 2]] }), 'Equal gives the mesh of a bin never edited, vertex for vertex');
    const far = B.moveDivider(three, 'x', 0, 635, Wi, div, min), near0 = B.moveDivider(three, 'x', 0, -5, Wi, div, min);
    const c2 = B.dividerCentres(undefined, 3, Wi, div)[1];
    ok(far.limit === 'high' && close(far.pos, c2 - div - min, 1e-5) && near0.limit === 'low' && close(near0.pos, min + div / 2, 1e-5), 'a place past the limit stops at the limit, both ways');
    ok([far, near0].every((r) => check(bin({ ...u3, layout: r.layout }).tris).bad === 0 && B.cellSpans(r.layout.xs, 3, Wi, div).every(([a, b]) => b - a >= min - 1e-9)), 'at the limits the bin builds, closed, no cell under twice the wall, no dividers crossed');
    ok(throws(() => B.layoutRects({ ...three, xs: [0.5] }), 'shape') && throws(() => B.layoutRects({ ...three, xs: [0.6, 0.4] }), 'shape'), 'a list of the wrong length or not rising is refused');
    // rows: ys from the back; joined cells span a moved line
    const grid = B.joinCells(B.evenLayout(3, 2), [0, 0], [1, 0]);
    let g = B.moveDivider(grid, 'x', 0, 20, Wi, div, min).layout;
    g = B.moveDivider(g, 'y', 0, 55, Di, div, min).layout;
    const gm = bin({ ...u3, layout: g }), gx = faces(gm.tris, 0), gy = faces(gm.tris, 1);
    ok(check(gm.tris).bad === 0 && has(gy, yf + Di - 55 + div / 2) && has(gy, yf + Di - 55 - div / 2) && has(gx, xl + 20 - div / 2), 'a moved row line stands where asked, measured from the back');
    ok(B.lineHidden(grid, 'x', 0) === false && B.lineHidden(B.joinCells(B.evenLayout(2, 2), [0, 0], [1, 1]), 'x', 0) === true, 'a line with every pair joined across it is known to have no wall');
    ok(B.joinCells(g, [0, 1], [1, 1]).xs.length === 2 && B.splitCell(g, [0, 0]).ys.length === 1, 'joining and splitting keep the divider places');
    // shares: another size of bin
    const big = bin({ u: 5, v: 1, n: 3, layout: moved.layout }), Wb = 42 * 5 - 2 * fit.clearance - 2 * G.wall;
    ok(has(faces(big.tris, 0), -(Wb + 2 * G.wall) / 2 + G.wall + moved.layout.xs[0] * Wb - div / 2), 'the same shares on a wider bin');
    // more and fewer columns
    const four = B.moveDivider(B.evenLayout(4, 1), 'x', 0, 10, Wi, div, min).layout;
    const five = B.resizeLayout(four, 5, 1), thr = B.resizeLayout(four, 3, 1), back = B.resizeLayout(five, 3, 1);
    const rising = (l) => l.every((v, i) => v > (i ? l[i - 1] : 0) && v < 1);
    ok(five.xs.length === 4 && thr.xs.length === 2 && back.xs.length === 2 && [five.xs, thr.xs, back.xs].every(rising), 'resize: lists of the right length, rising');
    ok(five.xs[0] === four.xs[0] && thr.xs[1] === four.xs[1], 'resize keeps the places it can');
    ok(!('xs' in B.resizeLayout(three, 5, 1)) && !('ys' in B.resizeLayout(three, 5, 3)), 'an even layout stays without lists after a resize');
    // slots, scoops, label shelves follow the compartments
    const sl = bin({ ...u3, layout: moved.layout, label: 'slot-front' }), sp = sl.stats.slot, cs = B.cellSpans(moved.layout.xs, 3, Wi, div);
    ok(check(sl.tris).bad === 0 && sp.at.length === 3 && sp.at.every(([x], i) => x - sp.sizes[i][0] / 2 > xl + cs[i][0] && x + sp.sizes[i][0] / 2 < xl + cs[i][1] && close(x, xl + (cs[i][0] + cs[i][1]) / 2, 1e-9)) && sp.sizes[0][0] < sp.sizes[1][0], 'label slots sit inside their own compartments after a move');
    const sc = bin({ ...u3, layout: moved.layout, label: 'shelf', scoops: { front: true, left: true } });
    ok(check(sc.tris).bad === 0 && sc.stats.triangles <= B.MAX_TRIS, 'scoops and label shelves with a moved divider: closed');
    ok(check(bin({ kind: 'open', u: 3, v: 2, height: 30, layout: moved.layout }).tris).bad === 0, 'an open box with a moved divider: closed');
  }
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}
