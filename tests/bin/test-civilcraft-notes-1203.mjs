#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-civilcraft-notes-1203.mjs — FX.776 (s-2407 test notes), DOM-free. node bin/test-civilcraft-notes-1203.mjs [--build dev]
 *  Numbers are worked by hand above each check. */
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
const FG = await imp('feature-grade.js');
const SM = await imp('surface-merge.js');
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; };
const flat0 = { elevationAt: () => 0 };   // ground at z = 0 everywhere
// An L-shaped line (0,0) -> (100,0) -> (100,100) at z = 3 on flat ground z = 0, a 3:1 slope down: every ray is 9 long.
const L = { id: 'f', pts: [{ x: 0, y: 0, z: 3 }, { x: 100, y: 0, z: 3 }, { x: 100, y: 100, z: 3 }], closed: false };

console.log('\nSlope to surface round an outside corner (Figure 4a)');
// Travelling east then north the line turns LEFT, so the right side (south and east) is the OUTSIDE of the corner.
const out = FG.slopeToSurface(L, flat0, { side: 1, slope0: 3 });
ok(!out.problem && out.missed === 0, 'outside: no problem, nothing missed', out);
// Corner fan: the daylight points that belong to the vertex (100,0) are all 9 from it (a rounded arc), 10 degrees apart (9 pieces).
const arc = out.pts.filter((p, i) => Math.hypot(out.base[i].x - 100, out.base[i].y) < 1e-9);
ok(arc.length >= 10, 'a fan of at least 10 rays at the corner (9 pieces of 10 degrees + both ends): ' + arc.length);
ok(arc.every((p) => near(Math.hypot(p.x - 100, p.y), 9, 1e-4)), 'every fan daylight point is exactly 9 from the corner (3 high x 3:1): an arc, not a mitre point');
ok(near(arc[0].x, 100, 1e-4) && near(arc[0].y, -9, 1e-4), 'the fan starts square to the first side at (100, -9)', arc[0]);
const last = arc[arc.length - 1];
ok(near(last.x, 109, 1e-4) && near(last.y, 0, 1e-4), 'and ends square to the second side at (109, 0)', last);
ok(!out.pts.some((p) => near(p.x, 109, 1e-3) && near(p.y, -9, 1e-3)), 'the sharp mitre point (109, -9) is gone');
// Area of the slope strip = 100x9 + 100x9 + the corner. The corner is a quarter disc of radius 9 cut in 9 chords of 10 degrees:
// 0.5 x 81 x 9 x sin(10 deg) = 63.2928...  (a true quarter disc is 63.617; the square mitre was 81).
const poly = FG.slopePolygon(out);
const fanArea = 0.5 * 81 * 9 * Math.sin(Math.PI / 18);
ok(poly && near(area(poly), 1800 + fanArea, 1e-3), 'the slope area is 1,800 + ' + fanArea.toFixed(3) + ' (was 1,881 with the square corner)', poly && area(poly));
ok(poly && area(poly) < 1800 + 63.617 + 1e-9, 'and never more than the true quarter disc (63.617)');

console.log('\nInside corner meets cleanly');
const inn = FG.slopeToSurface(L, flat0, { side: -1, slope0: 3 });
// The left side is the inside: the two daylight lines meet at the mitre point (91, 9) (9 in from both sides), one ray there.
const corner = inn.pts.filter((p, i) => Math.hypot(inn.base[i].x - 100, inn.base[i].y) < 1e-9);
ok(corner.length === 1 && near(corner[0].x, 91, 1e-4) && near(corner[0].y, 9, 1e-4), 'inside: one ray at the corner, ending at (91, 9)', corner);
// no daylight point doubles back past the corner: x never passes 91 on the first leg, y never below 9 on the second
ok(inn.pts.every((p) => (p.y > 8.999 && p.x < 91.001) || (p.x > 90.999 && p.y > 8.999)) && !inn.pts.some((p) => near(p.x, 95, 1e-6) && near(p.y, 9, 1e-6)), 'the rays that would run past the other leg\'s daylight line are left out');
const pin = FG.slopePolygon(inn);
// strip left of the line: 100 x 9 + 100 x 9 minus the 9 x 9 square counted twice = 1,800 - 81 = 1,719
ok(pin && near(area(pin), 1719, 1e-3), 'inside slope area = 1,719 (the two slopes cut each other)', pin && area(pin));

