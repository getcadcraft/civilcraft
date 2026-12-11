#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * swept-solid.mjs — known answers for Swept solid (0.14 MW.122; swept-solid.js). Lengths in metres.
 *   node tools/modelcraft-test/swept-solid.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 * The timing run at the triangle cap is heavy and is not here: swept-solid-time.mjs (run it on a workstation).
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boxTris } from './wood-joint.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const W = await import(pathToFileURL(path.join(APP, 'swept-solid.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Swept solid (0.14 MW.122)');
  const mm = 0.001, mm3 = 1e-9;
  const box = (lo, hi) => boxTris(lo.map((v) => v * mm), hi.map((v) => v * mm));
  const cube = box([0, 0, 0], [20, 20, 20]);
  const size = (tris) => [0, 1, 2].map((k) => { const v = tris.flat().map((p) => p[k]); return (Math.max(...v) - Math.min(...v)) / mm; });
  const same = (a, b, t = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  const v3 = (r) => r.volume / mm3;

  // 1: slid 30 along X
  let r = W.slideSolid(M, cube, [30 * mm, 0, 0]);
  ok(r.ok && W.isClosed(r.tris), 'slide 30 X: closed');
  ok(r.ok && same(size(r.tris), [50, 20, 20]) && close(v3(r), 20000, 1e-2), `slide 30 X: 50 x 20 x 20, ${r.ok ? v3(r).toFixed(4) : r.code} mm3`);
  // 2: slid by (30, 30, 0): a six-sided prism
  r = W.slideSolid(M, cube, [30 * mm, 30 * mm, 0]);
  ok(r.ok && W.isClosed(r.tris) && close(v3(r), 32000, 1e-2), `slide (30, 30, 0): ${r.ok ? v3(r).toFixed(4) : r.code} mm3, want 32000`);
  const corners = r.ok ? new Set(r.tris.flat().filter((p) => Math.abs(p[2]) < 1e-9).map((p) => p.map((x) => Math.round(x / mm)).join(','))) : new Set();
  ok(['0,0,0', '20,0,0', '50,30,0', '50,50,0', '30,50,0', '0,20,0'].every((k) => corners.has(k)), 'slide (30, 30, 0): the six corners of the base');
  ok(r.ok && !corners.has('50,0,0') && !corners.has('0,50,0'), 'slide (30, 30, 0): not the bounding box');
  // a negative and a slanted slide
  r = W.slideSolid(M, cube, [-30 * mm, 0, 0]);
  ok(r.ok && close(v3(r), 20000, 1e-2), 'slide -30 X: same volume');
  r = W.slideSolid(M, cube, [10 * mm, 20 * mm, 30 * mm]);
  ok(r.ok && W.isClosed(r.tris) && close(v3(r), 8000 + 400 * (10 + 20 + 30), 1e-2), 'slide (10, 20, 30): V + area x travel on three sides');
  // short slide (overlapping ends)
  r = W.slideSolid(M, cube, [5 * mm, 0, 0]);
  ok(r.ok && close(v3(r), 10000, 1e-2), 'slide 5 X: 25 x 20 x 20');
  // 3: an L (prism over the L outline) slid along X: the notch stays where the slide does not fill it
  const prism = (pts, h) => {
    const out = [], P = (p, z) => [p[0] * mm, p[1] * mm, z * mm];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; out.push([P(a, 0), P(b, 0), P(b, h)], [P(a, 0), P(b, h), P(a, h)]); }
    // the L is star-shaped from its first corner
    for (let i = 1; i + 1 < pts.length; i++) { out.push([P(pts[0], h), P(pts[i], h), P(pts[i + 1], h)], [P(pts[0], 0), P(pts[i + 1], 0), P(pts[i], 0)]); }
    return out;
  };
  const L = prism([[0, 0], [40, 0], [40, 10], [10, 10], [10, 40], [0, 40]], 5);   // area 700
  r = W.slideSolid(M, L, [10 * mm, 0, 0]);
  ok(r.ok && W.isClosed(r.tris) && close(v3(r), (700 + 40 * 10) * 5, 1e-2), `L slid 10: ${r.ok ? v3(r).toFixed(3) : r.code}, want ${(700 + 400) * 5}`);
  ok(r.ok && v3(r) < 50 * 40 * 5 - 1000, 'L slid 10: not the bounding box (the notch stays)');
  // a C slid across its mouth closes a cavity: the hole inside is kept
  const Cm = M.Manifold.cube([30 * mm, 30 * mm, 10 * mm]).subtract(M.Manifold.cube([20 * mm, 10 * mm, 20 * mm]).translate([10 * mm, 10 * mm, -5 * mm]));
  const g = Cm.getMesh(), P = (i) => [0, 1, 2].map((k) => g.vertProperties[i * g.numProp + k]);
  const ctris = []; for (let i = 0; i < g.triVerts.length; i += 3) ctris.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]);
  r = W.slideSolid(M, ctris, [0, 5 * mm, 0]);
  // outline 30 x 35 x 10; the mouth x 10..30 keeps y 15..20 empty
  ok(r.ok && W.isClosed(r.tris) && close(v3(r), (30 * 35 - 20 * 5) * 10, 0.05), `C slid 5 into its mouth: ${r.ok ? v3(r).toFixed(2) : r.code}, want ${(30 * 35 - 100) * 10}`);
  // 4: turned 90 deg about the Z line through a vertical edge: 20 x (400 + 200 pi) mm3
  const want = 20 * (400 + 200 * Math.PI);
  r = W.turnSolid(M, cube, [0, 0, 0], [0, 0, 1], 90);
  ok(r.ok && W.isClosed(r.tris), 'turn 90: closed');
  const rmax = 20 * Math.SQRT2;
  const n = Math.ceil((Math.PI / 2) / (2 * Math.acos(1 - 0.1 / rmax)));
  ok(r.ok && r.steps === n && n === 10, `turn 90: ${r.steps} steps by the sagitta rule (${n})`);
  ok(r.ok && r.gap / mm <= 0.1 && r.gap / mm > 0.05 && close(r.gap / mm, rmax * (1 - Math.cos(Math.PI / 4 / n)), 1e-6), `turn 90: gap reached ${r.ok ? (r.gap / mm).toFixed(4) : '-'} mm`);
  const e1 = r.ok ? Math.abs(v3(r) - want) : Infinity;
  ok(e1 < want * 0.01 && v3(r) < want, `turn 90: ${r.ok ? v3(r).toFixed(2) : r.code} mm3, hand value ${want.toFixed(2)}, within 1 % and under`);
  ok(r.ok && same(size(r.tris), [40, rmax, 20], 0.11), `turn 90: size ${r.ok ? size(r.tris).map((x) => x.toFixed(3)).join(' x ') : ''}`);
  // 5: a finer gap
  const f = W.turnSolid(M, cube, [0, 0, 0], [0, 0, 1], 90, { maxGap: 0.01 * mm });
  ok(f.ok && f.steps > r.steps && f.gap <= 0.01 * mm && Math.abs(v3(f) - want) < e1 / 5 && W.isClosed(f.tris), `gap 0.01: ${f.steps} steps, ${f.ok ? v3(f).toFixed(2) : f.code} mm3`);
  // the other way round, and about X and Y, and a tilted axis (the same turn seen in another frame): same volume
  const back = W.turnSolid(M, box([0, 0, 0], [20, 20, 20]), [0, 0, 0], [0, 0, -1], 90);
  ok(back.ok && close(v3(back), v3(r), 1e-1) && Math.min(...back.tris.flat().map((p) => p[1])) < -19 * mm, 'turn about -Z: goes the other way, same volume');
  const neg = W.turnSolid(M, cube, [0, 0, 0], [0, 0, 1], -90);
  ok(neg.ok && close(v3(neg), v3(r), 1e-1), 'turn -90: same volume');
  for (const [name, dir] of [['X', [1, 0, 0]], ['Y', [0, 1, 0]]]) { const q = W.turnSolid(M, cube, [0, 0, 0], dir, 90); ok(q.ok && W.isClosed(q.tris) && close(v3(q), v3(r), 1e-1), `turn about ${name}: same volume`); }
  const tilt = (p) => { const c = Math.cos(0.7), s = Math.sin(0.7); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
  const tl = W.turnSolid(M, cube.map((t) => t.map(tilt)), [0, 0, 0], tilt([0, 0, 1]), 90);
  ok(tl.ok && W.isClosed(tl.tris) && Math.abs(v3(tl) - v3(r)) < 2, `turn about a tilted axis: ${tl.ok ? v3(tl).toFixed(2) : tl.code}`);
  // a face that moves both ways (the axis side of a board off to one side): volume against a numeric integral
  const board = box([20, -10, 0], [40, 10, 20]);
  let area = 0;
  const r1 = Math.hypot(40, 10), N = 400000;
  for (let i = 0; i < N; i++) {
    const p = 20 + (r1 - 20) * (i + 0.5) / N;
    // the half angle the rectangle covers at radius p (a hole in the middle past p = 40 is filled by the 90 degree turn)
    const half = p < Math.hypot(20, 10) ? Math.acos(20 / p) : Math.asin(10 / p);
    area += p * (Math.PI / 2 + 2 * half) * (r1 - 20) / N;
  }
  const fb = W.turnSolid(M, board, [0, 0, 0], [0, 0, 1], 90, { maxGap: 0.1 * mm });
  ok(fb.ok && W.isClosed(fb.tris) && Math.abs(v3(fb) - area * 20) < area * 20 * 0.01, `board off the axis: ${fb.ok ? v3(fb).toFixed(1) : fb.code} mm3, integral ${(area * 20).toFixed(1)}`);
  // inner face x = 20: no corner may come nearer the axis than 20 less the gap, and none past the far radius
  const rad = fb.ok ? fb.tris.flat().map((p) => Math.hypot(p[0], p[1]) / mm) : [0];
  ok(fb.ok && Math.min(...rad) >= 20 - fb.outside / mm - 2e-3 && Math.max(...rad) <= r1 + 2e-3, `board: radii ${Math.min(...rad).toFixed(4)} to ${Math.max(...rad).toFixed(4)}`);
  // no point of a coarse result bulges past the gap on the inner face: sample the face centres
  const coarse = W.turnSolid(M, board, [0, 0, 0], [0, 0, 1], 90, { maxGap: 1 * mm });
  const inside = (p) => { // distance by which a point is outside the true swept space, in the plane
    const rr = Math.hypot(p[0], p[1]) / mm; if (rr < 20) return 20 - rr;
    if (rr > r1) return rr - r1;
    const a = Math.atan2(p[1], p[0]), half = rr < Math.hypot(20, 10) ? Math.acos(20 / rr) : Math.asin(10 / rr);
    const over = Math.max(-half - a, a - (Math.PI / 2 + half), 0); return over * rr;
  };
  let worst = 0;
  if (coarse.ok) for (const t of coarse.tris) for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5], [1, 0, 0]]) worst = Math.max(worst, inside([0, 1, 2].map((k) => w[0] * t[0][k] + w[1] * t[1][k] + w[2] * t[2][k])));
  ok(coarse.ok && worst <= coarse.outside / mm + 2e-3 && coarse.outside <= 2 * coarse.gap * (1 + 1e-9), `coarse turn (${coarse.steps} steps, gap ${(coarse.gap / mm).toFixed(3)}, outside ${(coarse.outside / mm).toFixed(3)}): ${worst.toFixed(3)} mm outside the true space at most`);
  // one piece, no stray inner shells
  for (const [name, q] of [['turn 90 cube', r], ['board', fb], ['coarse board', coarse], ['tilted', tl]]) {
    const idx = new Map(), par = [];
    const find = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    const vid = (p) => { const k = p.join(); let i = idx.get(k); if (i === undefined) { i = par.length; par.push(i); idx.set(k, i); } return i; };
    for (const t of q.ok ? q.tris : []) { const [a, b, c] = t.map(vid); par[find(b)] = find(a); par[find(c)] = find(a); }
    const shells = new Set(par.map((_, i) => find(i))).size;
    ok(shells === 1, `${name}: one shell (${shells}), ${q.ok ? q.tris.length : 0} triangles`);
  }
  // a door-sized board: how long, how many triangles
  const t0 = Date.now(), door = W.turnSolid(M, box([0, 0, 0], [600, 18, 700]), [0, 0, 0], [0, 0, 1], 95);
  ok(door.ok && W.isClosed(door.tris) && door.gap <= 0.1 * mm && door.outside <= 0.2 * mm + 1e-9, `door 600 x 18 x 700 turned 95: ${door.ok ? `${door.steps} steps, ${door.tris.length} triangles, ${Date.now() - t0} ms` : door.code}`);
  // the app keeps each result as an ordinary solid (a group of faces)
  const { Model, solidInfo } = await import(pathToFileURL(path.join(APP, 'model.js')));
  const slid = W.slideSolid(M, cube, [30 * mm, 30 * mm, 0]), tight = W.turnSolid(M, cube, [0, 0, 0], [0, 0, 1], 90, { maxGap: 0.01 * mm });
  for (const [name, q] of [['slide', slid], ['turn', r], ['turn gap 0.01', tight], ['board', fb], ['tilted', tl], ['door', door]]) {
    const m = new Model();
    let d = null;
    m.change('x', () => { d = W.keepSolid(m, q.tris, 'Swept'); });
    const i = d && solidInfo(d);
    ok(i && i.closed && Math.abs(i.volume - q.volume) <= q.volume * 1e-4, `${name}: kept as a solid (${d ? `${i.faces} faces` : 'refused'}, ${q.tris.length} triangles)`);
    if (name === 'slide') ok(i && i.faces === 8, 'slide: flat sides are single faces');
  }
  // curved and slanted shapes (where pieces touch and slivers form): closed, and kept so that Subtract can read it
  const mesh = (man) => { const g = man.getMesh(), P = (i) => [0, 1, 2].map((k) => g.vertProperties[i * g.numProp + k]); const out = []; for (let i = 0; i < g.triVerts.length; i += 3) out.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]); return out; };
  const PS = await import(pathToFileURL(path.join(APP, 'print-solid.js')));
  const tube = mesh(M.Manifold.cylinder(0.02, 0.02, 0.02, 48).subtract(M.Manifold.cylinder(0.03, 0.012, 0.012, 48)));
  const cyl = mesh(M.Manifold.cylinder(0.04, 0.01, 0.01, 64));
  const slant = mesh(M.Manifold.cube([0.03, 0.02, 0.01]).rotate([13, 27, 41]));
  for (const [name, q] of [['ring slid', W.slideSolid(M, tube, [0.03, 0, 0])], ['ring slid aslant', W.slideSolid(M, tube, [0.011, 0.023, 0.007])],
    ['cylinder turned 90', W.turnSolid(M, cyl, [0, 0, 0], [0, 0, 1], 90)], ['slanted box full turn', W.turnSolid(M, slant, [0, 0, 0], [0, 0, 1], 360)],
    ['cube turned 45, gap 0.01', W.turnSolid(M, cube, [0.01, 0.01, 0], [0, 0, 1], 45, { maxGap: 1e-5 })]]) {
    const m = new Model();
    let d = null, read = false;
    if (q.ok) m.change('x', () => { d = W.keepSolid(m, q.tris, 'Swept'); });
    if (d) { const iid = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); try { PS.booleanTris(M, [PS.placementTris(m, m.root, iid)], [], 'union'); read = true; } catch { read = false; } }
    ok(q.ok && W.isClosed(q.tris) && d && read, `${name}: ${q.ok ? `${q.tris.length} triangles, ${d ? (read ? 'a solid Subtract reads' : 'unreadable') : 'not kept'}` : q.code}`);
  }
  // a full turn, and more than a full turn
  const full = W.turnSolid(M, box([20, -10, 0], [40, 10, 20]), [0, 0, 0], [0, 0, 1], 360);
  const ring = Math.PI * (r1 * r1 - 400) * 20;
  ok(full.ok && W.isClosed(full.tris) && Math.abs(v3(full) - ring) < ring * 0.01, `turn 360: a ring, ${full.ok ? v3(full).toFixed(0) : full.code} mm3, hand value ${ring.toFixed(0)}`);
  const more = W.turnSolid(M, box([20, -10, 0], [40, 10, 20]), [0, 0, 0], [0, 0, 1], 500);
  ok(more.ok && close(v3(more), v3(full), 1), 'turn 500: the same as a full turn');
  // the step rule: cap and gap reached
  const cap = W.turnSteps(10, 360, 1e-9);
  ok(cap.steps === 360 && cap.gap > 1e-9 && close(cap.gap, 10 * (1 - Math.cos(Math.PI / 360)), 1e-12), 'steps capped at 360, the gap really reached is said');
  ok(W.turnSteps(0.01, 90, 1).steps === 2, 'a very loose gap still steps at most 45 degrees');
  // a mirrored (inside out) solid is read the right way
  r = W.slideSolid(M, cube.map((t) => [t[0], t[2], t[1]]), [30 * mm, 0, 0]);
  ok(r.ok && close(v3(r), 20000, 1e-2), 'inside-out triangles: read the right way out');
  // 6 and the guards
  const code = (x) => !x.ok && x.code;
  ok(code(W.slideSolid(M, cube.slice(2), [0.03, 0, 0])) === 'not-solid', 'open shell, slide: not-solid');
  ok(code(W.turnSolid(M, cube.slice(2), [0, 0, 0], [0, 0, 1], 90)) === 'not-solid', 'open shell, turn: not-solid');
  ok(code(W.slideSolid(M, cube, [0, 0, 0])) === 'zero-slide', 'no distance: refused');
  ok(code(W.turnSolid(M, cube, [0, 0, 0], [0, 0, 1], 0)) === 'zero-turn', 'angle 0: refused');
  ok(code(W.turnSolid(M, cube, [0, 0, 0], [0, 0, 0], 90)) === 'axis', 'axis of no length: refused');
  const many = new Array(W.SWEEP_MAX_TRIS + 1).fill(cube[0]);
  ok(code(W.slideSolid(M, many, [0.03, 0, 0])) === 'too-fine' && code(W.turnSolid(M, many, [0, 0, 0], [0, 0, 1], 90)) === 'too-fine', 'over 60000 triangles: too-fine');
  // far from the origin
  const at = [1000, -2000, 500];
  r = W.slideSolid(M, cube.map((t) => t.map((p) => p.map((x, i) => x + at[i]))), [30 * mm, 0, 0]);
  ok(r.ok && close(v3(r), 20000, 0.1), `a kilometre or two away: ${r.ok ? v3(r).toFixed(4) : r.code} mm3`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log(s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
