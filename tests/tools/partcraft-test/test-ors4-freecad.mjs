/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-freecad.mjs — 0.12 ORS4.5: opening .FCStd files in PartCraft (lib/fcstd, fcstd-*.js).
 * Part 1 uses hand-made fixtures (fcstd-fixtures.mjs). Part 2 runs only where real sample files are on this machine
 * (tmp/ors4-freecad/samples, from the parts library, CC BY 3.0, never committed; see docs/0.12-sessions/ors4-freecad.md).
 * Run by bin/test-partcraft.mjs; alone: node tools/partcraft-test/test-ors4-freecad.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as FX from './fcstd-fixtures.mjs';
import { expected, TARGETS } from '../fcstd/sync.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runFcstdTests({ ok, section, M, skip = (m) => console.log('  skip ' + m) }) {
  const FC = await import(DEV + 'fcstd/read.js');
  const MI = await import(DEV + 'meshimport.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const F = await import(DEV + 'fcstd-part.js');
  const CK = await import(DEV + 'fcstd-check.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));
  const mesh = (text, opts) => {
    const t = FC.tessellate(FC.parseBrep(text), opts);
    const s = t.solids[0], fixed = MI.repairMesh({ positions: s.positions, indices: s.indices });
    return { t, s, fixed, f: CK.facts(fixed.positions, fixed.indices) };
  };
  const polygonDeficit = (n) => (n / (2 * Math.PI)) * Math.sin(2 * Math.PI / n);   // inscribed n-gon area / circle area

  section('.FCStd (ORS4.5): the library copy');
  for (const [name, text] of expected()) ok(fs.readFileSync(path.join(TARGETS.partcraft, name), 'utf8') === text, `partcraft/dev/fcstd/${name} is the library's byte for byte`);

  section('.FCStd (ORS4.5): stored shapes (hand-made BREP text)');
  {
    const a = mesh(FX.prism({ w: 20, d: 10, h: 5 }));
    ok(a.t.faces === 6 && a.t.failed === 0 && a.fixed.report.closed && a.fixed.report.holesFilled === 0, 'a box: six faces, none lost, closed with no filling');
    ok(near(a.f.volume, 1000) && near(a.f.area, 700) && a.f.euler === 2 && a.f.shells === 1, `a box: volume 1000, area 700, one piece without holes (${a.f.volume}, ${a.f.area})`);
    ok(a.s.surfs.every((q) => q && q.type === 'plane'), 'a box keeps its six planes beside the triangles');
    const c = mesh(FX.cylinder({ r: 5, h: 10 }));
    const exact = Math.PI * 250;
    ok(c.fixed.report.closed && c.fixed.report.holesFilled === 0, 'a cylinder (a seam edge, two circles) closes');
    ok(c.f.volume < exact && c.f.volume > exact * polygonDeficit(48) - 1e-6, `a cylinder is facets inside the true surface: ${c.f.volume.toFixed(3)} of ${exact.toFixed(3)}`);
    ok(c.s.surfs.some((q) => q && q.type === 'cylinder' && near(q.r, 5)), 'its round face keeps the true cylinder');
    const h = mesh(FX.prism({ w: 40, d: 30, h: 8, hole: { x: 20, y: 15, r: 5 } }));
    const wanted = 40 * 30 * 8 - Math.PI * 25 * 8;
    ok(h.fixed.report.closed && h.f.euler === 0 && near(h.f.volume, wanted, 2e-3), `a holed plate: one through hole, volume ${h.f.volume.toFixed(2)} for ${wanted.toFixed(2)}`);
    const o = FC.tessellate(FC.parseBrep(FX.cylinder({ r: 5, h: 10, open: true })));
    ok(!MI.repairMesh({ positions: o.solids[0].positions, indices: o.solids[0].indices }).report.closed || o.solids[0].faces === 2, 'a shape with a face missing is not taken for a closed one without saying so');
    ok(FC.edgeLines(FC.parseBrep(FX.prism({ w: 20, d: 10, h: 5 }))).length === 12, 'a box has twelve numbered edges');
    ok(FC.faceEdges(FC.parseBrep(FX.prism({ w: 20, d: 10, h: 5 }))).every((l) => l.length === 4), 'and four of them on each face');
    // a location written as a composite: the pair listed last is outermost (turn a quarter about Z, then move along X)
    const loc = ['1\n 0 -1 0 0\n 1 0 0 0\n 0 0 1 0', '1\n 1 0 0 100\n 0 1 0 0\n 0 0 1 0', '2  1 1 2 1 0'];
    const m = mesh(FX.prism({ w: 20, d: 10, h: 5, locations: loc, rootLoc: 3 }));
    ok(near(m.f.min[0], 90) && near(m.f.max[0], 100) && near(m.f.min[1], 0) && near(m.f.max[1], 20), `a composite location is applied in order (x ${m.f.min[0]}…${m.f.max[0]}, y ${m.f.min[1]}…${m.f.max[1]})`);
    const FCB = await import(DEV + 'fcstd/brep.js');
    const u = FCB.unwrap([[0], [1], [2], [3], [4], [5]], null, [0, 1, 2, 3], [2, 2, 2, 2], 2, 1);
    ok(u.U.length === u.P.length + 3 && u.U.every((v, i) => !i || v >= u.U[i - 1]), 'a periodic spline unwraps to knots that fit its poles');
    const throwsCode = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
    const good = FX.prism({ w: 1, d: 1, h: 1 });
    ok(throwsCode(() => FC.parseBrep('hello'), 'ccfc.err.shape_bad'), 'text that is not a shape file is refused');
    ok(throwsCode(() => FC.parseBrep(good.slice(0, good.length / 2)), 'ccfc.err.shape_bad'), 'a cut shape file is refused');
    ok(throwsCode(() => FC.parseBrep(good.replace('Curves 12', 'Curves 999999999')), 'ccfc.err.shape_bad'), 'a count past the file is refused');
    ok(throwsCode(() => FC.parseBrep(good.replace(/\+1 0\n$/, '+999 0\n')), 'ccfc.err.shape_bad'), 'a reference outside the shapes is refused');
  }

  section('.FCStd (ORS4.5): a document with a feature list');
  const open = async (bytes, opts) => F.planImport(await F.readFcstdBytes(bytes), { M, name: 'plate', ...opts });
  {
    const { part, report } = await open(FX.plateDocument());
    ok(report.history && report.history.steps.map((s) => s.type).join() === 'PartDesign::Pad,PartDesign::Pocket', 'the pad and the pocket come as an editable history');
    ok(part.features.map((f) => f.type).join() === 'sketch,extrude,sketch,extrude' && part.features[3].op === 'cut' && part.features[3].end === 'through', 'sketch, extrude, sketch, cut through all');
    ok(part.features.map((f) => f.name).join() === 'Outline,Pad,Hole sketch,Pocket', 'features keep their names');
    ok(report.sketches.found === 2 && report.sketches.brought === 2 && report.sketches.relations >= 9, `both sketches, their relations kept (${report.sketches.relations} kept, ${report.sketches.relationsLeft} left)`);
    const re = K.regenerate(P.readPart(P.toJSON(part)), M);
    const wanted = 40 * 30 * 8 - Math.PI * 25 * 8;
    ok([...re.results.values()].every((r) => r.status === 'ok') && near(re.stats.volume, wanted, 2e-3), `saved and opened again it builds: volume ${re.stats.volume.toFixed(2)}`);
    // the sketch is a real one: change its width and the part follows
    const sk = part.features[0].sketch, dim = sk.constraints.find((c) => c.type === 'hdistance');
    ok(!!dim, 'the width is a dimension');
    if (dim) {
      dim.value = 50;
      const r = solveSketch(sk);
      const again = K.regenerate(part, M);
      ok(!r.conflicts.length && near(again.stats.volume, 50 * 30 * 8 - Math.PI * 25 * 8, 2e-3), `editing that dimension rebuilds the part (${again.stats.volume.toFixed(2)})`);
    }
    ok(report.notes.some((n) => n.key === 'ccfc.left.spreadsheet' && n.vars.n === 1), 'the spreadsheet is listed as not brought in');
  }
  {
    const { part, report } = await open(FX.plateDocument({ wrongPocket: true }));
    ok(!report.history && report.bodies[0].how === 'shape' && report.bodies[0].why.key === 'ccfc.why.end_differs' || report.bodies[0].why?.vars?.step === 'Pocket', `a history that does not match the stored shape is refused: ${JSON.stringify(report.bodies[0].why)}`);
    ok(part.features[0].type === 'import' && part.features.filter((f) => f.type === 'sketch').length === 2, 'the saved shape comes instead, with both sketches');
    const re = K.regenerate(part, M);
    ok([...re.results.values()].every((r) => r.status === 'ok') && re.stats.genus === 1, 'and it builds, hole and all');
  }
  {
    const hole = { name: 'Hole', type: 'PartDesign::Hole', props: { Shape: FX.props.shape('Hole.brp') } };
    const { report } = await open(FX.plateDocument({ extraStep: hole }));
    const why = report.bodies[0].why;
    ok(!report.history && why.key === 'ccfc.why.at_step' && why.vars.step === 'Hole' && why.vars.why.key === 'ccfc.why.step_type', 'a feature with no mapping stops the history and is named');
  }
  {
    const q = [0, 0, Math.SQRT1_2, Math.SQRT1_2];   // a quarter turn about Z
    const { part, report } = await open(FX.plateDocument({ bodyPlace: [[100, 20, 5], q] }));
    const re = K.regenerate(part, M), b = re.stats.bbox;
    // file (x, y, z) → here (x, z, −y); the plate turned and moved lies at x 70…100, y 20…60, z 5…13 in the file
    ok(!!report.history && near(b.min[0], 70, 1e-6) && near(b.max[0], 100, 1e-6) && near(b.min[1], 5, 1e-6) && near(b.max[1], 13, 1e-6) && near(b.min[2], -60, 1e-6) && near(b.max[2], -20, 1e-6), `a moved and turned body lands where the file puts it (${JSON.stringify(b)}) ${report.history ? '' : JSON.stringify(report.bodies[0].why)}`);
  }
  {
    const { part, report } = await open(FX.plateDocument(), { history: false });
    ok(!report.history && part.features[0].type === 'import' && report.bodies[0].why.key === 'ccfc.why.not_asked', '"Saved shapes only" brings the shape');
  }
  {
    const refuse = async (bytes, code) => { try { await open(bytes); return false; } catch (e) { return e.code === code; } };
    ok(await refuse(new TextEncoder().encode('not a zip at all, only some words here'), 'ccfc.err.not_zip'), 'a file that is not a zip is refused in words');
    ok(await refuse(FX.zip({ 'a.txt': 'x' }), 'ccfc.err.no_document'), 'a zip without a document is refused');
    ok(await refuse(FX.zip({ 'Document.xml': '<!DOCTYPE d [<!ENTITY a "b">]><Document/>' }), 'ccfc.err.xml_bad'), 'a document type declaration is refused');
    ok(await refuse(FX.zip({ 'Document.xml': FX.documentXml([]) }), 'ccfc.err.nothing'), 'an empty document says there is nothing to bring in');
    const bad = FX.zip({ 'Document.xml': FX.documentXml([{ name: 'A', type: 'Part::Feature', props: { Shape: FX.props.shape('A.brp') } }, { name: 'B', type: 'Part::Feature', props: { Shape: FX.props.shape('B.brp') } }]), 'A.brp': 'CASCADE Topology V1 broken'.padEnd(80, ' x'), 'B.brp': FX.prism({ w: 2, d: 2, h: 2 }) });
    const r = await open(bad);
    ok(r.part.features.length === 1 && r.report.left.some((l) => l.name === 'A' && l.why.key === 'ccfc.err.shape_bad'), 'one broken shape is listed and the others still come');
  }

  section('.FCStd (ORS4.5): every message has words');
  {
    const en = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
    const used = new Set();
    for (const f of ['fcstd-part.js', 'fcstd-ui.js', 'fcstd/brep.js', 'fcstd/read.js', 'fcstd/xml.js', 'fcstd/shape.js']) for (const m of fs.readFileSync(DEV + f, 'utf8').matchAll(/'(ccfc\.(?:err|why|ui|row|left)\.[a-z0-9_.]*[a-z0-9_])'/g)) used.add(m[1]);
    for (const m of fs.readFileSync(DEV + 'fcstd-part.js', 'utf8').matchAll(/'(ccfc\.note\.[a-z0-9_]+)'/g)) used.add(m[1]);
    for (const why of ['empty', 'box', 'volume', 'area', 'pieces', 'holes', 'surface']) used.add('ccfc.why.differs.' + why);
    const missing = [...used].filter((k) => !en[k]);
    ok(missing.length === 0 && used.size > 60, `${used.size} message keys, all in lang/en.json${missing.length ? ' except ' + missing.join(', ') : ''}`);
  }

  section('.FCStd (ORS4.5): real files on this machine');
  const SAMPLES = path.join(REPO, 'tmp/ors4-freecad/samples');
  if (!fs.existsSync(SAMPLES)) { skip('no real .FCStd samples here (tmp/ors4-freecad/samples): the real-file checks did not run'); return; }
  const manifest = JSON.parse(fs.readFileSync(path.join(SAMPLES, '../samples-manifest.json'), 'utf8'));
  const pick = ['s001.FCStd', 's005.FCStd', 's007.FCStd', 's009.FCStd'];
  for (const file of pick) {
    const row = manifest.find((m) => m.file === file);
    if (!row || !fs.existsSync(path.join(SAMPLES, file))) { skip(file + ' is not here'); continue; }
    const { part, report } = await open(new Uint8Array(fs.readFileSync(path.join(SAMPLES, file))));
    const re = K.regenerate(P.readPart(P.toJSON(part)), M);
    ok(!!report.history && [...re.results.values()].every((r) => r.status === 'ok') && re.stats.volume > 0, `${file} (${row.path}): history of ${report.history?.steps.length} steps, rebuilds, within ${report.history?.off.toFixed(3)} mm`);
  }
  // a second reader of the same shape text: occt-import-js (OpenCascade, LGPL), test only, never shipped
  let occt = null;
  try { const require = createRequire(path.join(REPO, 'tools/partcraft-test/package.json')); occt = await require('occt-import-js')(); } catch { occt = null; }
  if (!occt || typeof occt.ReadBrepFile !== 'function') { skip('occt-import-js is not installed: the second-reader comparison did not run'); return; }
  let compared = 0, agree = 0;
  const odd = [];
  for (const m of manifest) {
    if (compared >= 40) break;
    const f = path.join(SAMPLES, m.file);
    if (!fs.existsSync(f) || m.bytes > 150000) continue;
    const doc = await F.readFcstdBytes(new Uint8Array(fs.readFileSync(f)));
    for (const { obj } of FC.topShapes(doc).shapes.slice(0, 3)) {
      const text = await doc.shapeText(obj);
      if (!text || text.length > 120000 || compared >= 40) continue;
      const t = FC.tessellate(FC.parseBrep(text));
      if (t.solids.length !== 1 || t.loose) continue;
      const ours = MI.repairMesh({ positions: t.solids[0].positions, indices: t.solids[0].indices });
      if (!ours.report.closed) continue;
      const r = occt.ReadBrepFile(new TextEncoder().encode(text), { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0004, angularDeflection: 0.13 });
      if (!r.success) continue;
      const pos = [], idx = [];
      for (const q of r.meshes) { const base = pos.length / 3; for (const v of q.attributes.position.array) pos.push(v); for (const i of q.index.array) idx.push(base + i); }
      const a = CK.facts(ours.positions, ours.indices), b = CK.facts(pos, idx);
      compared++;
      const box = Math.max(...[0, 1, 2].map((k) => Math.max(Math.abs(a.min[k] - b.min[k]), Math.abs(a.max[k] - b.max[k]))));
      if (box <= 0.004 * b.diag && Math.abs(Math.abs(a.volume) - Math.abs(b.volume)) <= 0.01 * Math.abs(b.volume) + 1e-6) agree++;
      else odd.push(`${m.file} ${obj.name}: box off ${box.toFixed(3)}, volume ${a.volume.toFixed(1)} / ${b.volume.toFixed(1)}`);
    }
  }
  ok(compared >= 20 && agree >= compared * 0.95, `second reader: ${agree} of ${compared} real solids agree (box within 0.4% of size, volume within 1%)${odd.length ? ' — differ: ' + odd.join('; ') : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  const ok = (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  await runFcstdTests({ ok, section: (s) => console.log('\n== ' + s), M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
