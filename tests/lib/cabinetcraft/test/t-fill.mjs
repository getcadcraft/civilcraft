/* SPDX-License-Identifier: Apache-2.0 */
// Fill a wall run with even cabinets and fit a slatted panel: the split, the openings, the geometry on a wall face.
const { ok, section, near, mine } = globalThis.__ccTest;
const F = await mine('lib/fillrun.js'), W = await mine('lib/wallface.js');
const sum = (g) => g.modules.reduce((a, b) => a + b, 0) + g.filler + g.open;

section('Fill a run: the split');
{
  const e = F.splitStretch(3650, { target: 600, min: 450, max: 650, rule: 'equal' });
  ok(e.modules.length === 6 && near(e.modules[0], 3650 / 6, 1e-9) && e.filler === 0 && near(sum(e), 3650, 1e-6), '3650, equal: six cabinets of 608.33, no filler');
  const f = F.splitStretch(3650, { target: 600, min: 450, max: 650, rule: 'filler' });
  ok(f.modules.length === 6 && f.modules.every((w) => w === 600) && near(f.filler, 50, 1e-9) && near(sum(f), 3650, 1e-6), '3650, filler: six of 600 and a 50 filler');
  const n = F.splitStretch(700, { target: 600, min: 450, max: 650, rule: 'filler' });
  ok(n.modules.length === 1 && n.modules[0] === 600 && near(n.filler, 100, 1e-9), '700: one cabinet and a filler');
  ok(F.splitStretch(100, { rule: 'equal' }).filler === 100, 'a stretch narrower than any cabinet is a filler');
  const o = F.splitStretch(300, { rule: 'equal' });
  ok(o.modules.length === 0 && o.open === 300, 'a stretch nothing fits is left open and said');
  let bad = 0;
  for (let L = 150; L <= 12000; L += 7.3) for (const rule of ['equal', 'filler']) { const g = F.splitStretch(L, { target: 600, min: 450, max: 650, rule }); if (!near(sum(g), L, 1e-6) || g.modules.some((w) => w < 450 - 1e-6 || w > 650 + 1e-6) || g.filler < 0) bad++; }
  ok(bad === 0, 'every length from 150 to 12000: the parts add up, every cabinet is inside the range', bad);
}

