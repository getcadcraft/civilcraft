#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-measure-mw736.mjs — Measure's MW.736 facts on both kernels (manifold and OpenCascade in Node): a spot on a face
 * carries the face's facts, the lengths round a flat face and its holes, both unit systems, the angles of a line to the
 * axes, height over the plate, and the arcs of a section cut (a tube with a slit). Every number is worked out by hand.
 *   node tools/partcraft-test/test-measure-mw736.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;

const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), K = await import(DEV + 'kernel.js');
const I = await import(DEV + 'i18n.js'), fs = await import('node:fs');
I.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });   // the real words
const ME = await import(DEV + 'measure.js'), MS = await import(DEV + 'measure-section.js');
const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
const oc = await occtInit({ print: () => {}, printErr: () => {} });
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

// Exact Solids (the add-on's kernel)
await import('./fixtures.mjs');
const { pathToFileURL } = await import('node:url');
const NURBS = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js'), { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js'), { buildExact } = await import(DEV + 'krn-build.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(NURBS));
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const KK = { N: NURBS, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: NURBS, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
const solids = (part) => buildExact(part, KK, { checkpoints: false });
const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' };
const make = (plane, depth, draw) => {
  const part = P.newPart('T'), sk = S.newSketch(); draw(sk);
  const s = P.addFeature(part, 'sketch', { plane, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth });
  return part;
};
const flatFaceAt = (r, axis, value) => {
  // the mesh triangles lying in a coordinate plane
  const m = r.mesh, out = [];
  for (let t = 0; t < m.indices.length / 3; t++) if ([0, 1, 2].every((k) => near(m.positions[m.indices[3 * t + k] * 3 + axis], value, 1e-4))) out.push(t);
  return out;
};

// ---------------------------------------------------------------- a 40 × 30 × 5 plate with holes of radius 4 and 6
const plate = make(top, 5, (sk) => { S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [10, 15], 4); S.addCircle(sk, [28, 15], 6); });
for (const [name, r] of [['exact', B.regenerateBrep(plate, oc)], ['solids', await solids(plate)], ['mesh', K.regenerate(plate, M)]]) {
  const y = r.stats.bbox.max[1];
  const face = r.faces?.findIndex((f) => f.type === 'plane' && near(f.at[1], y, 1e-6)) ?? -1;
  const pick = { kind: 'point', spot: true, local: [2, y, -2], ...(name !== 'mesh' ? { index: face } : { tris: flatFaceAt(r, 1, y) }) };
  const inf = ME.info(r, pick), L = inf.face.loops;
  const tol = name !== 'mesh' ? 0.005 : 0.5;
  ok(inf.face.type === 'plane' && L && L.inner.length === 2, `${name}: the top face has one outside and two holes (${JSON.stringify(L)})`);
  ok(L && near(L.outer, 140, tol), `${name}: outer boundary 140 (${L?.outer})`);
  ok(L && near(L.inner[0], 2 * Math.PI * 4, tol) && near(L.inner[1], 2 * Math.PI * 6, tol), `${name}: holes 2π·4 = ${(8 * Math.PI).toFixed(4)} and 2π·6 = ${(12 * Math.PI).toFixed(4)} (${L?.inner})`);
  ok(L && L.approximate === (name === 'mesh'), `${name}: approximate only where curves are facets (${L?.approximate})`);
  const rows = ME.infoRows(inf, null);
  ok(rows.filter(([k]) => /boundary/.test(k)).length === 3 && rows.some(([k, v]) => k === 'model.measure.row.above_plate' || (/plate/i.test(k) && /^5 mm$/.test(v))), `${name}: rows list the three boundaries and the height ${JSON.stringify(rows)}`);
}

// ---------------------------------------------------------------- both unit systems
{
  const U = (u) => ({ ...u, both: true });
  ok(ME.lengthWords(25.4, U({ unit: 'mm' })) === '25.4 mm (1 in)' || /^25\.4 mm \(1(\.0+)? in\)$/.test(ME.lengthWords(25.4, U({ unit: 'mm' }))), 'mm then inches: ' + ME.lengthWords(25.4, U({ unit: 'mm' })));
  ok(/^1(\.0+)? in \(25\.4 mm\)$/.test(ME.lengthWords(25.4, U({ unit: 'in' }))), 'a part in inches shows mm second: ' + ME.lengthWords(25.4, U({ unit: 'in' })));
  ok(/^2\.54 cm \(1(\.0+)? in\)$/.test(ME.lengthWords(25.4, U({ unit: 'cm' }))), 'cm then inches: ' + ME.lengthWords(25.4, U({ unit: 'cm' })));
  ok(/^1 ft \(304\.8 mm\)$/.test(ME.lengthWords(304.8, U({ unit: 'ft' }))), 'feet then mm: ' + ME.lengthWords(304.8, U({ unit: 'ft' })));
  ok(ME.lengthWords(25.4, { unit: 'mm' }) === '25.4 mm' && ME.lengthWords(25.4, null) === '25.4 mm', 'switched off: one system, as before');
  const rows = ME.pairRows({ distance: 25.4, delta: [25.4, 0, 0], p1: [0, 0, 0], p2: [25.4, 0, 0], method: 'exact' }, U({ unit: 'mm' }));
  ok(rows.filter(([, v]) => /mm/.test(v)).every(([, v]) => /in\)/.test(v)) && /in\)/.test(ME.asText(rows)), 'every length row of a pair, and the copied text, has both');
  ok(/in\)/.test(ME.pairRows({ distance: 3, method: 'facets' }, U({ unit: 'mm' }))[0][1]), 'an approximate distance has both too');
}

