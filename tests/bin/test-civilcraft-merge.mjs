#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-merge.mjs — CivilCraft 0.12, suggestion #2167: overlapping design objects merged by an order value, clip
 * boundaries, and volumes that follow the merged and clipped surface (surface-merge.js, grading.js, project.js). DOM-free.
 *
 *   node bin/test-civilcraft-merge.mjs [--build dev]
 *
 * Every number is worked by hand in the comment above its check. The ground is flat at 100; pads are filled 2 above it with
 * 2:1 slopes, so a slope runs 4 out. A pad corner's fan is 9 flat triangles of 10°: plan area 9 × ½ × 4² × sin 10° = 12.5027,
 * volume (a pyramid, apex 2 above the ground) 12.5027 × 2 / 3 = 8.3351.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const M = await imp('surface-merge.js');
const { pointInPoly, polyArea } = await imp('tin.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

const FAN = 9 * 0.5 * 16 * Math.sin(Math.PI / 18) * 2 / 3;   // 8.3351
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  return p;
}
const pad = (id, name, pts, z) => ({ id, name, pts, z, cut: 2, fill: 2 });
const zAt = (p, x, y) => p.graded().surface.elevationAt(x, y);
const sum = (v, k) => v.items.reduce((s, it) => s + it[k], 0);

// ---------------------------------------------------------------------------------------------------------------------
section('One pad, by hand (the base case)');
{
  const p = site();
  p.change('pad', (s) => s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)));
  const v = p.volumes(0.5);
  // top 40 × 40 × 2 = 3200; four slopes, each a prism 40 long with a 4 × 2 triangle: 4 × 40 × 4 = 640; four corner fans
  const hand = 3200 + 640 + 4 * FAN;
  ok(near(v.fill, hand, 1.5) && near(v.cut, 0, 1e-9), 'fill ' + hand.toFixed(2) + ' by hand (grid 0.5): ' + v.fill.toFixed(2));
  ok(v.items.length === 1 && near(v.items[0].fill, v.fill, 1e-9), 'its row is the total');
  ok(!p.graded().items[0].shown, 'nothing overlaps it: nothing is hidden');
}

