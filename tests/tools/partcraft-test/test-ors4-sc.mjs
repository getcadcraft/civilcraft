#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-sc.mjs — 0.12 ORS4.46: the .sc / .solidcraft reader (lib/sc) and PartCraft's side of it (sc-part.js).
 *   Solids with known volumes, one for each surface and curve kind of the format (sc-fixtures.mjs): closed, right volume
 *   and area, closer as the tolerance tightens; exact STEP read back by native OpenCascade 7.9 (test-only, LGPL, from the
 *   venv): valid, volume to 1e-9. Packages: placements, colors, hidden bodies, mesh bodies, no saved model, another
 *   version, a wrong checksum, the plain form. Damaged and hostile files. The PartCraft assembly and part, built by the
 *   shipped mesh kernel. Where the owner's example is on this machine (never committed), every one of its bodies.
 *   node tools/partcraft-test/test-ors4-sc.mjs [--verbose] [--quick]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as FX from './sc-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/ors4-sc/test');
fs.mkdirSync(TMP, { recursive: true });
const VERBOSE = process.argv.includes('--verbose'), QUICK = process.argv.includes('--quick');   // --quick leaves the owner example out
let pass = 0, fail = 0, skipped = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const skip = (m) => { skipped++; console.log('  skip ' + m); };
const section = (t) => console.log('\n== ' + t);
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