console.log('\nA straight line and a gentle bend are unchanged');
const S = { id: 's', pts: [{ x: 0, y: 0, z: 3 }, { x: 100, y: 0, z: 3 }], closed: false };
const sr = FG.slopeToSurface(S, flat0, { side: 1, slope0: 3 });
ok(sr.pts.length >= 2 && sr.pts.every((p) => near(p.y, -9, 1e-6)), 'a straight line: daylight 9 away along its whole length');

// ---------------------------------------------------------------------------------------------------------------------
console.log('\nClip boundaries: a clean cut (Figures 5a, 6a, 7a)');
const sqp = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  return p;
}
const pad = (id, name, ptsq, z) => ({ id, name, pts: ptsq, z, cut: 2, fill: 2 });
const distRing = (x, y, ring) => { let d = Infinity; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0; d = Math.min(d, Math.hypot(x - a.x - dx * u, y - a.y - dy * u)); } return d; };
{
  // Pad A 40..80 square at 102 on flat ground 100; a clip shape (a 10 x 10 square 50..60) cut OUT of it, inside the pad.
  const p = site();
  const hole = sqp(50, 50, 60, 60);
  p.change('t', (s) => { s.pads.push(pad('p1', 'A', sqp(40, 40, 80, 80), 102)); s.features.push({ id: 'f1', name: 'Hole', pts: hole.map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }); s.merge = { order: {}, clips: [{ id: 'cl1', name: 'C', shape: { kind: 'feature', id: 'f1' }, mode: 'out', targets: null }] }; });
  const g = p.graded().surface, z = (x, y) => g.elevationAt(x, y);
  ok(near(z(55, 55), 100) && near(z(45, 45), 102) && near(z(50.1, 55), 100, 1e-9) && near(z(49.9, 55), 102, 1e-9), 'the hole is exact: ground 100 inside the outline, the pad 102 right up to it (0.1 either side)', [z(55, 55), z(49.9, 55), z(50.1, 55)]);
  // vertices on the cut: a pad top is flat and so is the ground, so the edge needs only its corners and the few places the triangles of
  // the pad or of the 10 ft ground grid cross it. It used to carry one every 0.25 (40 ft / 120 is under the 0.25 floor): 2 lines x 40 = 80+.
  const { X, Y, tris, ox, oy } = g;
  let onCut = 0; for (let i = 0; i < X.length; i++) if (distRing(X[i] + ox, Y[i] + oy, hole) < 0.03) onCut++;
  ok(onCut <= 40, 'vertices on the cut edge: ' + onCut + ' (limit 40; the edge is 40 long and was given one every 0.25 before)', onCut);
  // no long thin triangle that is not the step: every triangle with a shortest height over 0.03 has an aspect (longest side^2 / 2A) under 40
  let worst = 0, wall = 0;
  for (const t of g.triangles()) { const e = [Math.hypot(t[0] - t[3], t[1] - t[4]), Math.hypot(t[3] - t[6], t[4] - t[7]), Math.hypot(t[6] - t[0], t[7] - t[1])], A = Math.abs((t[3] - t[0]) * (t[7] - t[1]) - (t[6] - t[0]) * (t[4] - t[1])) / 2, L = Math.max(...e); if (!(A > 1e-12)) continue; if (2 * A / L < 0.03) { wall++; continue; } worst = Math.max(worst, L * L / (2 * A)); }
  ok(worst < 40, 'no sliver outside the step: worst aspect ' + worst.toFixed(1) + ' (limit 40)', worst);
  // the edges drawn: none that crosses the step
  const E = SM.edgesNoWalls(g), all = g.edges();
  let rung = 0;
  for (let i = 0; i < E.length; i += 2) { const a = E[i], b = E[i + 1], da = distRing(X[a] + ox, Y[a] + oy, hole), db = distRing(X[b] + ox, Y[b] + oy, hole); if (da < 0.03 && db < 0.03 && Math.abs(g.Z[a] - g.Z[b]) > 1) rung++; }
  ok(E.length < all.length && rung === 0, 'drawn edges: ' + E.length / 2 + ' of ' + all.length / 2 + '; none runs across the step from the pad (102) to the ground (100)', [E.length, all.length, rung]);
  ok(wall > 0, 'the step is still in the surface (' + wall + ' triangles of it), so volumes and contours see it');
  // volume: top 40 x 40 x 2 less the hole 10 x 10 x 2, plus the slopes of the pad, as the merge test: the hole takes exactly 200 off
  const vAll = (() => { const q = site(); q.change('t', (s) => { s.pads.push(pad('p1', 'A', sqp(40, 40, 80, 80), 102)); }); return q.volumes(0.5).fill; })();
  const vClip = p.volumes(0.5).fill;
  ok(near(vAll - vClip, 200, 1.5), 'the hole takes 10 x 10 x 2 = 200 cu ft off the fill: ' + (vAll - vClip).toFixed(2), vAll - vClip);
}
{
  // Plan: Pad A 40..80 at 102; the clip shape 70..90 x 70..90 overlaps its top-right corner. The outline (160) loses the 10 + 10 inside the
  // shape: 140 is drawn. The slope lines and the daylight line were already cut; the outline, a design line and a corridor's returns were not.
  const p = site();
  p.change('t', (s) => {
    s.pads.push(pad('p1', 'A', sqp(40, 40, 80, 80), 102));
    s.features.push({ id: 'f1', name: 'Shape', pts: sqp(70, 70, 90, 90).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 });
    s.features.push({ id: 'f2', name: 'Lot', pts: sqp(100, 40, 130, 70).map((q) => ({ ...q, z: 103 })), closed: true, use: 'design', daylight: false, cut: 2, fill: 2 });
    s.merge = { order: {}, clips: [{ id: 'cl1', name: 'C', shape: { kind: 'feature', id: 'f1' }, mode: 'out', targets: ['p1'] }] };
  });
  const gi = p.graded().items, a = gi.find((x) => x.id === 'p1'), len = (runs) => runs.reduce((s, r) => s + r.slice(1).reduce((q, v, i) => q + Math.hypot(v.x - r[i].x, v.y - r[i].y), 0), 0);
  ok(a.shown?.outline && near(len(a.shown.outline), 140, 1e-6), 'the pad\'s outline is cut where the shape is: 160 - 20 = 140 drawn', a.shown?.outline && len(a.shown.outline));
  ok(!a.shown.outline.some((r) => r.some((q) => q.x > 70 + 1e-6 && q.y > 70 + 1e-6)), 'no outline point lies inside the shape');
  const lot = gi.find((x) => x.id === 'f2');
  ok(!lot.shown?.outline, 'a design line the clip does not apply to is drawn whole (no cut record)');
  // the same clip applied to every object, the lot moved to 80..110 x 80..110: its corner (80..90) is inside the shape (70..90), where
  // the outline runs 10 along y = 80 and 10 along x = 80: 120 - 20 = 100 is drawn
  p.change('t', (s) => { s.features.find((f) => f.id === 'f2').pts = sqp(80, 80, 110, 110).map((q) => ({ ...q, z: 103 })); s.merge.clips[0].targets = null; });
  const lot2 = p.graded().items.find((x) => x.id === 'f2'), lenAll = lot2.shown?.outline && len(lot2.shown.outline);
  ok(lot2.shown?.outline && near(lenAll, 100, 1e-6), 'a clipped design line is cut where the shape is: 120 - 20 = 100 drawn', lenAll);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
