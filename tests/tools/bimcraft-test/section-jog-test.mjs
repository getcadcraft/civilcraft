#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.491 lane 1: jogged section lines — pieces, steps, the across map, add / remove / move, the file form.
import { piecesOf, stepsOf, addJog, removeJogs, moveJog, planToAcross, acrossToPlan, acrossLength, normalizePoints, pointsToText, pointsFromText } from '../../public_html/assets/apps/bimcraft/dev/section-jog.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d === undefined ? '' : JSON.stringify(d)); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const line = { a: [0, 0], b: [10000, 0], name: 'A', look: 'left' };
ok(piecesOf(line).length === 1 && stepsOf(line).length === 0, 'two-point line: one piece, no step');
ok(near(acrossLength(line), 10000), 'length');
const j = addJog(line, 4000, 1500);
ok(j && j.points.length === 4, 'jog adds points', j);
ok(j.a[0] === 0 && j.b[0] === 10000 && j.b[1] === 1500, 'ends: first and last point', j);
const pcs = piecesOf(j), st = stepsOf(j);
ok(pcs.length === 2 && st.length === 1, 'two pieces one step');
ok(near(pcs[0].t1, 4000) && near(pcs[1].t0, 4000) && near(pcs[1].across0, 4000) && near(pcs[1].across1, 10000), 'slabs follow each other', pcs);
ok(near(st[0].offset, 1500) && near(st[0].t, 4000) && near(st[0].across, 4000), 'step', st);
ok(near(acrossLength(j), 10000), 'true length kept');
let m = planToAcross(j, [2000, 300]);
ok(near(m.across, 2000) && m.piece === 0 && near(m.off, 300), 'map piece 1', m);
m = planToAcross(j, [7000, 1500 - 200]);
ok(near(m.across, 7000) && m.piece === 1 && near(m.off, -200), 'map piece 2', m);
ok(planToAcross(j, [12000, 0]).inside === false && planToAcross(j, [5, 0]).inside === true, 'inside flag');
const back = acrossToPlan(j, 7000);
ok(near(back[0], 7000) && near(back[1], 1500), 'inverse', back);
const j2 = addJog(j, 8000, -700);
ok(j2 && stepsOf(j2).length === 2 && near(j2.b[1], 800), 'second jog', j2);
ok(addJog(j, 4000, 100) === null && addJog(line, 0, 100) === null && addJog(line, 20000, 100) === null && addJog(line, 5, 0) === null, 'bad jogs refused');
const mv = moveJog(j2, 0, 3000);
ok(mv && near(stepsOf(mv)[0].t, 3000) && near(stepsOf(mv)[1].t, 8000) && near(mv.b[0], 10000), 'move jog', mv);
ok(moveJog(j2, 0, 8500) === null, 'jog stays between neighbours');
const r = removeJogs(j2);
ok(r.points === undefined && r.a[0] === 0 && r.b[0] === 10000 && r.b[1] === 0 && r.name === 'A', 'remove: plain two-point line', r);
ok(JSON.stringify(Object.keys(removeJogs(line)).sort()) === JSON.stringify(Object.keys(line).sort()), 'plain stays plain');
const txt = pointsToText(j.points);
ok(JSON.stringify(pointsFromText(txt)) === JSON.stringify(j.points), 'text round trip', txt);
ok(pointsFromText('1,2') === null && pointsFromText('a,b;c,d') === null, 'bad text');
ok(pointsFromText('0,0;100,100;x') === null, 'bad text 2');
ok(normalizePoints([[0, 0], [1000, 0], [1000, 500], [1000, 900], [2000, 900]]).length === 4, 'steps in a row merge');
ok(normalizePoints([[0, 0], [1000, 0], [800, 500]]) === null, 'slanted piece refused');
ok(normalizePoints([[0, 0], [1000, 0], [1000, 500], [500, 500]]) === null, 'piece running back refused');
// rotated line
const rot = { a: [100, 100], b: [100, 5100], look: 'right' }, jr = addJog(rot, 2000, 600);
ok(jr && near(jr.points[2][0], 100 - 600) && near(jr.b[0], -500) && near(jr.b[1], 5100), 'rotated: left of a northward line is west', jr);
ok(near(planToAcross(jr, [-400, 4100]).across, 4000), 'rotated map');
// large numbers
const big = addJog({ a: [1e9, 1e9], b: [1e9 + 1e6, 1e9] }, 5e5, 123.456);
ok(big && near(planToAcross(big, [1e9 + 7e5, 1e9 + 123.456]).across, 7e5, 1e-3), 'large coordinates');