// ---------------------------------------------------------------------------------------------------------------------
section('Two pads that overlap: counted once, the higher order on top');
{
  const p = site();
  p.change('pads', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); s.pads.push(pad('p2', 'B', sq(70, 40, 110, 80), 104)); });
  // both tops cover x 70..80; B is drawn later, so with no order it is on top: 104 there
  ok(near(zAt(p, 75, 60), 104, 1e-6), 'no order: the later pad (B, 104) is on top where the tops overlap', zAt(p, 75, 60));
  let v = p.volumes(0.5);
  ok(near(sum(v, 'fill'), v.fill, 1e-6) && near(sum(v, 'cut'), v.cut, 1e-6), 'the rows add up to the total (shared ground counted once): ' + sum(v, 'fill').toFixed(3) + ' = ' + v.fill.toFixed(3));
  ok(near(sum(v, 'area'), v.area, 1e-6), 'and so do the plan areas');
  const rowA = v.items.find((x) => x.id === 'p1'), rowB = v.items.find((x) => x.id === 'p2');
  // B owns its whole outline: top 40 × 40 at 4 above the ground = 6400 at least
  ok(rowB.fill > 6400 && rowA.under === true && !rowB.under, 'B owns all of its outline; A is marked as lying under another object');
  // what is drawn of A: no piece of its daylight line or slope lines lies inside B's outline
  const g = p.graded(), A = g.items.find((x) => x.id === 'p1'), B = g.items.find((x) => x.id === 'p2');
  const insideB = (q) => pointInPoly(q.x, q.y, B.region);
  const mids = (runs) => runs.flatMap((r) => r.slice(1).map((q, i) => ({ x: (q.x + r[i].x) / 2, y: (q.y + r[i].y) / 2 })));
  ok(A.shown && A.shown.daylight.length >= 1 && mids(A.shown.daylight).every((q) => !insideB(q)), "A's daylight line is not drawn under B (" + A.shown.daylight.length + ' piece)');
  ok(A.shown.rays.length < A.rays.length && A.shown.rays.every((r) => !insideB({ x: (r.x0 + r.x) / 2, y: (r.y0 + r.y) / 2 })), "A's slope lines under B are not drawn (" + A.shown.rays.length + ' of ' + A.rays.length + ')');
  ok(!B.shown, 'B is on top: all of it is drawn');
  // 3D: A's own outline is not drawn where B covers it (it would hang in the air inside B's fill)
  const S3 = await imp('site3d.js'), sc = S3.buildSite3D(S3.siteInput(p), { exag: 1, color: 'single' }), PL = sc.lines.find((x) => x.key === 'pads');
  let hid = 0, segs = 0;
  for (let i = 0; i < PL.positions.length; i += 6) { if (PL.owners[PL.segOwner[i / 6]].id !== 'p1') continue; segs++; const mx = (PL.positions[i] + PL.positions[i + 3]) / 2 + sc.origin.x, my = (PL.positions[i + 1] + PL.positions[i + 4]) / 2 + sc.origin.y; if (mx > 66.1 && mx < 113.9 && my > 36.1 && my < 83.9 && insideB({ x: mx, y: my })) hid++; }
  ok(segs >= 3 && hid === 0, "3D: A's outline is drawn only outside B (" + segs + ' segments, none under B)');
  // order: A = 1 puts A on top (B stays 0)
  p.change('order', (s) => { s.merge = { order: { p1: 1 }, clips: [] }; });
  ok(near(zAt(p, 75, 60), 102, 1e-6), 'order A = 1: A (102) is on top there now', zAt(p, 75, 60));
  ok(p.graded().items.map((x) => x.id).join() === 'p2,p1', 'graded lowest first: B, then A');
  v = p.volumes(0.5);
  ok(near(sum(v, 'fill'), v.fill, 1e-6), 'the rows still add up to the total');
  const a2 = v.items.find((x) => x.id === 'p1');
  // A on top owns its whole outline again: at least its top, 40 × 40 × 2 = 3200 (its slopes over B's fill are cut, not fill)
  ok(a2.fill >= 3200 - 1e-6 && !a2.under && p.graded().items.find((x) => x.id === 'p2').shown, 'A owns its outline; now B has hidden parts');
  // A's slope toward B (x 80..84) now cuts into B's higher fill: the surface climbs from 102 at x = 80 at 2:1
  ok(near(zAt(p, 82, 60), 103, 1e-6), "A's side slope climbs into B's fill at 2:1 (103 at 2 out)", zAt(p, 82, 60));
  p.undo();
  ok(near(zAt(p, 75, 60), 104, 1e-6) && !p.state.merge, 'undo: B is on top again');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A clip boundary cut OUT of a pad (an existing structure in one corner)');
{
  const p = site();
  p.change('pad', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); (s.parcels ||= []).push({ id: 'r1', name: 'Structure', pts: sq(60, 60, 100, 100) }); });
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Structure', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: null }] }; });
  const g = p.graded(), A = g.items[0];
  ok(!A.problems.length && A.clip && near(A.clip.before, 48 * 48 - 4 * (16 - 12.5027), 0.01), 'the pad is graded; its outline before the clip: 48 × 48 less the four corner fans = ' + A.clip.before.toFixed(2));
  ok(near(zAt(p, 55, 55), 102, 1e-6) && near(zAt(p, 50, 70), 102, 1e-6), 'inside what is left the pad is at 102');
  ok(near(zAt(p, 70, 70), 100, 1e-6) && near(zAt(p, 61, 82), 100, 1e-6) && near(zAt(p, 82, 61), 100, 1e-6), 'inside the clip shape the ground is as it was (100): top, and both slopes');
  ok(near(zAt(p, 59.9, 70), 102, 1e-6) && near(zAt(p, 60.1, 70), 100, 1e-6), 'the surface steps at the clip edge: 102 at 0.1 inside, 100 at 0.1 outside');
  ok(near(zAt(p, 59.9, 82), 101, 1e-6), 'the top slope is cut square at the edge (101 half way down it, 0.1 inside)', zAt(p, 59.9, 82));
  const v = p.volumes(0.5);
  // top (40 × 40 − 20 × 20) × 2 = 2400; slopes: bottom 40 and left 40 whole (160 each), top and right 20 each left (80 each); three fans
  const hand = 2400 + 160 + 160 + 80 + 80 + 3 * FAN;
  ok(near(v.fill, hand, 1.5), 'fill ' + hand.toFixed(2) + ' by hand: ' + v.fill.toFixed(2));
  ok(near(v.items[0].fill, v.fill, 1e-9) && v.items[0].clip, 'the row is the total and says it is clipped');
  // plan area left: before − (the top 20 × 20, the two slope strips 20 × 4, the corner fan 12.5027)
  ok(near(A.clip.after, A.clip.before - (400 + 160 + 12.5027), 0.01) && A.clip.parts === 1 && A.clip.holes === 0, 'plan area left = before − 572.50: ' + A.clip.after.toFixed(2));
  ok(A.shown && A.shown.daylight.every((r) => r.every((q) => !(q.x > 60.01 && q.y > 60.01))), 'the daylight line is drawn only round what is left');
  // moving the shape moves the clip (the shape is the parcel)
  p.change('move', (s) => { s.parcels[0].pts = sq(70, 70, 100, 100); });
  ok(near(zAt(p, 65, 65), 102, 1e-6) && near(zAt(p, 75, 75), 100, 1e-6), 'the parcel is edited: the clip follows it');
  const v2 = p.volumes(0.5), hand2 = (1600 - 100) * 2 + 160 + 160 + 120 + 120 + 3 * FAN;
  ok(near(v2.fill, hand2, 1.5), 'fill ' + hand2.toFixed(2) + ' by hand: ' + v2.fill.toFixed(2));
  // the shape is deleted: the clip has nothing to cut with, the pad is whole
  p.change('gone', (s) => { s.parcels = []; });
  ok(near(p.volumes(0.5).fill, 3200 + 640 + 4 * FAN, 1.5) && !p.graded().items[0].clip, 'the parcel is deleted: the pad is whole again');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A hole: a clip shape wholly inside the pad');
{
  const p = site();
  p.change('pad', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); (s.features ||= []).push({ id: 'f1', name: 'Tank', pts: sq(55, 55, 65, 65).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }); });
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Tank', shape: { kind: 'feature', id: 'f1' }, mode: 'out', targets: ['p1'] }] }; });
  const g = p.graded(), A = g.items.find((x) => x.id === 'p1');
  ok(A.clip && A.clip.holes === 1 && near(A.clip.before - A.clip.after, 100, 1e-6), 'one hole of 10 × 10 = 100');
  ok(near(zAt(p, 60, 60), 100, 1e-6) && near(zAt(p, 50, 60), 102, 1e-6) && near(zAt(p, 70, 60), 102, 1e-6), 'ground (100) inside the hole, the pad (102) round it');
  ok(!pointInPoly(60, 60, A.region) && pointInPoly(50, 60, A.region) && pointInPoly(70, 60, A.region) && pointInPoly(60, 50, A.region) && pointInPoly(60, 70, A.region), 'the outline reads the hole as outside (a point-in-polygon test on one ring)');
  const v = p.volumes(0.5), hand = 3200 + 640 + 4 * FAN - 200;
  ok(near(v.fill, hand, 1.5), 'fill = the whole pad − 100 × 2 = ' + hand.toFixed(2) + ': ' + v.fill.toFixed(2));
}

