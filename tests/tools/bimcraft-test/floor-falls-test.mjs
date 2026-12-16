/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --falls` (0.14 MW.152): the finish that falls to drains (floor-falls.js: heights, volume, ridges,
 * arrows, the closed mesh, refusals) and the covering on a floor in a model (floor-falls-model.js: pset, body, follows the
 * floor, one undo step, save and reopen, schedule row).
 */
import path from 'node:path';

export async function fallsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const F = await imp('floor-falls.js');
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pt = (x, y) => ({ kind: 'point', at: [x, y] });
  const ch = (x0, y0, x1, y1) => ({ kind: 'channel', a: [x0, y0], b: [x1, y1] });
  /** Every directed edge once and its reverse once; the signed volume. */
  function shell(m) {
    const seen = new Map();
    let v = 0;
    for (const t of m.tris) {
      for (let k = 0; k < 3; k++) { const key = t[k] + '_' + t[(k + 1) % 3]; seen.set(key, (seen.get(key) || 0) + 1); }
      const [a, b, c] = t.map((i) => m.points[i]);
      v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    const open = [...seen].filter(([k, n]) => { const [a, b] = k.split('_'); return n !== 1 || seen.get(b + '_' + a) !== 1; });
    return { open: open.length, volume: v };
  }
  /** The integral of heightAt over the floor by a fine sum. */
  function fine(outline, openings, falls, step = 5) {
    let v = 0;
    const xs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]);
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) if (F.onFloor([x, y], outline, openings)) v += F.heightAt(falls, [x, y]) * step * step;
    return v;
  }

  console.log('== MW.152 (a): one drain in the middle of 2400 x 1800');
  const R = rect(0, 0, 2400, 1800);
  const one = F.cleanFalls({ drains: [pt(1200, 900)] }, R, []);
  ok(one && near(one.fall, 1 / 80, 1e-12) && one.least === 20 && one.limit === 100 && one.grid === 150, 'starting figures: 1:80, 20, limit 100, grid 150', one);
  ok(near(F.heightAt(one, [1200, 900]), 20) && near(F.heightAt(one, [0, 0]), 38.75), '20 at the drain, 38.75 at a corner', [F.heightAt(one, [1200, 900]), F.heightAt(one, [0, 0])]);
  const m = F.fallsMesh(R, [], one);
  ok(near(m.stats.thickest, 38.75) && m.stats.atDrain === 20 && near(m.stats.area, 2400 * 1800, 1), 'read-outs: thickest 38.75, area 4.32 m2', m.stats);
  const integral = fine(R, [], one);
  ok(m.stats.volume > m.stats.area * 20 && m.stats.volume < m.stats.area * 38.75 && Math.abs(m.stats.volume / integral - 1) < 0.02, 'volume between the flat ones and within 2 % of a fine sum', [m.stats.volume, integral]);
  ok(m.top.points.some((q) => near(q[0], 1200) && near(q[1], 900) && near(q[2], 20)), 'the drain is a point of the top');
  ok(m.arrows.length === 4 && m.arrows.every((a) => near(Math.hypot(a.at[0] - 1200, a.at[1] - 900), 900, 1)), 'four arrows, at 60 % of the way to each corner', m.arrows.map((a) => a.at));
  ok(m.arrows.every((a) => a.dir[0] * (1200 - a.at[0]) + a.dir[1] * (900 - a.at[1]) > 0), 'each points at the drain');
  ok(m.ridges.length === 0, 'no ridge with one drain');
  const s = shell(m.closed);
  ok(s.open === 0 && s.volume > 0 && near(s.volume / m.stats.volume, 1, 1e-9), 'the closed body has every edge twice and that volume', s);

  console.log('== MW.152 (b): two drains');
  const two = F.cleanFalls({ drains: [pt(600, 900), pt(1800, 900)] }, R, []);
  const m2 = F.fallsMesh(R, [], two);
  const rp = m2.ridges.flat();
  ok(rp.length >= 2 && rp.every((q) => near(q[0], 1200, 0.05)), 'the ridge is the bisector x = 1200', m2.ridges);
  ok(near(Math.min(...rp.map((q) => q[1])), 0, 1) && near(Math.max(...rp.map((q) => q[1])), 1800, 1), 'from edge to edge');
  ok(rp.every((q) => near(F.nearest([two.drains[0]], q).d, F.nearest([two.drains[1]], q).d, 0.1)), 'both sides give the same height on it');
  ok(new Set(m2.arrows.map((a) => a.drain)).size === 2 && m2.arrows.every((a) => (a.at[0] < 1200) === (a.drain === 0)), 'each side falls to its own drain');
  ok(near(m2.stats.thickest, 20 + Math.hypot(600, 900) / 80), 'thickest 33.52 (corner or ridge end)', m2.stats.thickest);

  console.log('== MW.152 (c): a channel along a short side');
  const cf = F.cleanFalls({ drains: [ch(0, 0, 0, 1800)] }, R, []);
  ok(!!cf, 'a channel on the floor\'s edge is on the floor');
  const m3 = F.fallsMesh(R, [], cf);
  ok(m3.top.points.every((q) => near(q[2], 20 + q[0] / 80, 1e-6)), 'the top is one plane');
  ok(near(m3.stats.thickest, 20 + 2400 / 80) && near(m3.stats.volume, 2400 * 1800 * (20 + 15), 1), 'thickest = 20 + width / 80, volume exact', m3.stats);
  ok(m3.arrows.length === 1 && near(m3.arrows[0].dir[0], -1, 1e-9) && near(m3.arrows[0].at[0], 1440, 1), 'one arrow, back to the channel', m3.arrows);
  const mid = F.fallsMesh(R, [], F.cleanFalls({ drains: [ch(1200, 300, 1200, 1500)] }, R, []));
  ok(mid.arrows.length === 2 && shell(mid.closed).open === 0, 'a channel across the middle: one arrow each side', mid.arrows);
  ok(mid.top.points.filter((q) => near(q[0], 1200, 1e-6) && q[1] >= 300 && q[1] <= 1500).every((q) => near(q[2], 20)), 'least all along the channel');

  console.log('== MW.152 (d): an L-shaped floor with an opening');
  const L = [[0, 0], [4000, 0], [4000, 1500], [1500, 1500], [1500, 3500], [0, 3500]], hole = [rect(2200, 400, 2800, 1000)];
  const lf = F.cleanFalls({ drains: [pt(500, 500), pt(750, 3000)] }, L, hole);
  const ml = F.fallsMesh(L, hole, lf), sl = shell(ml.closed);
  const want = 4000 * 1500 + 1500 * 2000 - 600 * 600;
  ok(near(ml.stats.area, want, 1), 'area: the L less the opening', [ml.stats.area, want]);
  ok(sl.open === 0 && sl.volume > 0 && Math.abs(ml.stats.volume / fine(L, hole, lf) - 1) < 0.02, 'closed body, volume within 2 %', [sl, ml.stats.volume]);
  let brute = 0;   // along the end wall x = 4000, where the two drains' fields meet
  for (let y = 0; y <= 1500; y += 0.05) brute = Math.max(brute, F.heightAt(lf, [4000, y]));
  ok(near(ml.stats.thickest, brute, 0.01), 'thickest is where the two fields meet on the far end wall', [ml.stats.thickest, brute, ml.stats.highestAt]);
  ok(ml.top.tris.every(([a, b, c]) => { const p = ml.top.points; const g = [(p[a][0] + p[b][0] + p[c][0]) / 3, (p[a][1] + p[b][1] + p[c][1]) / 3]; return F.onFloor(g, L, hole); }), 'no triangle off the floor or over the opening');
  const many = F.fallsMesh(rect(0, 0, 5000, 4000), [rect(500, 500, 1200, 1200), rect(2500, 500, 3200, 1200), rect(1500, 2000, 2200, 3000)], F.cleanFalls({ drains: [pt(4000, 3000)] }));
  ok(shell(many.closed).open === 0 && near(many.stats.area, 20e6 - 2 * 490000 - 700000, 1), 'three openings', many.stats.area);
  const big = F.fallsMesh(rect(0, 0, 40000, 30000), [], F.cleanFalls({ drains: [pt(20000, 15000)] }));
  ok(near(big.stats.area, 1.2e9, 10) && shell(big.closed).open === 0, 'a 1200 m2 floor (coarser grid)', big.top.points.length);
  const turnedFloor = [[100000, 50000], [102078.461, 51200], [101178.461, 52758.846], [99100, 51558.846]];
  const mt = F.fallsMesh(turnedFloor, [], F.cleanFalls({ drains: [pt(100589.23, 51379.42)] }, turnedFloor));
  ok(shell(mt.closed).open === 0 && near(mt.stats.area, 2400 * 1800, 30) && near(mt.stats.thickest, 38.75, 0.01), 'a turned floor far from the origin', mt.stats);

  console.log('== MW.152 (e): refusals and words');
  ok(F.cleanFalls({ drains: [pt(3000, 900)] }, R, []) === null, 'a drain outside the outline');
  ok(F.cleanFalls({ drains: [pt(2500, 600)] }, L, hole) === null, 'a drain in an opening');
  ok(F.cleanFalls({ drains: [ch(2000, 700, 3000, 700)] }, L, hole) === null, 'a channel across an opening');
  ok(F.cleanFalls({ drains: [] }, R) === null && F.cleanFalls(null, R) === null && F.cleanFalls({ drains: Array(13).fill(pt(100, 100)) }, R) === null, 'none, or more than 12');
  ok(F.cleanFalls({ drains: [{ kind: 'point', at: [NaN, 1] }] }, R) === null && F.cleanFalls({ drains: [ch(10, 10, 20, 10)] }, R) === null, 'not a point, or a channel under 50');
  for (const [k, v] of [['fall', 1 / 201], ['fall', 1 / 9], ['least', 4], ['least', 201], ['limit', 0]]) ok(F.cleanFalls({ drains: [pt(100, 100)], [k]: v }, R) === null, k + ' ' + v + ' refused');
  ok(!!F.cleanFalls({ drains: [pt(100, 100)], fall: 1 / 200, least: 5 }, R) && !!F.cleanFalls({ drains: [pt(100, 100)], fall: 1 / 10, least: 200 }, R), 'the ends of the ranges are allowed');
  ok(near(F.parseFall('1:80'), 0.0125, 1e-12) && near(F.parseFall('1.25 %'), 0.0125, 1e-12) && near(F.parseFall('1,25%'), 0.0125, 1e-12) && near(F.parseFall('1 in 50'), 0.02, 1e-12), 'typed 1:80, 1.25 %, 1,25%, 1 in 50');
  ok(F.parseFall('80') === null && F.parseFall('1:0') === null && F.parseFall('x') === null, 'a bare number is not a fall');
  ok(F.ratioText(1 / 80) === '1:80' && F.percentText(1 / 80) === '1.25 %' && F.ratioText(0.02) === '1:50' && F.percentText(1 / 48) === '2.08 %', 'shown both ways');

  console.log('== MW.892 (a): heights you set, mesh, fixed edges, stats');
  const R6 = rect(0, 0, 6000, 4000);
  const hv = F.cleanFalls({ mode: 'heights', edge: 60, points: [{ p: [3000, 2000], h: 20 }] }, R6, []);
  ok(hv && hv.mode === 'heights' && hv.edge === 60 && hv.corners.length === 4 && hv.corners.every((c) => c === null), 'heights settings are clean', hv);
  const hm = F.fallsMesh(R6, [], hv), want1 = 24e6 * (60 + 60 + 20) / 3;
  ok(Math.abs(hm.stats.volume / want1 - 1) < 0.005 && near(hm.stats.thinnest, 20) && near(hm.stats.thickest, 60) && near(hm.stats.area, 24e6, 1), 'pyramid: thinnest 20, thickest 60, volume = worked figure', [hm.stats.volume, want1]);
  ok(near(hm.stats.thinnestAt[0], 3000) && near(hm.stats.thinnestAt[1], 2000) && hm.stats.thinnestRef === 'p0' && hm.stats.atDrain === hm.stats.thinnest, 'thinnest is at the point');
  ok(hm.top.tris.length === 4 && shell(hm.closed).open === 0 && near(shell(hm.closed).volume / hm.stats.volume, 1, 1e-9), 'four triangles, closed body with that volume');
  ok(near(F.heightAt(hv, [3000, 2000], R6, []), 20) && near(F.heightAt(hv, [0, 0], R6, []), 60) && near(F.heightAt(hv, [1500, 1000], R6, []), 40, 0.01), 'heightAt answers for heights mode: plane through each triangle');
  const hf = F.cleanFalls({ mode: 'heights', edge: 40, points: [{ p: [1500, 2000], h: 100 }, { p: [4500, 2000], h: 100 }], lines: [{ a: 'p0', b: 'p1' }] }, R6, []);
  const mf = F.fallsMesh(R6, [], hf);
  ok(near(mf.stats.thickest, 100) && near(mf.stats.thinnest, 40) && mf.ridges.length === 1, 'fold line: ridge at 100, corners 40', mf.stats);
  const edgeAt = (a, b) => mf.top.tris.some((t3) => { const ix = t3.map((i) => mf.top.points[i]); return [[0, 1], [1, 2], [2, 0]].some(([i, j]) => (near(ix[i][0], a[0], 0.01) && near(ix[i][1], a[1], 0.01) && near(ix[j][0], b[0], 0.01) && near(ix[j][1], b[1], 0.01))); });
  ok(edgeAt([1500, 2000], [4500, 2000]) || edgeAt([4500, 2000], [1500, 2000]), 'the fold line is an edge of the mesh');
  const crosses = mf.top.tris.some((t3) => { const ix = t3.map((i) => mf.top.points[i]); const ys = ix.map((q) => q[1] - 2000); const xs = ix.map((q) => q[0]); const cen = [(xs[0] + xs[1] + xs[2]) / 3]; return cen[0] > 1500 && cen[0] < 4500 && ys.some((v) => v > 1e-6) && ys.some((v) => v < -1e-6); });
  ok(!crosses, 'no triangle edge crosses the fold line');
  const sect = [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000].map((y) => F.heightAt(hf, [3000, y], R6, []));
  ok([40, 55, 70, 85, 100, 85, 70, 55, 40].every((v, k) => near(sect[k], v, 0.01)), 'a section across: two straight slopes meeting at 100', sect);
  const c80 = F.cleanFalls({ mode: 'heights', edge: 60, corners: [80, null, null, null], points: [{ p: [3000, 2000], h: 20 }] }, R6, []);
  const m80 = F.fallsMesh(R6, [], c80);
  let moved = 0;
  hm.top.points.forEach((q, i) => { const j = m80.top.points.findIndex((r) => near(r[0], q[0], 0.01) && near(r[1], q[1], 0.01)); if (j >= 0 && !near(m80.top.points[j][2], q[2], 1e-6)) moved++; });
  ok(moved === 1 && near(m80.stats.thickest, 80), 'a corner at 80: only that corner moves', moved);
  const cOpen = F.cleanFalls({ mode: 'heights', edge: 40, points: [{ p: [1500, 2000], h: 100 }, { p: [4500, 2000], h: 100 }], lines: [{ a: 'p0', b: 'p1' }] }, R6, [rect(2500, 1500, 3500, 2500)]);
  const mo = F.fallsMesh(R6, [rect(2500, 1500, 3500, 2500)], cOpen);
  ok(cOpen && near(mo.stats.area, 24e6 - 1e6, 1) && mo.ridges.length === 2 && shell(mo.closed).open === 0, 'a fold line across an opening is cut by it', mo.ridges);
  ok(near(F.heightAt(cOpen, [2000, 2000], R6, [rect(2500, 1500, 3500, 2500)]), 100, 0.01) && near(F.heightAt(cOpen, [2500, 1500], R6, [rect(2500, 1500, 3500, 2500)]), 85, 0.01), 'on the fold line 100; an opening corner takes the surface without it (85)');

  console.log('== MW.892 (b): refusals');
  const hc = (o) => F.checkHeights({ mode: 'heights', edge: 60, ...o }, R6, [rect(2500, 1500, 3500, 2500)]);
  ok(hc({ points: [{ p: [3000, 2000], h: 30 }] }).err?.key === 'model.err.heights.off' && hc({ points: [{ p: [3000, 2000], h: 30 }] }).err.n === 1, 'a point inside an opening is refused, named');
  ok(hc({ points: [{ p: [500, 500], h: 30 }, { p: [510, 500], h: 30 }] }).err?.key === 'model.err.heights.same' && hc({ points: [{ p: [500, 500], h: 30 }, { p: [510, 500], h: 30 }] }).err.n === 2, 'two points at one place are refused');
  ok(hc({ points: [{ p: [500, 500], h: 10 }] }).err?.key === 'model.err.heights.below' && hc({ points: [{ p: [500, 500], h: 10 }] }).err.what === 'point', 'a height under least is refused, not clamped, and the point is named');
  ok(hc({ edge: 10 }).err?.what === 'edge' && hc({ corners: [null, 5, null, null] }).err?.what === 'corner' && hc({ corners: [null, 5, null, null] }).err.n === 2, 'edge and corner heights under least are refused');
  ok(hc({ points: [{ p: [500, 500], h: 30 }, { p: [900, 500], h: 30 }, { p: [500, 1200], h: 30 }, { p: [900, 1200], h: 30 }], lines: [{ a: 'p0', b: 'p3' }, { a: 'p1', b: 'p2' }] }).err?.key === 'model.err.heights.cross', 'a fold line that crosses another is refused');
  ok(hc({ points: [{ p: [500, 500], h: 30 }], lines: [{ a: 'p0', b: 'p0' }] }).err?.key === 'model.err.heights.line' && hc({ points: [{ p: [500, 500], h: 30 }], lines: [{ a: 'p0', b: 'p7' }] }).err?.key === 'model.err.heights.line', 'a line to itself or to nothing');
  ok(!hc({ points: [{ p: [500, 500], h: 20 }], corners: [20, null, null, null], lines: [{ a: 'p0', b: 'c2' }] }).err, 'a height equal to least is fine; a line from a point to a corner');
  ok(F.cleanFalls({ drains: [pt(1200, 900)] }, rect(0, 0, 2400, 1800), []).mode === undefined, 'the drains record is as before (no mode)');

  const model = await import('./floor-falls-model-test.mjs');
  const r = await model.fallsModel({ APP, WebIFC, IfcModel, quiet, ok, near });
  void r;
  console.log(`${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
