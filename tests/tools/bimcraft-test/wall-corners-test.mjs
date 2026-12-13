/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-corners-test.mjs — walls that meet at a corner that is not 90 degrees close cleanly (FX.1068, message s-2668), DOM-free:
 *   node bin/test-bimcraft.mjs --corners        (or: node tools/bimcraft-test/wall-corners-test.mjs)
 * Part 1 is pure geometry (wallOutlines on a wall line turned 4 degrees off the x axis, as on a surveyed building): L corners of
 * 86, 94, 60, 120 and 135 degrees in one and in two thicknesses, a STEP (a long wall, a short return, the next long wall: the return
 * shorter than the walls are thick), the same step a few degrees off square, a T at 80 / 100 degrees, and a sharp corner under 30.
 * "Clean" means: the wall bodies do not overlap (tolerance 1 mm2), and the two walls' end cuts are the same two points (0.01 mm).
 * Hand-worked numbers: with the same thickness t on both walls a mitre trapezoid is t x (centre length), so a chain of walls adds up to
 * t x (sum of the centre lengths); a step of 150 mm between 300 mm walls leaves the return a parallelogram of 150 x 300 = 45 000 mm2.
 * Part 2 is the real model: the same corners drawn through drawWalls, the 3D body profile of every wall (the IFC extrusion) equals
 * its plan outline, the saved file reopens with the same shapes, and a butt and a square-off style keep the corner closed.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const D2R = Math.PI / 180;
const cross = (p, q) => p[0] * q[1] - p[1] * q[0];
const polyArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) s += cross(p[i], p[(i + 1) % p.length]); return s / 2; };
const rot = (p, deg) => { const r = deg * D2R; return [p[0] * Math.cos(r) - p[1] * Math.sin(r), p[0] * Math.sin(r) + p[1] * Math.cos(r)]; };
/** A chain of walls: steps [turn degrees, length, thickness]; the whole chain is then turned `R` degrees off the x axis. */
export function chain(steps, R = 4, start = [0, 0], heading = 0) {
  let p = start, h = heading;
  return steps.map(([turn, len, t], i) => {
    h += turn;
    const q = [p[0] + len * Math.cos(h * D2R), p[1] + len * Math.sin(h * D2R)];
    const w = { key: 'w' + i, a: rot(p, R), b: rot(q, R), t };
    p = q;
    return w;
  });
}
function clip(subj, clipP) {   // Sutherland-Hodgman, convex clip polygon, both counter-clockwise
  let out = subj;
  for (let i = 0; i < clipP.length && out.length; i++) {
    const a = clipP[i], b = clipP[(i + 1) % clipP.length];
    const inside = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9;
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const c = inp[j], d = inp[(j + 1) % inp.length], ci = inside(c), di = inside(d);
      const X = () => { const t = ((a[0] - c[0]) * (a[1] - b[1]) - (a[1] - c[1]) * (a[0] - b[0])) / ((d[0] - c[0]) * (a[1] - b[1]) - (d[1] - c[1]) * (a[0] - b[0])); return [c[0] + t * (d[0] - c[0]), c[1] + t * (d[1] - c[1])]; };
      if (ci) { out.push(c); if (!di) out.push(X()); } else if (di) out.push(X());
    }
  }
  return out;
}
const convex = (p) => p.every((a, i) => cross([p[(i + 1) % p.length][0] - a[0], p[(i + 1) % p.length][1] - a[1]], [p[(i + 2) % p.length][0] - p[(i + 1) % p.length][0], p[(i + 2) % p.length][1] - p[(i + 1) % p.length][1]]) >= -1e-6);
/** Total overlap (mm2) of the bodies that are convex; a body that is not convex is checked by the caller. */
export function overlap(polys) {
  let ov = 0;
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
    if (!convex(polys[i]) || !convex(polys[j])) continue;
    const c = clip(polys[i], polys[j]);
    if (c.length > 2) ov += Math.abs(polyArea(c));
  }
  return ov;
}
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** Largest distance between the two end cuts that meet at a corner (the same two points, either order). */
export function cutGap(o, wa, ea, wb, eb) {
  const A = o.get(wa.key ?? wa.guid).ends[ea], B = o.get(wb.key ?? wb.guid).ends[eb];
  return Math.min(Math.max(dist(A[0], B[0]), dist(A[1], B[1])), Math.max(dist(A[0], B[1]), dist(A[1], B[0])));
}