// ---------------------------------------------------------------- angles to the axes, and the plate
{
  const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
  const a = ME.axisAngles([c, s, 0]);
  ok(near(a[0], 30) && near(a[1], 60) && near(a[2], 90), 'a line at 30°: 30 to X, 60 to Y, 90 to Z ' + a);
  ok(ME.axisAngles([-c, -s, 0]).every((v, i) => near(v, a[i])), 'the direction along the line does not matter');
  const A = { kind: 'vertex' }, Bp = { kind: 'vertex' };
  const res = ME.pair(A, Bp, { p: [0, 0, 0] }, { p: [c * 10, s * 10, 0] });
  ok(res.axes && near(res.axes[0], 30) && ME.pairRows(res).filter(([k]) => /angle_to|Angle to/.test(k)).length === 3, 'two points give the three angles');
  const block = make(front, 5, (sk) => { const p = [[0, 0], [20 * c, 20 * s], [20 * c - 10 * s, 20 * s + 10 * c], [-10 * s, 10 * c]]; p.forEach((q, i) => S.addLine(sk, q, p[(i + 1) % 4])); });
  const r = B.regenerateBrep(block, oc);
  const e = r.edges.findIndex((x) => x.type === 'line' && near(x.len, 20, 1e-6) && Math.abs(x.b[1] - x.a[1]) > 5);
  const rows = ME.infoRows(ME.info(r, { kind: 'edge', index: e }), null).filter(([k]) => /angle_to|Angle to/.test(k));
  ok(e >= 0 && rows.length === 3 && rows[0][1] === '30°' && rows[1][1] === '60°' && rows[2][1] === '90°', 'a straight edge at 30° reads 30 against X and 60 against Y ' + JSON.stringify(rows));
  const under = ME.infoRows({ kind: 'point', p: [1, -5, 2] }, null);
  ok(under.length === 2 && /below_plate|Below plate/.test(under[1][0]) && under[1][1] === '5 mm', 'a point 5 under the plate reads "Below plate 5 mm" ' + JSON.stringify(under));
  ok(ME.infoRows({ kind: 'point', p: [1, 0, 2] }, null).length === 1, 'on the plate: no height row');
}

// ---------------------------------------------------------------- the height of a picked edge or body: its lowest point over the plate
{
  const box = make(top, 10, (sk) => S.addRect(sk, [0, 0], [20, 20]));
  const at = (y) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
  const height = (r, pick) => ME.infoRows(ME.info(r, pick), null).filter(([k]) => /above_plate|below_plate|Above plate|Below plate/.test(k)).map(([k, v]) => (/above|Above/.test(k) ? 'above ' : 'below ') + v).join();
  for (const [name, r] of [['exact', B.regenerateBrep(box, oc)], ['mesh', K.regenerate(box, M)]]) {
    const body = (y) => height(r, { kind: 'body', matrix: at(y) });
    ok(body(10) === 'above 10 mm', `${name}: a box raised 10 is 10 mm above the plate (${body(10)})`);
    ok(body(0) === '', `${name}: a box on the plate has no height row (${body(0)})`);
    ok(body(-4) === 'below 4 mm', `${name}: a box crossing the plate reads its lowest point, 4 mm below (${body(-4)})`);
    const b = ME.boundsOf(r.mesh, {}, at(10));
    ok(near(b.min[1], 10, 1e-5) && near(b.max[1], 20, 1e-5) && near(b.max[0] - b.min[0], 20, 1e-5), `${name}: bounds of the placed box ${JSON.stringify(b)}`);
  }
  const r = B.regenerateBrep(box, oc), ys = (e) => [e.a[1], e.b[1]];
  const topE = r.edges.findIndex((e) => ys(e).every((y) => near(y, 10, 1e-6))), upright = r.edges.findIndex((e) => Math.abs(e.b[1] - e.a[1]) > 5), foot = r.edges.findIndex((e) => ys(e).every((y) => near(y, 0, 1e-6)));
  ok(height(r, { kind: 'edge', index: topE, matrix: at(10) }) === 'above 20 mm', 'the top edge of the raised box is 20 mm up: ' + height(r, { kind: 'edge', index: topE, matrix: at(10) }));
  ok(height(r, { kind: 'edge', index: upright, matrix: at(10) }) === 'above 10 mm', 'an upright edge reads its lower end');
  ok(height(r, { kind: 'edge', index: foot }) === '', 'an edge on the plate has no height row');
  // a curve is as low as the lowest point it is drawn with: a circle of radius 5 standing with its centre 8 up
  const rod = B.regenerateBrep(make(front, 4, (sk) => S.addCircle(sk, [0, 8], 5)), oc), ring = rod.edges.findIndex((e) => e.type === 'circle');
  const low = ME.info(rod, { kind: 'edge', index: ring }).low;
  ok(ring >= 0 && low >= 3 - 1e-6 && low < 3.05, 'the circle edge: lowest drawn point about 3 (' + low + ')');
  ok(ME.plateWords(10) !== '' && ME.plateWords(0) === '' && ME.plateWords(-1e-6) === '' && ME.plateWords(undefined) === '', 'the label: nothing on the plate');
  ok(ME.plateWords(10, null) === '10 mm above the plate' && ME.plateWords(-4, null) === '4 mm below the plate' && /^1(\.0+)? in above the plate$/.test(ME.plateWords(25.4, { unit: 'in' })), 'the label words and units: ' + [ME.plateWords(10, null), ME.plateWords(-4, null), ME.plateWords(25.4, { unit: 'in' })].join(' / '));
}

