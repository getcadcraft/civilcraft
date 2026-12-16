#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fillet-width.mjs — a fillet sized by its width (0.14 MW.136; design-features.js filletRadiusForWidth, kernel.js).
 * Mesh kernel only (the one the page ships with); the exact kernels are not run here.
 *   - the radius for a width at 60°, 90°, 120°, the refusal above 170°;
 *   - real rebuilds, the width measured on the built mesh: a box edge, the three upright edges of a 30-60-90 wedge, an
 *     inside corner, a 175° corner refused;
 *   - the file (round trip, version 9 only when used, an old radius fillet unchanged, bad values refused), a parameter
 *     driving the width, the script round trip, the history row's value.
 *   node tools/partcraft-test/test-fillet-width.mjs [--verbose]    (or runFilletWidthTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runFilletWidthTests({ ok, section, M = null, oc = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  const D = await import(DEV + 'design-features.js'), PP = await import(DEV + 'params-part.js'), PR = await import(DEV + 'params.js');
  const SC = await import(DEV + 'script.js'), TV = await import(DEV + 'tree-value.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const rad = (d) => d * Math.PI / 180;

  section('Fillet by width: the radius (0.14 MW.136)');
  ok(near(D.filletRadiusForWidth(3, rad(90)), 3 / Math.SQRT2, 1e-14), 'a box edge (90°): w / √2');
  ok(near(D.filletRadiusForWidth(3, rad(60)), 3 / Math.sqrt(3), 1e-14), '60°: w / (2 cos 30°)');
  ok(near(D.filletRadiusForWidth(3, rad(120)), 3, 1e-14), '120°: w');
  ok(near(D.faceAngle([1, 0, 0], [0, 1, 0]), rad(90), 1e-15) && near(D.faceAngle([0, -1, 0], [Math.sin(rad(60)), Math.cos(rad(60)), 0]), rad(60), 1e-14), 'the angle between faces from their outward normals');
  ok(D.filletRadiusForWidth(3, rad(170)) > 0, '170° is still taken');
  let why = '';
  try { D.filletRadiusForWidth(3, rad(175), 2); } catch (e) { why = e.message; }
  ok(/nearly in one plane/.test(why) && /Edge 2/.test(why), '175° is refused in words: ' + why);

  section('Fillet by width: real rebuilds, mesh kernel');
  /** A closed polygon on the top plane, extruded 20. */
  const prism = (pts) => {
    const part = P.newPart('Width'), sk = S.newSketch();
    const ids = pts.map(([x, y]) => S.addPoint(sk, x, y));
    ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length]));
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    return part;
  };
  /** The upright (along Y) straight edges, each with its plan position. */
  const uprights = (r) => r.edges.filter((e) => e.type === 'line' && near(Math.abs(e.b[1] - e.a[1]), 20, 1e-6));
  const at = (r, x, z) => uprights(r).find((e) => near(e.a[0], x, 1e-4) && near(e.a[2], z, 1e-4));
  const ref = (e) => ({ faces: [...e.faces], at: [...e.at] });
  /** The distance straight across round k: the farthest two points of its face, seen along the edge. */
  const across = (r, id, k) => {
    const fi = r.faces.findIndex((f) => f.name === `${id}.blend:${k}`);
    if (fi < 0) return NaN;
    const pos = r.mesh.positions, idx = r.mesh.indices, triFace = r.mesh.triFace, pts = [];
    const cyl = r.faces[fi], o = cyl.axis.o;   // only vertices on the cylinder: a cap triangle named with it does not count
    for (let i = 0; i < idx.length / 3; i++) if (triFace[i] === fi) for (let q = 0; q < 3; q++) { const v = idx[i * 3 + q]; if (Math.abs(Math.hypot(pos[v * 3] - o[0], pos[v * 3 + 2] - o[2]) - cyl.r) < 1e-3) pts.push([pos[v * 3], pos[v * 3 + 2]]); }
    let m = 0;
    for (const a of pts) for (const b of pts) m = Math.max(m, Math.hypot(a[0] - b[0], a[1] - b[1]));
    return m;
  };
  const status = (r, id) => r.results.get(id);

  const box = prism([[0, 0], [40, 0], [40, 30], [0, 30]]);
  let r = K.regenerate(box, M);
  const v0 = r.stats.volume;
  const fb = P.addFeature(box, 'fillet', { edges: [ref(uprights(r)[0])], r: 2, by: 'width', w: 3 });
  r = K.regenerate(box, M);
  ok(status(r, fb.id).status === 'ok' && near(status(r, fb.id).radii[0].r, 2.1213203435596424, 1e-6), `box edge, width 3: radius ${status(r, fb.id).radii?.[0]?.r}`);
  ok(near(across(r, fb.id, 0), 3, 1e-3), `box edge: ${across(r, fb.id, 0).toFixed(6)} mm across the built round`);
  const R = 3 / Math.SQRT2;
  ok(Math.abs((v0 - r.stats.volume) - R * R * (1 - Math.PI / 4) * 20) < 0.01 * R * R * 20, `box edge: ${(v0 - r.stats.volume).toFixed(4)} mm³ taken off`);

  // 30-60-90: right angle at (0,0), 30° at (60,0), 60° at (0, 60 tan 30°)
  const b = 60 * Math.tan(rad(30));
  const wedge = prism([[0, 0], [60, 0], [0, b]]);
  r = K.regenerate(wedge, M);
  const edges = uprights(r);
  ok(edges.length === 3, 'a wedge has three upright edges');
  const fw = P.addFeature(wedge, 'fillet', { edges: edges.map(ref), r: 2, by: 'width', w: 3 });
  const check = (w, label) => {
    r = K.regenerate(wedge, M);
    const res = status(r, fw.id);
    const radii = (res.radii || []).map((x) => x.r).sort((x, y) => x - y);
    const want = [w / (2 * Math.cos(rad(15))), w / (2 * Math.cos(rad(30))), w / (2 * Math.cos(rad(45)))];
    ok(res.status === 'ok' && radii.length === 3 && want.every((v, i) => near(radii[i], v, 1e-6)), `${label}: three radii ${radii.map((x) => x.toFixed(3)).join(', ')}`);
    const widths = [0, 1, 2].map((k) => across(r, fw.id, k));
    ok(widths.every((x) => near(x, w, 1e-3)), `${label}: each round measures ${widths.map((x) => x.toFixed(5)).join(', ')} mm across`);
  };
  check(3, 'wedge, width 3');
  wedge.params = PR.emptyParams();
  ok(PR.setVar(wedge.params, 'across', '4').ok && PR.setLink(wedge.params, PP.partAdapter, wedge, fw.id + '.w', 'across').ok, 'a parameter drives the width');
  PP.applyPartParams(wedge);
  check(4, 'parameter 4');
  PR.setVar(wedge.params, 'across', '2.5');
  PP.applyPartParams(wedge);
  check(2.5, 'parameter changed to 2.5');

  // an inside corner: an L, the re-entrant edge at (20, 10) in the sketch
  const ell = prism([[0, 0], [40, 0], [40, 10], [20, 10], [20, 30], [0, 30]]);
  r = K.regenerate(ell, M);
  const inner = uprights(r).find((e) => near(e.a[0], 20, 1e-4) && near(Math.abs(e.a[2]), 10, 1e-4));
  const lv = r.stats.volume;
  const fl = P.addFeature(ell, 'fillet', { edges: [ref(inner)], r: 2, by: 'width', w: 3 });
  r = K.regenerate(ell, M);
  ok(status(r, fl.id).status === 'ok' && near(status(r, fl.id).radii[0].r, R, 1e-6) && r.stats.volume > lv && near(across(r, fl.id, 0), 3, 1e-3), `inside corner: the same radius, material added (${(r.stats.volume - lv).toFixed(4)} mm³), ${across(r, fl.id, 0).toFixed(5)} across`);

  // 175° between two faces
  const flat = prism([[0, 0], [40, 0], [40, 20], [20, 20 + 20 * Math.tan(rad(2.5))], [0, 20]]);
  r = K.regenerate(flat, M);
  const ridge = uprights(r).find((e) => near(e.a[0], 20, 1e-4));
  const fv = r.stats.volume;
  const ff = ridge && P.addFeature(flat, 'fillet', { edges: [ref(ridge)], r: 2, by: 'width', w: 3 });
  r = K.regenerate(flat, M);
  ok(ff && status(r, ff.id).status === 'error' && /nearly in one plane/.test(status(r, ff.id).message) && near(r.stats.volume, fv, 1e-9), `175°: ${ff ? status(r, ff.id).message : 'no edge found'}; the part still builds`);

  if (oc) {
    // brep.js (OpenCascade in Node, not part of the app): the same function per edge; the Exact Solids add-on is not run here
    section('Fillet by width: brep.js');
    const B = await import(DEV + 'brep.js');
    const w2 = prism([[0, 0], [60, 0], [0, b]]);
    let x = B.regenerateBrep(w2, oc);
    const refs = x.edges.filter((e) => e.type === 'line' && near(Math.abs(e.b[1] - e.a[1]), 20, 1e-6)).map((e) => B.edgeRef(e));
    const fx = P.addFeature(w2, 'fillet', { edges: refs, r: 2, by: 'width', w: 3 });
    x = B.regenerateBrep(w2, oc);
    const got = (x.results.get(fx.id).radii || []).map((q) => q.r).sort((p, q) => p - q);
    ok(x.results.get(fx.id).status === 'ok' && got.length === 3 && near(got[0], 1.5529142706, 1e-8) && near(got[2], 2.1213203436, 1e-8), `wedge: three radii ${got.map((v) => v.toFixed(3)).join(', ')}`);
    const cyl = x.faces.filter((f) => f.name?.startsWith(fx.id + '.blend:')).map((f) => f.r).sort((p, q) => p - q);
    ok(cyl.length === 3 && cyl.every((v, i) => near(v, got[i], 1e-9)), 'the three round faces are cylinders of those radii');
    const round = prism([[0, 0], [40, 0], [40, 30], [0, 30]]);
    const sk = S.newSketch(); S.addCircle(sk, [20, 15], 5);
    const s2 = P.addFeature(round, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(round, 'extrude', { sketch: s2.id, depth: 30 });
    x = B.regenerateBrep(round, oc);
    const rim = x.edges.find((e) => e.type === 'circle');
    const fr = P.addFeature(round, 'fillet', { edges: [B.edgeRef(rim)], r: 1, by: 'width', w: 1 });
    x = B.regenerateBrep(round, oc);
    ok(x.results.get(fr.id).status === 'error' && /straight edge between two flat faces/.test(x.results.get(fr.id).message), 'a round edge: ' + x.results.get(fr.id).message);
  }

  section('Fillet by width: file, parameter, script, history row');
  const text = P.toJSON(wedge), j = JSON.parse(text);
  const back = P.readPart(text);
  const g = back.features.at(-1);
  ok(j.version === 9 && g.by === 'width' && g.w === 2.5, `saved as version ${j.version} and read back with Width ${g.w}`);
  const old = prism([[0, 0], [40, 0], [40, 30], [0, 30]]);
  r = K.regenerate(old, M);
  const fo = P.addFeature(old, 'fillet', { edges: [ref(uprights(r)[0])], r: 2 });
  const oj = JSON.parse(P.toJSON(old));
  const ob = P.readPart(P.toJSON(old)).features.at(-1);
  ok(oj.version === 2 && !('by' in ob) && !('w' in ob) && ob.r === 2, 'a radius fillet: version and fields as before');
  r = K.regenerate(old, M);
  ok(status(r, fo.id).status === 'ok' && status(r, fo.id).radii === undefined, 'and it builds by its radius');
  const refused = (change) => { const x = JSON.parse(text); Object.assign(x.features.at(-1), change); try { P.readPart(x); return ''; } catch (e) { return e.message; } };
  ok(/width/.test(refused({ w: 0 })) && /size by/.test(refused({ by: 'chord' })) && /cannot both/.test(refused({ r2: 4 })), 'a bad width, a bad "size by" and a width with a variable radius are refused');
  const scr = SC.partToScript(wedge).text;
  const made = SC.scriptToPart(scr);
  const part2 = made.part || made;
  const g2 = part2.features?.at(-1);
  ok(g2 && g2.by === 'width' && g2.w === 2.5, 'script round trip keeps Width' + (g2 ? '' : ': ' + JSON.stringify(made.errors || made).slice(0, 300)));
  if (g2) {
    PP.applyPartParams(part2);
    const a = K.regenerate(wedge, M), c = K.regenerate(part2, M);
    ok(near(a.stats.volume, c.stats.volume, 1e-6), `the script builds the same part (${c.stats.volume.toFixed(4)})`);
  }
  ok(TV.treeValue(g) === 'W 2.5' && TV.treeValue(ob) === 'R2', `history row: ${TV.treeValue(g)} / ${TV.treeValue(ob)}`);

  section('MW.653: the edges of a face, and their total length');
  const FE = await import(DEV + 'face-edges.js'), ME = await import(DEV + 'measure.js');
  const cube = prism([[0, 0], [40, 0], [40, 30], [0, 30]]);
  const built = K.regenerate(cube, M);
  const top = built.faces.findIndex((f) => f.type === 'plane' && near(f.n[1], 1, 1e-9));
  const got = FE.faceEdges(built, top);
  ok(got.edges.length === 4 && got.left === 0, `top face of a box: ${got.edges.length} edges, ${got.left} left out`);
  const all = P.addFeature(cube, 'fillet', { edges: got.edges.map((i) => ref(built.edges[i])), r: 2 });
  ok(K.regenerate(cube, M).results.get(all.id).status === 'ok', 'the fillet of those edges builds');
  const fake = { faces: [{ name: 'a', type: 'plane' }, { name: 'b', type: 'plane' }, { name: 'h', type: 'cylinder' }], edges: [{ faces: ['a', 'b'], type: 'line' }, { faces: ['a', 'h'], type: 'circle' }, { faces: ['b', 'h'], type: 'circle' }] };
  const holed = FE.faceEdges(fake, 0);
  ok(holed.edges.join() === '0' && holed.left === 1, 'a face with a hole: the round edge is counted as left out');
  ok(FE.faceEdges({ ...fake, exact: true }, 0).edges.join() === '0,1', 'the exact kernel takes the round one too');
  const total = ME.totalRows([10, 20, 30]);
  ok(total[0][0] === 'Total length (3 edges)' && total[0][1] === '60 mm', 'total length: ' + total[0].join(' = '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await runFilletWidthTests({
    oc,
    ok: (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } },
    section: (t) => console.log('\n== ' + t),
  });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
