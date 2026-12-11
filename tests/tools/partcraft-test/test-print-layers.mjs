#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-layers.mjs — 0.14 MW.239: the print check layer by layer (print-layers.js) on made-up meshes with known answers.
 *   node tools/partcraft-test/test-print-layers.mjs
 */
import { checkLayers, findingTriangles, cleanLimits, keptFrom, cleanKept, LAYER_DEFAULTS } from '../../public_html/assets/apps/partcraft/dev/print-layers.js';
import { weld, meshFromTriangles, printCheck } from '../../public_html/assets/apps/partcraft/dev/print3d.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + ' — got ' + a + ', want ' + b);

/** A closed solid from a convex or L-free polygon outline [[x, y]] (counter-clockwise) pulled from z0 to z1: fan caps. */
function prism(pts, z0, z1) {
  const t = [], n = pts.length, lo = (p) => [p[0], p[1], z0], hi = (p) => [p[0], p[1], z1];
  for (let i = 1; i < n - 1; i++) { t.push({ p: [lo(pts[0]), lo(pts[i + 1]), lo(pts[i])] }); t.push({ p: [hi(pts[0]), hi(pts[i]), hi(pts[i + 1])] }); }
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; t.push({ p: [lo(a), lo(b), hi(b)] }, { p: [lo(a), hi(b), hi(a)] }); }
  return t;
}
const box = (x0, y0, z0, x1, y1, z1) => prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1);
/** A solid of revolution from rings [[radius, z]] bottom to top, capped. */
function turned(rings, n = 96) {
  const t = [], at = ([r, z], i) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n), z];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
    t.push({ p: [at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1)] }, { p: [at(rings[k], i), at(rings[k + 1], i + 1), at(rings[k + 1], i)] });
  }
  const first = rings[0], last = rings[rings.length - 1];
  for (let i = 0; i < n; i++) { t.push({ p: [[0, 0, first[1]], at(first, i + 1), at(first, i)] }); t.push({ p: [[0, 0, last[1]], at(last, i), at(last, i + 1)] }); }
  return t;
}
const mesh = (...solids) => weld(meshFromTriangles(solids.flat()));
const run = (m, limits, opts) => checkLayers(m, limits, opts);
const kinds = (r) => r.findings.map((f) => f.kind).join(',');
const polyArea = (r, n = 96) => 0.5 * n * r * r * Math.sin(2 * Math.PI / n);