// ---------------------------------------------------------------------------------------------------------------------
section('Built only INSIDE a shape (a skewed cut), and clips that name their objects');
{
  const p = site();
  // the skew shape lies on the pad's top: a parallelogram, base 20 (y = 45), height 30, pushed 10 to the right at the top
  const skew = [{ x: 45, y: 45 }, { x: 65, y: 45 }, { x: 75, y: 75 }, { x: 55, y: 75 }];
  p.change('pads', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); s.pads.push(pad('p2', 'B', sq(120, 40, 160, 80), 102)); (s.parcels ||= []).push({ id: 'r1', name: 'Skew', pts: skew }); });
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Skew', shape: { kind: 'parcel', id: 'r1' }, mode: 'in', targets: ['p1'] }] }; });
  const g = p.graded(), A = g.items.find((x) => x.id === 'p1'), B = g.items.find((x) => x.id === 'p2');
  ok(near(A.clip.after, 600, 1e-6), 'what is left of A: the parallelogram, 20 × 30 = 600', A.clip);
  // at y = 70 the left edge is at x = 45 + 10 × 25 / 30 = 53.33, the right edge at 73.33
  ok(near(zAt(p, 60, 60), 102, 1e-6) && near(zAt(p, 54, 70), 102, 1e-6) && near(zAt(p, 52.5, 70), 100, 1e-6) && near(zAt(p, 74, 70), 100, 1e-6) && near(zAt(p, 42, 42), 100, 1e-6), 'A stands only inside the skew shape; ground everywhere else it was');
  const v = p.volumes(0.1), rowA = v.items.find((x) => x.id === 'p1'), rowB = v.items.find((x) => x.id === 'p2');
  ok(near(rowA.fill, 1200, 3), 'A: 600 × 2 = 1200 (grid 0.1, a skew edge): ' + rowA.fill.toFixed(2));
  ok(!B.clip && near(rowB.fill, 3200 + 640 + 4 * FAN, 1.5), 'B is not named by the clip: whole, ' + rowB.fill.toFixed(2));
  ok(near(rowA.fill + rowB.fill, v.fill, 1e-6), 'rows = total');
  // a clip that leaves nothing
  p.change('away', (s) => { s.parcels[0].pts = sq(0, 100, 20, 120); });
  const g2 = p.graded(), A2 = g2.items.find((x) => x.id === 'p1');
  ok(A2.region === null && A2.clip.after === 0 && near(zAt(p, 60, 60), 100, 1e-6) && !p.volumes(0.5).items.some((x) => x.id === 'p1'), 'the shape misses the pad: nothing of A is built, and it has no volume row');
}