const I18N = await import(DEV + 'i18n.js');
const EN = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
I18N.init({ locale: 'en', strings: EN });
const SC = await import(path.join(REPO, 'lib/sc/read.js'));
const { buildBody } = await import(path.join(REPO, 'lib/sc/build.js'));
const { writeStep } = await import(path.join(REPO, 'lib/sc/step.js'));
const SP = await import(DEV + 'sc-part.js');
const MI = await import(DEV + 'meshimport.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const open = (bytes) => SP.readScBytes(new Uint8Array(bytes));

section('the copies in PartCraft are the library');
for (const t of ['sc', 'nurbs']) {
  const r = spawnSync(process.execPath, [path.join(REPO, `tools/${t}/sync.mjs`), '--check', ...(t === 'sc' ? [] : ['partcraft'])], { encoding: 'utf8' });
  if (t === 'sc') ok(r.status === 0, 'tools/sc/sync.mjs --check: ' + r.stdout.trim());
  else ok(['step.js', 'curve.js'].every((f) => fs.readFileSync(path.join(REPO, 'lib/nurbs', f), 'utf8') === fs.readFileSync(DEV + 'nurbs/' + f, 'utf8')), 'the two cc-nurbs modules the STEP writer uses are the same in PartCraft');
}
{
  const codes = new Set();
  for (const f of ['read.js', 'body.js', 'binary.js', 'eval.js', 'cdt.js', 'tess.js', 'build.js', 'step.js']) for (const m of fs.readFileSync(path.join(REPO, 'lib/sc', f), 'utf8').matchAll(/'(ccsc\.[a-z_.]+)'/g)) codes.add(m[1]);
  for (const f of ['sc-part.js', 'sc-ui.js', 'assembly-ui.js']) for (const m of fs.readFileSync(DEV + f, 'utf8').matchAll(/'(ccsc\.[a-z0-9_.]+)'/g)) codes.add(m[1]);
  // the STEP writer's own reasons for leaving a body out are not shown one by one
  const missing = [...codes].filter((k) => !(k in EN) && !k.startsWith('ccsc.step.'));
  ok(!missing.length, `every one of ${codes.size} message codes has its English text${missing.length ? ': missing ' + missing.join(', ') : ''}`);
}

section('every surface and curve kind: closed, right size, closer at a tighter tolerance');
const made = {};
for (const [name, make] of Object.entries(FX.SOLIDS)) {
  const { solid, volume, area } = make();
  const bytes = FX.encodeBody(solid);
  const r = buildBody(bytes), fine = buildBody(bytes, { quality: 8 });
  made[name] = { bytes, volume, area };
  if (r.error || fine.error) { ok(false, `${name}: ${JSON.stringify(r.error || fine.error)}`); continue; }
  ok(r.closed && fine.closed && !r.failed.length && !fine.failed.length, `${name}: closed, no face failed (${JSON.stringify(r.failed)} open ${r.open} over ${r.over})`);
  ok(r.volume > 0 && rel(r.volume, volume) < 6e-3 && rel(r.area, area) < 4e-3, `${name}: volume ${r.volume.toFixed(3)} / ${volume.toFixed(3)}, area ${r.area.toFixed(3)} / ${area.toFixed(3)}`);
  const flat = name.startsWith('box');
  // area converges steadily; the volume of a torus does not (its inner chords add what its outer ones take away)
  ok(flat ? rel(fine.volume, volume) < 1e-12 : rel(fine.area, area) < rel(r.area, area) / 3 && rel(fine.volume, volume) < rel(r.volume, volume), `${name}: ${flat ? 'flat faces exact' : 'closer at a tighter tolerance'} (area ${rel(r.area, area).toExponential(1)} to ${rel(fine.area, area).toExponential(1)}, volume ${rel(r.volume, volume).toExponential(1)} to ${rel(fine.volume, volume).toExponential(1)})`);
}

section('exact STEP: read back by native OpenCascade 7.9');
const PY = path.join(HERE, 'venv/bin/python');
const HAVE_OCP = fs.existsSync(PY) && spawnSync(PY, ['-I', '-c', 'import OCP']).status === 0;
const OCP = fs.readFileSync(path.join(HERE, 'sc-ocp.py'), 'utf8');
const ocp = (files) => { const r = spawnSync(PY, ['-I', '-c', OCP, ...files], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(r.stderr.slice(-500)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
{
  const asked = [];
  for (const [name, m] of Object.entries(made)) {
    const d = await open(FX.makeDesign({ bodies: [{ name, bytes: m.bytes }] }));
    const out = writeStep(d, { name: 'fixture' });
    const cannot = /intersection|placed revolution/.test(name);
    if (cannot) { ok(out.bodies === 0 && out.skipped.length === 1 && /ccsc\.step\.(curve|surface)/.test(out.skipped[0].why.key), `${name}: not written to STEP (it cannot hold it exactly), and named`); continue; }
    const f = path.join(TMP, 'fx' + asked.length + '.step');
    fs.writeFileSync(f, out.text);
    ok(out.bodies === 1 && !out.skipped.length, `${name}: written`);
    asked.push([name, f, m]);
  }
  if (!HAVE_OCP) skip('cadquery-ocp missing in tools/partcraft-test/venv: validity and exact volume not checked');
  else ocp(asked.map((a) => a[1])).forEach((o, i) => {
    const [name, , m] = asked[i];
    ok(o.read && o.valid && o.solids === 1, `${name}: OpenCascade reads one valid solid`);
    ok(o.read && rel(o.volume, m.volume) < 1e-8 && rel(o.area, m.area) < 1e-8, `${name}: its volume ${o.volume?.toFixed(6)} and area are the closed forms`);
  });
}

section('a package: names, colors, hidden bodies, placements, a mesh body');
{
  const b = FX.encodeBody(FX.box().solid), tet = FX.encodeMeshSlice(FX.TETRA.positions, FX.TETRA.triangles, [0, 1, 0]);
  const design = FX.makeDesign({
    name: 'Placed', bodies: [{ name: 'Block', bytes: b, component: 0, faceNames: ['a', 'b', 'c', 'd', 'e', 'f'] }, { name: 'Pin', bytes: FX.encodeBody(FX.cylinder().solid), component: 5 }, { name: 'Scan', bytes: tet }, { name: 'Secret', bytes: b }],
    document: {
      features: [{ id: 1, name: 'A', type: 'box' }, { id: 2, name: 'B', type: 'cylinder', component: 5 }, { id: 3, name: 'C', type: 'import' }, { id: 4, name: 'D', type: 'box' }],
      components: [{ id: 5, name: 'PinPart' }],
      occurrences: [{ id: 7, component: 5, name: 'Pin:1', transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [100, 0, 0, 1]] }, { id: 8, component: 5, name: 'Pin:2', transform: [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [0, 200, 0, 1]] }],
      appearances: { bodies: { Block: { name: 'Custom', color: [200, 10, 20], opacity: 1 } }, faces: [{ body: 'Block', name: 'c', point: [0, 0, 0], look: { name: 'Custom', color: [1, 2, 3] } }], components: { 5: { name: 'Custom', color: [9, 9, 200] } } },
      visibility: { hidden_bodies: ['Secret'], hidden_occurrences: [[8]] },
    },
  });
  const d = await open(design);
  ok(d.cache.used && d.name === 'Placed' && d.program === '0.50.0', 'the saved model is read');
  const names = d.bodies.map((x) => x.name).join(' | ');
  ok(d.bodies.length === 5 && names.includes('Pin (Pin:2)'), `both placements of the pin come, named as the file's program names them: ${names}`);
  const by = (n) => d.bodies.find((x) => x.name === n);
  ok(by('Block').color.join() === '200,10,20' && by('Block').faceColors[0].face === 2 && by('Pin').color.join() === '9,9,200', 'body, component and face colors');
  ok(by('Secret').hidden && by('Pin (Pin:2)').hidden && !by('Pin').hidden && !by('Block').hidden, 'a hidden body and a hidden placement stay hidden');
  const res = await SP.buildAll(d);
  const at = (n) => res[d.bodies.indexOf(by(n))];
  ok(Math.abs(at('Pin').min[0] - 90) < 0.05 && Math.abs(at('Pin (Pin:2)').min[1] - 190) < 0.05, 'each placement sits where the design puts it');
  ok(at('Scan').form === 'mesh' && at('Scan').closed && Math.abs(at('Scan').volume - 1000 / 6) < 1e-9 && SP.bodyColor(by('Scan'), at('Scan')) === '#00ff00', 'a mesh body keeps its triangles and color');
  const plan = SP.planAssembly(d, res, d.name, 'placed.sc');
  const back = A.readAssembly(A.toJSON(plan.asm));
  ok(!plan.left.length && back.instances.length === 5 && back.instances.filter((i) => i.hidden).length === 2 && back.instances.find((i) => i.name === 'Block').color === '#c80a14', 'the assembly keeps names, colors and what is hidden through Save and Open');
  let built = true;
  for (const inst of back.instances) {
    const regen = K.regenerate(back.parts[inst.part].part, M, { checkpoints: false });
    const want = res[d.bodies.findIndex((x) => x.name === inst.name)].volume;
    if (!regen.stats || rel(regen.stats.volume, want) > 1e-4) { built = false; console.log('    ' + inst.name + ' ' + regen.stats?.volume + ' ' + want); }
  }
  ok(built, 'the mesh kernel builds every part to the same volume');
  const one = SP.planOnePart(d, res, d.name, 'placed.sc');
  const regen = K.regenerate(P.readPart(P.toJSON(one.part)), M, { checkpoints: false });
  ok(one.part.features.length === 3 && one.left.length === 2 && regen.stats.volume > 0, 'as one part: the shown bodies, the hidden ones named');
}

section('no saved model, another version, checksums, the plain form, newer numbers');
{
  const bytes = FX.encodeBody(FX.box().solid);
  const body = { name: 'Block', bytes };
  let d = await open(FX.makeDesign({ bodies: [body], cache: false }));
  ok(!d.bodies.length && d.cache.why.key === 'ccsc.cache.none' && d.features.length === 1, 'no saved model: said, with the feature list');
  d = await open(FX.makeDesign({ bodies: [body], manifest: { document: '0'.repeat(64) } }));
  ok(!d.bodies.length && d.cache.why.key === 'ccsc.cache.other_document', "solids that belong to another document are not shown");
  d = await open(FX.makeDesign({ bodies: [body], manifest: { payload: '0'.repeat(64) } }));
  ok(!d.bodies.length && d.cache.why.key === 'ccsc.cache.bad_payload', 'damaged solids are not shown');
  const old = Buffer.from(bytes); old.write('SCBREP04');
  d = await open(FX.makeDesign({ bodies: [{ name: 'Old', bytes: old }], manifest: { format: 'solidcraft-model-cache/4' } }));
  ok(!d.bodies.length && d.cache.why.key === 'ccsc.cache.body_version' && d.cache.why.vars.version === 'SCBREP04', 'an older body layout is named');
  d = await open(FX.makeDesign({ bodies: [body], format: 99, manifest: { format: 'solidcraft-model-cache/11' } }));
  ok(d.bodies.length === 1 && d.format.newer && d.notes.some((n) => n.key === 'ccsc.note.newer') && d.notes.some((n) => n.key === 'ccsc.note.cache_version'), 'newer numbers with the known body form: read, and said');
  const step = fs.readFileSync(path.join(REPO, 'fixtures/step/box.step'), 'utf8');
  d = await open(Buffer.from(JSON.stringify({ format: 'solidcraft/20', name: 'Plain', units: 'mm', features: [{ id: 1, name: 'In', type: 'import', step }, { id: 2, name: 'Tet', type: 'import', meshes: [{ name: 'tet', ...FX.TETRA }] }, { id: 3, name: 'Round', type: 'fillet' }] })));
  const got = await SP.importBodies(d);
  ok(d.form === 'json' && d.cache.why.key === 'ccsc.cache.plain_json' && d.features.length === 3 && got.bodies.length === 2 && got.bodies.every((x) => x.closed), 'the plain form: the feature list, and its imported STEP and mesh');
  const sha = (await import('node:crypto')).createHash('sha256');
  const mesh = Buffer.alloc(24 + 12 * 8 + 12 * 4); mesh.write('SCMESH01'); mesh.writeBigUInt64LE(12n, 8); mesh.writeBigUInt64LE(12n, 16);
  FX.TETRA.positions.flat().forEach((x, i) => mesh.writeDoubleLE(x, 24 + i * 8)); FX.TETRA.triangles.flat().forEach((x, i) => mesh.writeUInt32LE(x, 120 + i * 4));
  const ref = 'blobs/' + sha.update(mesh).digest('hex') + '.mesh';
  d = await open(FX.makeDesign({ document: { features: [{ id: 1, name: 'M', type: 'import', meshes: [{ name: 'blob', mesh_blob: ref }] }] }, extra: [[ref, mesh]] }));
  const m = await SP.importBodies(d);
  ok(m.bodies.length === 1 && m.bodies[0].closed, 'an imported mesh stored in the package comes');
}

section('damaged and hostile files: refused or the body named, never a crash or a silent drop');
{
  const bytes = made.torus.bytes;
  let clean = 0, tries = 0;
  const one = (b) => { tries++; try { const r = buildBody(b); if (r.error ? /^ccsc\./.test(r.error.code) : true) clean++; } catch { /* a throw counts as a failure */ } };
  for (let n = 0; n < 60; n++) one(bytes.subarray(0, Math.floor(bytes.length * n / 60)));
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let n = 0; n < 250; n++) { const b = Buffer.from(bytes); for (let k = 0; k <= n % 4; k++) b[8 + rnd(b.length - 8)] ^= 1 << rnd(8); one(b); }
  ok(clean === tries, `${tries} cut-off and bit-flipped bodies: each answers with triangles or a reason (${clean}/${tries})`);
  const code = (solid) => buildBody(FX.encodeBody(solid)).error?.code;
  const bad = (f) => { const s = FX.box().solid; f(s); return code(s); };
  ok(bad((s) => { s.faces[0].loops[0].edges[0].edge = 9999; }) === 'ccsc.err.bad_record', 'an index past the end');
  ok(bad((s) => { s.faces[0].surface.kind = 'mystery'; }) === 'ccsc.err.surface_kind', 'an unknown surface kind is named');
  ok(bad((s) => { s.edges[0].curve = { kind: 'spline', knots: [0, 0, 1, 0.5], points: [[0, 0, 0], [1, 0, 0]] }; }) === 'ccsc.err.bad_record', 'knots out of order');
  ok(bad((s) => { s.version = 9; }) === 'ccsc.err.body_version', 'another geometry version');
  const huge = Buffer.concat([Buffer.from('SCBREP05'), Buffer.from([7, 255, 255, 255, 127])]);
  ok(buildBody(huge).error?.code === 'ccsc.err.budget', 'a count of two billion items is refused before anything is made');
  const deep = Buffer.concat([Buffer.from('SCBREP05'), Buffer.from(Array.from({ length: 200 }, () => [7, 1, 0, 0, 0]).flat())]);
  ok(buildBody(deep).error?.code === 'ccsc.err.budget', 'nesting past the limit is refused');
  // a face that cannot be made is reported, and its body is not taken as whole
  const hurt = FX.box().solid; hurt.faces[2].surface = { kind: 'plane', origin: [0, 0, 500], u_axis: [1, 0, 0], v_axis: [0, 1, 0] };
  const r = buildBody(FX.encodeBody(hurt));
  ok(!r.error && r.failed.length === 1 && r.failed[0].face === 2 && !r.closed, 'a face whose edges do not lie on it: reported by number, the body not closed');
  const d = await open(FX.makeDesign({ bodies: [{ name: 'Good', bytes: made.torus.bytes }, { name: 'Hurt', bytes: FX.encodeBody(hurt) }] }));
  const res = await SP.buildAll(d), s = SP.summary(d, res), plan = SP.planAssembly(d, res, 'x', 'x.sc');
  ok(s.inFile === 2 && s.decoded === 1 && s.facesFailed === 1 && s.bad.length === 1 && s.bad[0].name === 'Hurt' && plan.asm.instances.length === 1 && plan.left[0].name === 'Hurt', 'the report and the assembly name the body that is not whole');
  const pkg = FX.makeDesign({ bodies: [{ name: 'Good', bytes: made.torus.bytes }] });
  let refused = 0;
  for (let n = 0; n < 80; n++) {
    const b = n % 2 ? Buffer.from(pkg.subarray(0, Math.floor(pkg.length * n / 80))) : Buffer.from(pkg);
    if (!(n % 2)) b[rnd(b.length)] ^= 255;
    try { await open(b); refused++; } catch (e) { if (e.name === 'ScError') refused++; else console.log('    ' + n + ' ' + e.message); }
  }
  ok(refused === 80, `80 damaged packages: opened or refused with a reason (${refused}/80)`);
  for (const [what, b, want] of [['not a zip', Buffer.from('hello'), 'ccsc.err.bad_json'], ['another JSON file', Buffer.from('{"format":"partcraft"}'), 'ccsc.err.not_design'], ['a zip without a document', FX.zipFile([['container.json', '{"format":"solidcraft-container/1"}']]), 'ccsc.err.no_part'], ['another package form', FX.zipFile([['container.json', '{"format":"solidcraft-container/2"}']]), 'ccsc.err.container_version']]) {
    let got = null;
    try { await open(b); } catch (e) { got = e.code; }
    ok(got === want, `${what}: ${got}`);
  }
}

section("the owner's example (on this machine only)");
{
  const f = path.join(REPO, 'tmp/ors4-sw/samples/first.bin');
  if (QUICK) skip('left out (--quick)');
  else if (!fs.existsSync(f)) skip('the example design is not here');
  else {
    const d = await open(fs.readFileSync(f));
    const res = await SP.buildAll(d), s = SP.summary(d, res);
    ok(s.inFile === 206 && s.decoded === 206 && s.closed === 206 && s.faces === 649 && s.facesFailed === 0 && s.capped === 0 && !s.bad.length, `206 bodies, 649 faces, all closed, none failed (${s.closed}, ${s.facesFailed})`);
    ok(s.gap < 1e-5 && s.over === 0, `edge points on their faces to ${s.gap.toExponential(1)} mm`);
    const plan = SP.planAssembly(d, res, d.name, 'rocket.sc');
    const back = A.readAssembly(A.toJSON(plan.asm));
    let worst = 0;
    for (let i = 0; i < back.instances.length; i++) { const regen = K.regenerate(back.parts[back.instances[i].part].part, M, { checkpoints: false }); worst = Math.max(worst, regen.stats ? rel(regen.stats.volume, res[i].volume) : 1); }
    ok(back.instances.length === 206 && worst < 1e-4, `the mesh kernel builds all 206 parts (volume within ${worst.toExponential(1)})`);
    const out = writeStep(d, { name: d.name });
    ok(out.bodies === 206 && !out.skipped.length, `exact STEP of all 206 (${(out.text.length / 1e6).toFixed(1)} MB)`);
    if (!HAVE_OCP) skip('cadquery-ocp missing: the example is not compared with an outside reader');
    else {
      const files = d.bodies.map((b, i) => { const p = path.join(TMP, 'r' + i + '.step'); fs.writeFileSync(p, writeStep({ ...d, bodies: [b] }).text); return p; });
      const ref = ocp(files);
      let v = 0, a = 0, box = 0;
      ref.forEach((o, i) => { v = Math.max(v, rel(res[i].volume, o.volume)); a = Math.max(a, rel(res[i].area, o.area)); for (let k = 0; k < 3; k++) box = Math.max(box, Math.abs(res[i].min[k] - o.bbox[k]), Math.abs(res[i].max[k] - o.bbox[k + 3])); });
      ok(ref.every((o, i) => o.read && o.valid && o.solids === 1 && o.faces === res[i].faces), 'OpenCascade reads each as one valid solid with the same number of faces');
      ok(v < 3e-3 && a < 1e-3 && box < 0.03, `against its exact numbers, every body: volume within ${v.toExponential(2)}, area within ${a.toExponential(2)}, box within ${box.toFixed(4)} mm`);
      for (const p of files) fs.unlinkSync(p);
    }
  }
}

console.log(`\n${pass} passed, ${fail} failed${skipped ? ', ' + skipped + ' skipped' : ''}`);
process.exit(fail ? 1 : 0);