// ---- lane 3: the view piece by piece (section-jog-view.js)
{
  const { jogView, clipPolyX } = await import('../../public_html/assets/apps/bimcraft/dev/section-jog-view.js');
  const dir = [0, 1], right = [1, 0];   // looking +y: view x = plan x
  const jl = addJog({ a: [0, 0], b: [10000, 0], look: 'left' }, 4000, 1500);
  // a fake projection: one long wall line across x -2000..12000 and a cut square, at the cut's own distance (o[1])
  const seen = [];
  const proj = (o) => { seen.push(o.slice()); return { lines: [[-2000, 0, 12000, 0, 'w' + o[1]]], cuts: [{ key: 'c', loops: [[[0, 0], [10000, 0], [10000, 500], [0, 500]]] }], bounds: { x0: -2000, y0: 0, x1: 12000, y1: 3000 }, n: 1 }; };
  const v = jogView(jl, proj, dir);
  ok(seen.length === 2 && seen[0][1] === 0 && seen[1][1] === 1500, 'each piece cut at its own start', seen);
  const lines = v.lines.filter((l) => l[4] !== 'jog');
  ok(lines.length === 2 && near(lines[0][0], 0) && near(lines[0][2], 4000) && near(lines[1][0], 4000) && near(lines[1][2], 10000), 'each piece clipped to its stretch (no doubling)', lines);
  ok(v.cuts.length === 2 && v.cuts.every((c) => c.loops[0].every((q) => q[0] >= -1e-6 && q[0] <= 10000 + 1e-6)), 'cut faces clipped');
  ok(v.lines.filter((l) => l[4] === 'jog').length === 1 && near(v.lines.find((l) => l[4] === 'jog')[0], 4000), 'one thin step line', v.lines);
  ok(near(v.bounds.x0, 0) && near(v.bounds.x1, 10000) && v.bounds.y1 === 3000, 'bounds', v.bounds);
  ok(clipPolyX([[0, 0], [10, 0], [10, 10], [0, 10]], 2, 5).every((q) => q[0] >= 2 && q[0] <= 5), 'polygon clip');
}
// grids, pictures and the faces a look paints go with their piece
{
  const { jogView, jogGrids, jogImages } = await import('../../public_html/assets/apps/bimcraft/dev/section-jog-view.js');
  const { readFileSync } = await import('node:fs');
  const dir = [0, 1], jl = addJog({ a: [2000, 0], b: [12000, 0], look: 'left' }, 4000, 1500);   // pieces x 2000..6000 and 6000..12000
  const g = jogGrids(jl, dir, [{ tag: '1', x: 3000 }, { tag: '2', x: 6000 }, { tag: '3', x: 9000 }, { tag: '4', x: 20000 }]);
  ok(g.map((q) => q.tag).join() === '1,2,3' && near(g[2].x, 9000), 'grids: each once, outside ones dropped', g);
  const pic = (o) => (o[1] === 1500 ? [{ m: [1, 0, 0, 1, 7000, 0], w: 100, h: 100, name: 'p' }] : []);
  ok(jogImages(jl, dir, pic).length === 1, 'a picture on the second piece shows');
  const v = jogView(jl, (o) => ({ lines: [], cuts: [], bounds: { x0: 0, y0: 0, x1: 1, y1: 1 }, n: 1, faces: [{ key: 'f', cls: 'W', tri: [[0, 0, o[1], 20000, 0, o[1], 0, 3000, o[1]]] }] }), dir);
  ok(v.faces.length === 2 && v.faces[0].tri.every((t) => t.length === 9 && [t[0], t[3], t[6]].every((x) => x >= 2000 - 1e-6 && x <= 6000 + 1e-6)) && v.faces[1].tri.every((t) => t[2] === 1500), 'faces clipped to their stretch, depth kept', v.faces);
  // the words the jog uses are in the app's English file
  const en = JSON.parse(readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/lang/en.json', import.meta.url)));
  const src = ['rsu-sheets.js', 'section-jog-grips-ui.js'].map((f) => readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/' + f, import.meta.url), 'utf8')).join('\n');
  const miss = [...src.matchAll(/'(res\.(?:sec\.(?:jog|hud)|err\.sectionjog)[\w.]*)'/g)].map((m) => m[1]).filter((k) => !en[k] && !k.endsWith('jogat') && !k.endsWith('.'));
  ok(!miss.length && en['res.sec.jogat'] && en['res.sec.hud.step'] && en['res.sec.hud.piece'], 'English strings present', miss);
}
console.log('section-jog (with view): ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