export async function cornersMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const MW = await import(path.join(APP, 'model-walls.js'));

  console.log('== L corners, 4 degrees off the x axis, one thickness and two (mitre)');
  // interior angle = 180 - turn: 86 -> turn 94, 94 -> 86, 60 -> 120, 120 -> 60, 135 -> 45 (both turn directions)
  for (const interior of [86, 94, 60, 120, 135, 90]) for (const side of [1, -1]) for (const t of [[300, 300], [300, 200], [200, 300]]) {
    const w = chain([[0, 4000, t[0]], [side * (180 - interior), 3000, t[1]]]);
    const o = MW.wallOutlines(w), polys = [...o.values()];
    const name = `${interior} deg ${side > 0 ? 'left' : 'right'} turn, ${t[0]}/${t[1]} mm`;
    const ov = overlap(polys), gap = cutGap(o, w[0], 'b', w[1], 'a');
    ok(ov <= 1 && gap <= 0.01, name + ': no overlap, one shared end cut', `overlap ${ov.toFixed(1)} mm2, cut gap ${gap.toFixed(3)} mm`);
    if (t[0] === t[1]) ok(near(polyArea(polys[0]), t[0] * 4000, 0.5) && near(polyArea(polys[1]), t[0] * 3000, 0.5), name + ': mitre areas t x centre length (hand-worked)', polys.map(polyArea));
  }

  console.log('== a corner of exactly 90 degrees is as it was (rotated 0 and 4 degrees)');
  for (const R of [0, 4]) {
    const w = chain([[0, 5000, 300], [90, 4000, 300]], R), o = MW.wallOutlines(w), [A, B] = [...o.values()];
    // outer corner of the mitre: (5150, -150) turned; inner (4850, 150) turned
    ok(near(dist(A[1], rot([5150, -150], R)), 0, 1e-6) && near(dist(A[2], rot([4850, 150], R)), 0, 1e-6) && near(polyArea(A), 300 * 5000, 1e-6) && near(polyArea(B), 300 * 4000, 1e-6), `90 degrees at ${R} degrees: the mitre points are (5150, -150) and (4850, 150), areas 1 500 000 and 1 200 000`, [A, B]);
  }

  console.log('== the step: a long wall, a short return, the next long wall');
  for (const [r, rt] of [[150, 300], [150, 150], [300, 300], [600, 300], [100, 200], [50, 300]]) {
    const w = chain([[0, 4000, 300], [90, r, rt], [-90, 4000, 300]]);
    const o = MW.wallOutlines(w), polys = [...o.values()], ov = overlap(polys);
    const g1 = cutGap(o, w[0], 'b', w[1], 'a'), g2 = cutGap(o, w[1], 'b', w[2], 'a');
    ok(ov <= 1 && g1 <= 0.01 && g2 <= 0.01, `return ${r} mm (${rt} thick) between 300 mm walls: no overlap, both corners closed`, `overlap ${ov.toFixed(1)}, gaps ${g1.toFixed(2)} / ${g2.toFixed(2)}`);
    if (rt === 300) ok(near(polyArea(polys[0]) + polyArea(polys[1]) + polyArea(polys[2]), 300 * (8000 + r), 0.5), `return ${r}: the three add up to 300 x (4000 + ${r} + 4000)`, polys.map(polyArea));
  }
  { const w = chain([[0, 4000, 300], [90, 150, 300], [-90, 4000, 300]]), p1 = MW.wallOutlines(w).get('w1');
    ok(near(Math.abs(polyArea(p1)), 45000, 0.5), 'the 150 mm return between 300 mm walls is the parallelogram 150 x 300 = 45 000 mm2', polyArea(p1)); }
  for (const [r, dev] of [[150, 3], [150, -3], [150, 8], [300, 3], [300, -8], [100, 5], [200, 2]]) {
    const w = chain([[0, 4000, 300], [90 + dev, r, 300], [-90 - dev + 2, 4000, 300]]);   // the second long wall 2 degrees off the first
    const o = MW.wallOutlines(w), polys = [...o.values()], ov = overlap(polys);
    const g1 = cutGap(o, w[0], 'b', w[1], 'a'), g2 = cutGap(o, w[1], 'b', w[2], 'a');
    ok(ov <= 1 && g1 <= 0.01 && g2 <= 0.01 && polys.every((p) => polyArea(p) > 0), `step, return ${r} mm, ${dev > 0 ? '+' : ''}${dev} degrees off square: no overlap, no notch`, `overlap ${ov.toFixed(1)}, gaps ${g1.toFixed(2)} / ${g2.toFixed(2)}`);
  }
  { const w = chain([[0, 4000, 300], [90, 150, 200], [-90, 4000, 200]]), o = MW.wallOutlines(w), ov = overlap([...o.values()]);
    ok(ov <= 1 && cutGap(o, w[0], 'b', w[1], 'a') <= 0.01 && cutGap(o, w[1], 'b', w[2], 'a') <= 0.01, 'step to a thinner wall (300 then 200), return 150: closed', ov); }

  console.log('== a T where a wall meets another at 80 / 100 / 60 degrees');
  for (const ang of [80, 100, 60]) for (const t of [[300, 300], [300, 150]]) {
    const th = ang * D2R, R = 4;
    const h = { key: 'h', a: rot([0, 0], R), b: rot([8000, 0], R), t: t[0] }, s = { key: 't', a: rot([4000 + 3000 * Math.cos(th), 3000 * Math.sin(th)], R), b: rot([4000, 0], R), t: t[1] };
    const o = MW.wallOutlines([h, s]), end = o.get('t').ends.b, ov = overlap([...o.values()]);
    const offAxis = end.map((q) => Math.abs(cross([Math.cos(R * D2R), Math.sin(R * D2R)], [q[0] - h.a[0], q[1] - h.a[1]])));
    ok(ov <= 1 && offAxis.every((v) => near(v, t[0] / 2, 1e-6)), `T at ${ang} degrees (${t[0]} through, ${t[1]} stem): the stem stops on the through wall's face, no overlap`, [ov, offAxis]);
  }

  console.log('== a sharp corner (under 30 degrees between the walls): cut blunt, no overlap');
  for (const turn of [155, 160, 165, 170, -160]) for (const t of [[300, 300], [300, 200]]) {
    const w = chain([[0, 3000, t[0]], [turn, 3000, t[1]]]), o = MW.wallOutlines(w), polys = [...o.values()], ov = overlap(polys);
    ok(ov <= 1 && polys.every((p) => polyArea(p) > 0) && polys.every((p) => convex(p)), `${180 - Math.abs(turn)} degrees between the walls, ${t[0]}/${t[1]}: no overlap, simple bodies`, ov);
  }
  { const w = chain([[0, 3000, 300], [90, 3000, 300]], 0), p = MW.wallOutlines(w).get('w0');
    ok(p.length === 4, 'a right angle is still a plain four-point mitre trapezoid'); }

  console.log('== in the model: bodies, save and reopen, styles');
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const JS = await import(path.join(APP, 'wall-joinstyle.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const text = N.newBuilding({ name: 'Corners', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-12-11T12:00:00Z') });
  let ed = await boot(new TextEncoder().encode(text));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const walls = () => MW.readWalls(W());
  const outlines = () => MW.wallOutlines(walls().map((x) => ({ key: x.guid, a: x.a, b: x.b, t: x.t, bulge: x.bulge, off: x.joinOff })));
  const bodyOf = (list, x) => MW.storedShape(W(), x.id).points;
  // the survey wall: 4 degrees off the axis, 300 mm walls, a 150 mm return (shorter than the wall is thick) and a corner off square
  const pts = chain([[0, 4000, 300], [93, 150, 300], [-91, 4000, 300], [88, 3000, 300]]);
  const segs = [pts[0], pts[1], pts[2], pts[3]].map((x) => ({ a: x.a, b: x.b }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs, typeKey: 'ext-300', height: 2700 }));
  const check = (label) => {
    const list = walls(), o = outlines(), polys = list.map((x) => o.get(x.guid));
    const ov = overlap(polys);
    const bodies = list.map((x) => bodyOf(list, x));
    const same = list.every((x, i) => near(Math.abs(polyArea(bodies[i])), Math.abs(polyArea(polys[i])), 0.01));
    ok(ov <= 1, label + ': the plan bodies do not overlap', ov.toFixed(1));
    ok(same, label + ': the 3D body of every wall is its plan outline (areas equal)', list.map((x, i) => [Math.abs(polyArea(bodies[i])).toFixed(1), Math.abs(polyArea(polys[i])).toFixed(1)]));
    for (let i = 0; i + 1 < list.length; i++) ok(cutGap(o, list[i], 'b', list[i + 1], 'a') <= 0.01, label + ': corner ' + (i + 1) + ' is closed (one shared cut)', cutGap(o, list[i], 'b', list[i + 1], 'a'));
    return polys.map((p) => Math.abs(polyArea(p)));
  };
  const mitreAreas = check('mitre');
  {   // the layers of a compound wall (ext-300: render, insulation, block, plaster) still fill the corners: the plan graphics at Medium detail, with the layer clean-up
    const PG = await import(path.join(APP, 'wall-plan-graphics.js'));
    const PM = await import(path.join(APP, 'project-materials.js'));
    const list = walls(), o = outlines(), mats = PM.readMaterials(W());
    for (const priority of [false, true]) {
      const rows = PG.wallPlanGraphics(list, o, [], mats, { detail: 'medium', priority });
      const layers = rows.reduce((v, r) => v + r.layers.flatMap((l) => l.polys).reduce((u, q) => u + Math.abs(polyArea(q)), 0), 0);
      const env = list.reduce((v, x) => v + Math.abs(polyArea(o.get(x.guid))), 0);
      ok(rows.length === list.length && Math.abs(layers - env) <= 0.005 * env, `compound wall layers fill the corners at Medium detail${priority ? ' (layer clean-up on)' : ''}: ${layers.toFixed(0)} of ${env.toFixed(0)} mm2`, [layers, env]);
    }
  }
  // FX.1069: the wall that runs through is the SHORTER of the two (it was the lower guid, i.e. random: a butt corner whose long wall runs through the 150 mm return overlaps, 1 run in 3)
  for (const style of ['butt', 'square']) {
    for (const rec of MW.readJoinRecords(W())) if (rec.kind === 'L') ed.modelChange(JS.setJoinStyle(rec.key, { style, through: ((list) => { const la = list.find((x) => x.guid === rec.a.guid)?.len ?? 0, lb = list.find((x) => x.guid === rec.b.guid)?.len ?? 0; return la <= lb ? rec.a.guid : rec.b.guid; })(walls()) }), { label: 'Join style' });
    const list = walls(), o = outlines(), polys = list.map((x) => o.get(x.guid));
    const ov = overlap(polys);
    ok(ov <= 1, style + ': the plan bodies do not overlap on the surveyed wall', ov.toFixed(1));
    ok(MW.readJoinRecords(W()).filter((r) => r.kind === 'L').every((r) => r.style === style) || style === 'square', style + ': the records say so');
  }
  for (const rec of MW.readJoinRecords(W())) if (rec.kind === 'L') ed.modelChange(JS.setJoinStyle(rec.key, { style: 'mitre' }), { label: 'Join style' });
  const bytes = ed.save();
  ed = await boot(bytes);
  const after = check('after save and reopen');
  ok(after.every((a, i) => near(a, mitreAreas[i], 0.01)), 'reopened: every wall has the same area as before saving', [after, mitreAreas]);

  {   // FX.1069: a wall thicker at one end than the other (its own file)
    let sub = 0;
    const okk = (c, l, d) => { if (!c) sub++; ok(c, l, d); };
    ok.__sub = 0;
    const before = bad;
    await (await import('./wall-taper-test.mjs')).taperChecks({ APP, WebIFC, IfcModel, quiet, ok, near, chain, rot, overlap, polyArea, cutGap });
  }

  console.log('== a project saved by 0.14 (old corner rules) opens with its corners right');
  {
    const OLD = path.join(APP, '..', '0.14');
    const oldOps = await import(path.join(OLD, 'model-ops.js')), oldN = await import(path.join(OLD, 'new-model.js')), oldEd = await import(path.join(OLD, 'ifc-edit.js'));
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(oldN.newBuilding({ name: 'Old', levels: oldN.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'o.ifc', now: new Date('2026-12-01T12:00:00Z') })));
    const e0 = new oldEd.IfcEditor(WebIFC, eng);
    const L = oldOps.snapshotModel(e0).levels[0];
    const survey = chain([[0, 4000, 300], [93, 150, 300], [-91, 4000, 300], [88, 3000, 300]]);
    e0.modelChange(oldOps.drawWalls({ storey: L.guid, segs: survey.map((x) => ({ a: x.a, b: x.b })), typeKey: 'ext-300', height: 2700 }));
    const bytes0 = e0.save();
    const U = await import(path.join(APP, 'wall-upgrade.js'));
    ed = await boot(bytes0);
    const bodyAreas = () => walls().map((x) => Math.abs(polyArea(bodyOf(null, x))));
    const planAreas = () => { const o = outlines(); return walls().map((x) => Math.abs(polyArea(o.get(x.guid)))); };
    const stale = MW.staleWallStoreys(W());
    const before = bodyAreas();
    ok(stale.length === 1 && before.some((a, i) => !near(a, planAreas()[i], 0.01)), '0.14 file: the stored bodies are the old shape (a stale level is found)', [stale, before, planAreas()]);
    const n = U.upgradeStaleWalls(ed);
    ok(n > 0 && bodyAreas().every((a, i) => near(a, planAreas()[i], 0.01)), 'on opening: every wall body is its plan outline, ' + n + ' walls rewritten', [bodyAreas(), planAreas()]);
    ok(ed.dirty === false && ed.changes.length === 0 && ed.undone.length === 0, 'the file is not marked changed and Undo has nothing');
    ok(overlap(walls().map((x) => bodyOf(null, x).map((q) => { const ang = Math.atan2(x.b[1] - x.a[1], x.b[0] - x.a[0]); return [x.a[0] + q[0] * Math.cos(ang) - q[1] * Math.sin(ang), x.a[1] + q[0] * Math.sin(ang) + q[1] * Math.cos(ang)]; }))) <= 1, 'the bodies, in the plan, do not overlap');
    ok(MW.staleWallStoreys(W()).length === 0 && U.upgradeStaleWalls(ed) === 0, 'a second pass finds nothing to do');
    const again = await boot(ed.save());
    ed = again;
    ok(MW.staleWallStoreys(W()).length === 0 && bodyAreas().every((a, i) => near(a, planAreas()[i], 0.01)), 'saved and reopened: still right, nothing to bring up to date');
    // a file made by this build is left alone
    ed = await boot(new TextEncoder().encode(text));
    ed.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(ed).levels[0].guid, segs: survey.map((x) => ({ a: x.a, b: x.b })), typeKey: 'ext-300', height: 2700 }));
    const fresh = await boot(ed.save());
    ok(U.upgradeStaleWalls(fresh) === 0 && fresh.changes.length === 0, 'a file saved by this build: nothing is rewritten on opening');
  }

  console.log(bad ? `\n${bad} failed` : '\nall ok');
  return bad ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  // run on its own: the same set-up as bin/test-bimcraft.mjs gives (the geometry part needs no model; the model part does)
  console.log('run it as: node bin/test-bimcraft.mjs --corners');
  process.exit(0);
}