section('Fill a run: openings and elements');
const face = W.faceOf({ a: [0, 0], b: [3650, 0], t: 200 });
ok(face.length === 3650 && face.n[0] === 0 && face.n[1] === 1 && face.o[1] === 100, 'the left face of a wall');
const rf = W.faceOf({ a: [0, 0], b: [3650, 0], t: 200 }, { right: true });
ok(rf.o[0] === 3650 && rf.o[1] === -100 && rf.n[1] === -1 && rf.u[0] === -1, 'the other face runs the other way, so nothing is mirrored');
const spec = { length: 3650, tpl: 'base-door', target: 600, min: 450, max: 650, rule: 'equal' };
const plan = F.planFill(spec);
ok(!plan.error && plan.modules === 6 && plan.segments.length === 1, 'a plan for the whole wall');
const els = F.fillElements(plan, { frame: face, no: 'F1' });
const cabs = els.filter((e) => e.kind === 'cabinet'), tops = els.filter((e) => e.kind === 'counter');
ok(cabs.length === 6 && near(cabs.reduce((a, e) => a + e.w, 0), 3650, 0.01), 'six cabinet elements whose widths add up to 3650');
ok(tops.length === 1 && near(tops[0].bbox[3] - tops[0].bbox[0], 3650, 0.01), 'one countertop from end to end', tops.map((e) => e.bbox));
ok(Math.min(...els.map((e) => e.bbox[1])) >= 100 - 0.01 && cabs.every((e) => e.bbox[2] === 0), 'they stand on the face of the wall, on the floor');
const win = [{ x0: 1200, x1: 2400, zLo: 900, zHi: 2100, kind: 'window' }];
const wp = F.planFill({ ...spec, tpl: 'wall-door', max: 600, blocks: win });
ok(wp.segments.length === 2 && wp.segments[0].x1 === 1200 && wp.segments[1].x0 === 2400 && wp.hit.length === 1, 'wall cabinets leave a window free and it is reported');
const we = F.fillElements(wp, { frame: face, no: 'F2' });
ok(we.every((e) => e.bbox[3] <= 1200 + 0.01 || e.bbox[0] >= 2400 - 0.01) && !we.some((e) => e.kind === 'counter'), 'nothing covers the window; wall cabinets get no countertop');
ok(F.planFill({ ...spec, blocks: [{ x0: 1200, x1: 2400, zLo: 1100, zHi: 2100, kind: 'window' }] }).segments.length === 1, 'a high window does not stop floor cabinets');
ok(F.planFill({ ...spec, tpl: 'tall-pantry', blocks: [{ x0: 1200, x1: 2400, zLo: 1100, zHi: 2100, kind: 'window' }] }).segments.length === 2, 'it does stop tall ones');
ok(F.planFill({ ...spec, blocks: [{ x0: 0, x1: 900, zLo: 0, zHi: 2100, kind: 'door' }] }).segments[0].x0 === 900, 'a door stops floor cabinets');
ok(F.planFill({ ...spec, min: 10 }).error === 'widths' && F.planFill({ ...spec, length: 1e9 }).error === 'stretch' && F.planFill({ ...spec, length: 30000, min: 150, target: 150, max: 160 }).error === 'count', 'typed values are bounded');
const corner = W.wallBlocks(face, { guid: 'a', a: [0, 0], b: [3650, 0], t: 200 }, [{ guid: 'b', a: [0, 0], b: [0, 3000], t: 200 }, { guid: 'c', a: [3650, 0], b: [3650, -3000], t: 200 }, { guid: 'd', a: [2000, 0], b: [2000, 900], t: 100 }]);
ok(corner.length === 2 && near(corner[0].x1, 100) && near(corner[1].x0, 1950) && near(corner[1].x1, 2050), 'a corner wall and a partition take their thickness off; a wall behind the face does not', corner);

const fe = F.fillElements(F.planFill({ ...spec, rule: 'filler' }), { frame: face, no: 'F9' });
const fil = fe.find((e) => e.kind === 'filler'), cab = fe.find((e) => e.kind === 'cabinet');
ok(fil && fe.every((e) => [e.w, e.h, e.d, e.elev, ...e.bbox].every(Number.isFinite) && e.pieces.every((p) => Number.isFinite(p.z0) && Number.isFinite(p.z1))), 'every size of a filler run is a finite number', fil);
ok(fil && near(fil.bbox[5], cab.bbox[5], 1e-6), 'the filler top is level with the cabinets', [fil?.bbox, cab?.bbox]);
const short = F.planFill({ ...spec, length: 3650, from: 0, to: 100 });
ok(short.error === 'nothing', 'a stretch too short for a cabinet is not filled with a filler alone', short);

section('Slatted panel');
const s = F.fitSlats(2000, 40, 20);
ok(s.n === 34 && near(s.n * 40 + (s.n - 1) * s.gap, 2000, 1e-9) && near(s.gap, (2000 - 34 * 40) / 33, 1e-12), '2000 wide, 40 slats, 20 gaps: 34 whole slats, gap ' + s.gap.toFixed(3));
const sp = F.planSlats({ length: 2000, width: 40, depth: 20, gap: 20, height: 2400, backing: true, backT: 12 });
const se = F.slatElements(sp, { frame: face, no: 'S1' });
ok(!sp.error && sp.slats === 34 && se.length === 1 && se[0].pieces.length === 35, 'one panel element: the backing and 34 slats');
ok(near(se[0].bbox[3] - se[0].bbox[0], 2000, 1e-6) && se[0].extra.find((x) => x[0] === 'SlatCount')[2] === 34, 'it spans 2000 and carries the count and length');
ok(F.planSlats({ length: 2000, width: 1, depth: 20, gap: 20, height: 2400 }).error === 'sizes' && F.planSlats({ length: 30000, width: 5, depth: 20, gap: 0, height: 2400 }).error === 'count', 'slat sizes and count are bounded');