// ---------------------------------------------------------------- the arcs of a section cut: a tube with a slit
{
  const R = 15, ri = 10, a = 5 * Math.PI / 180;
  const at = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
  const tube = make(top, 20, (sk) => {
    const oa = Math.PI + Math.asin(1 / R), ob = Math.PI + Math.asin(1 / ri), ca = Math.PI - Math.asin(1 / R), cb = Math.PI - Math.asin(1 / ri);   // a slit 2 wide, on the left
    S.addArc(sk, [0, 0], at(R, oa), at(R, ca));
    S.addArc(sk, [0, 0], at(ri, ob), at(ri, cb));
    S.addLine(sk, at(R, oa), at(ri, ob));
    S.addLine(sk, at(R, ca), at(ri, cb));
  });
  for (const [name, r] of [['exact', B.regenerateBrep(tube, oc)], ...(await solids(tube).then((r) => [['solids', r]], (e) => { if (e.why !== 'seam') throw e; console.log('  note Exact Solids hands this slit tube to the mesh kernel (seam), as the app does'); return []; })), ['mesh', K.regenerate(tube, M)]]) {
    const arcs = MS.sectionArcs(r, { n: [0, 1, 0], c: 7.3 }).sort((x, y) => x.r - y.r);
    const tol = name !== 'mesh' ? 1e-9 : 2e-4;
    ok(arcs.length === 2 && near(arcs[0].r, ri, tol) && near(arcs[1].r, R, tol), `${name}: inner arc radius 10 and outer 15 (${arcs.map((x) => x.r)})`);
    ok(arcs.length === 2 && arcs.every((x) => near(x.c[0], 0, 2e-4) && near(x.c[1], 7.3, 2e-4) && near(x.c[2], 0, 2e-4) && x.exact === (name !== 'mesh')), `${name}: centres on the axis at the cut ${JSON.stringify(arcs.map((x) => x.c))}`);
    if (arcs.length === 2) {
      const p = [R, 7.3, 0], q = MS.acrossOf(arcs[1], p);
      ok(near(q[0], -R, 2e-3) && near(q[2], 0, 1e-3), `${name}: the point across ${q}`);
      const inf = ME.info(r, { kind: 'arc', local: p, sect: { ...arcs[1], across: q } });
      const rows = ME.infoRows(inf, null), val = (k) => rows.find((x) => x[0].toLowerCase() === k)?.[1];
      ok(val('diameter') === '30 mm' || /^(29\.999|30)/.test(val('diameter') || ''), `${name}: rows say diameter 30 ${JSON.stringify(rows)}`);
      ok(rows.some((x) => /cut_fitted/.test(x[1]) || /facets/i.test(x[1])) === (name === 'mesh'), `${name}: "approximate" said only where fitted`);
    }
    // moved and turned part: the arcs follow the placement, in part coordinates
    const moved = MS.sectionArcs(r, { n: [0, 1, 0], c: 107.3 }, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 100, 0, 1]);
    ok(moved.length === 2, `${name}: a placed part is cut where it stands (${moved.length})`);
  }
  // a whole ring on Exact Solids: the arcs take the cylinders' own centre and radius
  const ring = await solids(make(top, 20, (sk) => { S.addCircle(sk, [0, 0], R); S.addCircle(sk, [0, 0], ri); }));
  const whole = MS.sectionArcs(ring, { n: [0, 1, 0], c: 7.3 }).sort((x, y) => x.r - y.r);
  ok(whole.length >= 2 && whole.every((x) => x.exact) && near(whole[0].r, ri) && near(whole[whole.length - 1].r, R), `solids: a ring's cut is exact (${whole.map((x) => [x.r, x.exact])})`);
  // a square hole has no arcs
  const sq = make(top, 5, (sk) => { S.addRect(sk, [0, 0], [20, 20]); S.addRect(sk, [5, 5], [15, 15]); });
  ok(MS.sectionArcs(K.regenerate(sq, M), { n: [0, 1, 0], c: 2 }).length === 0, 'straight outlines offer no arcs');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