// ---- cube: exact areas, nothing listed
{
  const r = run(mesh(box(0, 0, 0, 20, 20, 20)));
  ok(r.count === 100 && !r.coarsened, 'cube: 100 layers of 0.2');
  near(r.areas[0], 400, 1e-9, 'cube: first layer area');
  near(r.areas[99], 400, 1e-9, 'cube: last layer area');
  near(r.com[0], 10, 1e-9, 'cube: center x');
  ok(r.findings.length === 0, 'cube lists nothing: ' + kinds(r));
  near(r.weakest.ratio, 1, 1e-9, 'cube: every layer as big as the average');
}
// ---- cone: areas follow the radius
{
  const m = mesh(turned([[10, 0], [2, 20]]));
  ok(printCheck(m).ok, 'cone fixture is closed');
  const r = run(m);
  for (const n of [0, 40, 99]) { const z = (n + 0.5) * 0.2; near(r.areas[n], polyArea(10 - 8 * z / 20), 1e-6, 'cone: area of layer ' + n); }
  ok(!r.findings.some((f) => f.kind === 'island' || f.kind === 'bridge'), 'cone: no mid-air, no bridge: ' + kinds(r));
}
// ---- hourglass: weakest at the waist
{
  const m = mesh(turned([[12, 0], [3, 20], [12, 40]]));
  ok(printCheck(m).ok, 'hourglass fixture is closed');
  const r = run(m);
  near(r.weakest.z, 20, 0.21, 'hourglass: weakest at the waist');
  near(r.weakest.area, polyArea(3 + 9 * 0.1 / 20), 0.05, 'hourglass: its area');
  ok(r.findings.some((f) => f.kind === 'weak') && !r.findings.some((f) => f.kind === 'island'), 'hourglass: warned as weak: ' + kinds(r));
  ok(!run(m, { weakRatio: 0.05 }).findings.some((f) => f.kind === 'weak'), 'hourglass: no warning under a smaller typed ratio');
  ok(findingTriangles(r.findings.find((f) => f.kind === 'weak'), m, r).length === 192, 'hourglass: the faces cut at the waist are the two bands of one side');
}
// ---- a plate, a post, an arm, and a block that hangs from the arm
{
  const solids = [box(0, 0, 0, 40, 20, 3), box(0, 5, 3, 5, 15, 25), box(5, 5, 20, 35, 15, 25), box(25, 5, 10, 35, 15, 20)];
  const m = mesh(...solids);
  const r = run(m, {}, { overlap: true });
  const isl = r.findings.filter((f) => f.kind === 'island');
  ok(isl.length === 1, 'hanging block: one mid-air piece: ' + kinds(r));
  near(isl[0]?.z, 10, 1e-9, 'hanging block: at 10.0 mm');
  near(isl[0]?.w, 10, 0.11, 'hanging block: 10 wide');
  near(isl[0]?.d, 10, 0.11, 'hanging block: 10 deep');
  const tris = findingTriangles(isl[0], m, r);
  ok(tris.length === 2, 'hanging block: its underside is painted (2 triangles), got ' + tris.length);
  const r01 = run(m, { height: 0.1 }, { overlap: true });
  near(r01.findings.find((f) => f.kind === 'island')?.z, 10, 1e-9, 'hanging block at 0.1 layers');
  ok(r01.count === 250, '0.1 mm gives twice the layers: ' + r01.count);
  // joined below: no island
  const joinedUp = run(mesh(...solids, box(25, 5, 3, 35, 15, 10)), {}, { overlap: true });
  ok(!joinedUp.findings.some((f) => f.kind === 'island'), 'joined below: not mid-air: ' + kinds(joinedUp));
}
// ---- bar standing and lying
{
  const up = run(mesh(box(0, 0, 0, 10, 10, 120)));
  const tip = up.findings.find((f) => f.kind === 'tip');
  ok(tip && tip.reason === 'tall', 'standing bar may tip over: ' + kinds(up));
  near(tip.ratio, 12, 1e-6, 'standing bar: height over width');
  const flat = run(mesh(box(0, 0, 0, 120, 10, 10)), { liftLength: 200 });
  ok(!flat.findings.length, 'lying bar lists nothing with a 200 mm limit: ' + kinds(flat));
  ok(!run(mesh(box(0, 0, 0, 120, 10, 10))).findings.some((f) => f.kind === 'tip'), 'lying bar does not tip');
  ok(!run(mesh(box(0, 0, 0, 10, 10, 120)), { tipRatio: 15 }).findings.length, 'typed tip limit respected');
}
// ---- center of mass outside the foot
{
  const arm = [box(0, 0, 0, 10, 10, 30), box(10, 0, 20, 60, 10, 30)];
  const r = run(mesh(...arm), {}, { overlap: true });
  ok(r.findings.some((f) => f.kind === 'tip' && f.reason === 'outside'), 'an arm far out: center of mass outside the first layer: ' + kinds(r));
  const short = run(mesh(box(0, 0, 0, 10, 10, 30), box(10, 0, 20, 12, 10, 30)), {}, { overlap: true });
  ok(!short.findings.some((f) => f.kind === 'tip'), 'a stub: inside: ' + kinds(short));
}
// ---- first layer may lift
{
  const sq = run(mesh(box(0, 0, 0, 150, 20, 3)));
  const l = sq.findings.find((f) => f.kind === 'lift');
  ok(l && l.sharp === 4, '150 × 20 strip: may lift with 4 sharp corners: ' + JSON.stringify(l));
  near(l.length, 150, 1e-6, 'strip: its length');
  const round = (r) => {
    const pts = [];
    for (const [cx, cy, a0] of [[150 - r, r, -90], [150 - r, 20 - r, 0], [r, 20 - r, 90], [r, r, 180]]) for (let i = 0; i <= 16; i++) {
      const a = (a0 + 90 * i / 16) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return run(mesh(prism(pts, 0, 3))).findings.find((f) => f.kind === 'lift');
  };
  const rd = round(5);
  ok(rd && rd.sharp === 0, 'rounded strip: still long, no sharp corners: ' + JSON.stringify(rd));
  ok(round(0.2).sharp === 4, 'a 0.2 mm rounding still counts as sharp');
  ok(!run(mesh(box(0, 0, 0, 90, 90, 3))).findings.length, 'a 90 mm square is under the 100 mm limit');
  const small = run(mesh(turned([[1, 0], [1, 5], [20, 6], [20, 8]])));
  ok(small.findings.some((f) => f.kind === 'lift' && f.share > 0 && f.share < 1 && !f.length), 'a small foot under a wide top: ' + JSON.stringify(small.findings.find((f) => f.kind === 'lift')));
}
// ---- bridges: a table, then the same with a short gap, and a gap the other way round
{
  const table = (gap, swap = false) => {
    const b = (x0, y0, z0, x1, y1, z1) => (swap ? box(y0, x0, z0, y1, x1, z1) : box(x0, y0, z0, x1, y1, z1));
    return run(mesh(b(0, 0, 0, 5, 20, 10), b(5 + gap, 0, 0, 10 + gap, 20, 10), b(0, 0, 10, 10 + gap, 20, 13)), {}, { overlap: true });
  };
  for (const swap of [false, true]) {
    const r = table(30, swap), br = r.findings.filter((f) => f.kind === 'bridge');
    ok(br.length === 1, 'table: one bridge (swap ' + swap + '): ' + kinds(r));
    near(br[0]?.z, 10, 1e-9, 'table: at the top\'s first layer');
    near(br[0]?.span, 30, 0.5, 'table: its span');
    ok(!r.findings.some((f) => f.kind === 'island'), 'table: the top is not mid-air');
  }
  ok(!table(8).findings.some((f) => f.kind === 'bridge'), 'an 8 mm gap is under the 10 mm limit');
  // a cantilever is not a bridge
  const c = run(mesh(box(0, 0, 0, 5, 20, 10), box(0, 0, 10, 40, 20, 13)), {}, { overlap: true });
  ok(!c.findings.some((f) => f.kind === 'bridge' || f.kind === 'island'), 'a cantilever is neither: ' + kinds(c));
  // a slot 40 long and 6 wide is bridged the short way
  const slot = run(mesh(box(0, 0, 0, 50, 5, 5), box(0, 11, 0, 50, 16, 5), box(0, 5, 0, 5, 11, 5), box(45, 5, 0, 50, 11, 5), box(0, 0, 5, 50, 16, 7)), {}, { overlap: true });
  ok(!slot.findings.some((f) => f.kind === 'bridge'), 'a long narrow slot is bridged the short way: ' + JSON.stringify(slot.findings.filter((f) => f.kind === 'bridge')));
}
// ---- limits, the cap and the time
{
  const l = cleanLimits({ height: 9, tipRatio: 'x', bridge: 25 });
  ok(l.height === LAYER_DEFAULTS.height && l.tipRatio === 5 && l.bridge === 25, 'limits outside their range keep the start value');
  const tallBar = run(mesh(box(0, 0, 0, 20, 20, 1000)), { height: 0.05 });
  ok(tallBar.coarsened && tallBar.count <= 1500 && tallBar.asked === 0.05 && Math.abs(tallBar.height / 0.05 - Math.round(tallBar.height / 0.05)) < 1e-9, 'a 1 m part at 0.05 is checked coarser: ' + tallBar.height + ' mm, ' + tallBar.count);
  const capped = run(mesh(box(0, 0, 0, 20, 20, 20)), {}, { maxLayers: 10 });
  ok(capped.count === 10 && capped.coarsened, 'the layer cap');
  const ball = [];
  for (let i = 0; i <= 120; i++) { const a = Math.PI * i / 120; ball.push([Math.max(0.5, 100 * Math.sin(a)), 100 - 100 * Math.cos(a)]); }
  const big = mesh(turned(ball, 240));
  const t0 = Date.now(), r = run(big, { height: 0.05 });
  console.log(`  time: ${big.indices.length / 3} triangles, 200 mm ball, ${r.count} layers (${r.height.toFixed(2)} mm): ${Date.now() - t0} ms`);
  ok(Date.now() - t0 < 20000, 'a 200 mm ball at 0.05 stays under 20 s');
}
// ---- kept with a part
{
  const r = run(mesh(box(0, 0, 0, 10, 10, 120)));
  const k = keptFrom(r);
  ok(k.height === 0.2 && k.items[0].kind === 'tip' && k.items[0].reason === 'tall', 'kept record');
  ok(JSON.stringify(cleanKept(JSON.parse(JSON.stringify(k)))) === JSON.stringify(k), 'kept record reads back the same');
  ok(cleanKept({ height: 0.2, items: [{ kind: '__proto__', z: 0 }, { kind: 'bridge', z: 1, span: 'x' }] }).items.length === 0 && cleanKept('x') === null, 'a damaged record is cleaned');
}

// ---- the part file: version 33 only with kept findings; older files open unchanged
{
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const part = P.newPart('Kept'), plain = P.toJSON(part);
  ok(JSON.parse(plain).version === 2 && !('printFindings' in P.readPart(plain)), 'a part with nothing kept stays version 2');
  part.printFindings = keptFrom(run(mesh(box(0, 0, 0, 10, 10, 120))));
  const text = P.toJSON(part);
  ok(JSON.parse(text).version === 33, 'kept findings: file version 33');
  ok(JSON.stringify(P.readPart(text).printFindings) === JSON.stringify(part.printFindings), 'kept findings read back');
}

console.log(`test-print-layers: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