// ---------------------------------------------------------------------------------------------------------------------
section('One object clips another: a pad\'s outline cut out of the pad on top of it');
{
  const p = site();
  p.change('pads', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); s.pads.push(pad('p2', 'B', sq(70, 40, 110, 80), 104));
    s.merge = { order: { p1: 1 }, clips: [{ id: 'cl1', name: 'B keeps its top', shape: { kind: 'pad', id: 'p2' }, mode: 'out', targets: ['p1'] }] }; });
  // A is on top by order, but B's outline (x 70..110) is cut out of A: B's top shows again where they overlapped
  ok(near(zAt(p, 75, 60), 104, 1e-6) && near(zAt(p, 60, 60), 102, 1e-6), 'A is on top, yet B (104) stands inside its own outline; A (102) up to it');
  const A = p.graded().items.find((x) => x.id === 'p1');
  // A's top loses x 70..80 (10 × 40 = 400); its slopes beyond x = 70 go too
  ok(A.clip && A.clip.before - A.clip.after > 400 && !p.graded().items.find((x) => x.id === 'p2').clip, 'A lost at least the 400 of its top inside B; B is not clipped by its own outline');
  const v = p.volumes(0.5);
  ok(near(sum(v, 'fill'), v.fill, 1e-6), 'rows = total');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A skewed end cut from a square corridor');
{
  const p = site();
  p.change('road', (s) => {
    s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 190, y: 120, r: 0 }], pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 180, z: 101, L: 0 }], sampling: null,
      corridor: { on: true, lane: 5, laneSlope: 0, shoulder: 0.001, shoulderSlope: 0, cut: 2, fill: 2, step: 10 } });
    (s.parcels ||= []).push({ id: 'r1', name: 'Skew end', pts: [{ x: 0, y: 100 }, { x: 90, y: 100 }, { x: 110, y: 140 }, { x: 0, y: 140 }] });
  });
  const whole = p.volumes(0.25).fill;
  // lanes 5 + 5 (flat, 1 above the ground), 2:1 slopes 2 out: a section is 10 × 1 + 2 × ½ × 2 × 1 = 12 (the 0.001 shoulders add 0.002)
  ok(near(whole, 180 * 12.002, 180 * 12.002 * 0.004), 'the whole road: 180 × 12 = 2160 by hand: ' + whole.toFixed(1));
  ok(near(zAt(p, 150, 120), 101, 1e-6), 'the road stands at 101 at x = 150');
  p.change('clip', (s) => { s.merge = { order: {}, clips: [{ id: 'cl1', name: 'Skew end', shape: { kind: 'parcel', id: 'r1' }, mode: 'in', targets: ['a1'] }] }; });
  const C = p.graded().items.find((x) => x.id === 'a1');
  ok(C.clip && C.clip.parts === 1, 'the corridor is clipped to the skew shape');
  // the skew edge runs from (90, 100) to (110, 140): on the centre line (y = 120) it is at x = 100; at y = 124 at x = 102
  ok(near(zAt(p, 99, 120), 101, 1e-6) && near(zAt(p, 101, 120), 100, 1e-6) && near(zAt(p, 101.5, 124), 101, 1e-6) && near(zAt(p, 150, 120), 100, 1e-6), 'the road ends on the skew line: 101 before it, ground after');
  // left of the skew line the road runs from x = 10 to the line: its mean length is to x = 100 on the centre line = 90 (the section is symmetric)
  const v = p.volumes(0.25);
  ok(near(v.fill, 90 * 12.002, 90 * 12.002 * 0.006), 'the clipped road: 90 × 12 = 1080 by hand: ' + v.fill.toFixed(1));
  ok(C.shown?.lines && Object.values(C.shown.lines).flat().every((run) => run.every((q) => q.x <= 112)), 'its lines are drawn only inside the shape');
}

