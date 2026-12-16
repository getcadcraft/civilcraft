#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * grid-bin-solid.mjs — known answers for Grid bin and baseplate (0.13 MW.102; grid-bin-solid.js).
 *   node tools/modelcraft-test/grid-bin-solid.mjs      on its own
 *   run({ok, close, section, APP})                      from bin/test-modelcraft.mjs
 */
import path from 'node:path';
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
  ok(throws(() => B.baseplateSolids({ u: 2, v: 2 }), 'cut'), 'plate without the solid library: said in words');
  ok(throws(() => plate({ u: 13, v: 2 }), 'units'), 'a plate of 13 units refused');
  const bigp = plate({ u: 10, v: 10, floor: 3.4, holes: 'magnet', bed: { w: 220, d: 220 }, tabs: true });
  ok(bigp.every((q) => q.tris.length <= B.MAX_TRIS), 'a 10 × 10 plate split to 220: ' + bigp.length + ' pieces, the largest ' + Math.max(...bigp.map((q) => q.tris.length)) + ' triangles');
  ok(throws(() => plate({ u: B.MAX_PLATE_UNITS, v: B.MAX_PLATE_UNITS, floor: 3.4, holes: 'both' }), 'size'), 'a 12 × 12 unsplit plate with holes is over the triangle limit and said so');
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}