// ---------------------------------------------------------------------------------------------------------------------
section('The project file, and what cannot be trusted');
{
  const p = site();
  p.change('all', (s) => { s.pads.push(pad('p1', 'A', sq(40, 40, 80, 80), 102)); (s.parcels ||= []).push({ id: 'r1', name: 'S', pts: sq(60, 60, 100, 100) }); s.merge = { order: { p1: 2 }, clips: [{ id: 'cl7', name: 'S', shape: { kind: 'parcel', id: 'r1' }, mode: 'out', targets: null }] }; });
  const file = JSON.parse(JSON.stringify(p.toJSON()));
  ok(file.merge && file.merge.order.p1 === 2 && file.merge.clips[0].id === 'cl7', 'the file carries merge { order, clips }');
  const r = Project.fromJSON(JSON.parse(JSON.stringify(file)));
  ok(!r.notes.length && JSON.stringify(r.project.state.merge) === JSON.stringify(p.state.merge), 'opened again: the same order and clips');
  ok(near(r.project.volumes(0.5).fill, p.volumes(0.5).fill, 1e-9), 'and the same volume');
  ok(Number(r.project.nextId('cl').slice(2)) > 7, 'a new clip id does not reuse cl7');
  const q = new Project(); q.setPoints([{ n: '1', x: 0, y: 0, z: 1, d: '' }, { n: '2', x: 9, y: 0, z: 1, d: '' }, { n: '3', x: 0, y: 9, z: 1, d: '' }], 'g');
  ok(!('merge' in JSON.parse(JSON.stringify(q.toJSON()))), 'a project with no order or clip writes no merge key');
  const c = M.cleanMerge({ order: { p1: 'x', 'bad id!': 3, p2: 1e9, p3: 0, p4: 2.00049 }, clips: [null, { id: 'zz' }, { id: 'cl1', shape: { kind: 'hole', id: 'p1' } }, { id: 'cl2', name: 'a\u0000b', shape: { kind: 'pad', id: 'p1' }, mode: 'weird', targets: ['p2', 'p2', 7] }, { id: 'cl2', shape: { kind: 'pad', id: 'p1' } }] });
  ok(JSON.stringify(c) === JSON.stringify({ order: { p4: 2 }, clips: [{ id: 'cl2', name: 'a b', shape: { kind: 'pad', id: 'p1' }, mode: 'out', targets: ['p2'] }] }), 'cleanMerge keeps only what is well formed', c);
  ok(M.cleanMerge(null) === null && M.cleanMerge({ order: {}, clips: [] }) === null && M.cleanMerge('x') === null, 'nothing useful → no merge key');
  ok(M.clipsFor({ clips: [{ id: 'cl1', shape: { kind: 'pad', id: 'p1' }, mode: 'out', targets: null }] }, 'p1', () => sq(0, 0, 1, 1)) === null, 'an object is never clipped by its own outline');
}

// ---------------------------------------------------------------------------------------------------------------------
section('The pieces: keyhole and line runs');
{
  const ring = M.keyhole([sq(0, 0, 10, 10), sq(4, 4, 6, 6).reverse()]);
  // shoelace over the joined ring: the bridge runs out and back, so the area is 100 − 4 = 96
  ok(near(Math.abs(polyArea(ring)), 96, 1e-9) && !pointInPoly(5, 5, ring) && pointInPoly(2, 5, ring) && pointInPoly(8, 5, ring) && pointInPoly(5, 8, ring), 'keyhole: area 96, the hole is outside, all round it inside');
  const runs = M.splitRuns([{ x: -5, y: 5, z: 0 }, { x: 15, y: 5, z: 20 }], [sq(0, 0, 10, 10)], (x, y) => pointInPoly(x, y, sq(0, 0, 10, 10)));
  // the line enters at x = 0 (a quarter along: z = 5) and leaves at x = 10 (z = 15)
  ok(runs.length === 1 && near(runs[0][0].x, 0) && near(runs[0][0].z, 5) && near(runs[0][1].x, 10) && near(runs[0][1].z, 15), 'a line cut at an outline keeps its own elevation at the cuts');
  const outside = M.splitRuns([{ x: -5, y: 5 }, { x: 15, y: 5 }], [sq(0, 0, 10, 10)], (x, y) => !pointInPoly(x, y, sq(0, 0, 10, 10)), { trim: 0.05 });
  ok(outside.length === 2 && near(outside[0][1].x, -0.05) && near(outside[1][0].x, 10.05), 'the old ground\'s lines stop 0.05 short of a new outline');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
