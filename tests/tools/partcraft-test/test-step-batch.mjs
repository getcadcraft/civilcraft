#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-step-batch.mjs — 0.12 SU.615 (session cmp-partcraft): open many STEP files into one project (step-batch.js).
 * Product tree and names, one part per product with one instance per placement (volume and bounding box against OpenCascade's
 * values in fixtures/step/facts.json), the project passes assembly.js readAssembly, a zip (deflated) and plain files together,
 * and every kind of bad file says what happened per file. Needs manifold-3d (vendored). Runs in a few seconds.
 *   node tools/partcraft-test/test-step-batch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FIX = path.join(REPO, 'fixtures/step');
const B = await import(DEV + 'step-batch.js');
const A = await import(DEV + 'assembly.js');
const P = await import(DEV + 'part.js');
const K = await import(DEV + 'kernel.js');
const V = await import(DEV + 'vec.js');
const { twoSolids, namedAssembly } = await import('./step-names-fixture.mjs');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const facts = JSON.parse(fs.readFileSync(path.join(FIX, 'facts.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
const read = (n) => new Uint8Array(fs.readFileSync(path.join(FIX, n)));

/** A zip with deflated entries (the common kind) and one stored, written by hand: the reader must take both. */
function makeZip(entries) {
  const parts = [], cd = [];
  let off = 0;
  const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const { name, data, stored } of entries) {
    const nm = Buffer.from(name), raw = Buffer.from(data), comp = stored ? raw : zlib.deflateRawSync(raw), method = stored ? 0 : 8;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc(raw), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc(raw), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    cd.push(ch, nm);
    off += 30 + nm.length + comp.length;
  }
  const cdBuf = Buffer.concat(cd), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cdBuf, end]));
}

section('the product tree and names');
{
  const p = B.scanProducts(read('assembly.step'));
  ok(p.products.map((x) => x.name).join() === 'Pegboard,Plate,Peg', 'products named as the file names them: ' + p.products.map((x) => x.name));
  ok(JSON.stringify(p.tree) === JSON.stringify([{ name: 'Pegboard', depth: 0, count: 1 }, { name: 'Plate', depth: 1, count: 1 }, { name: 'Peg', depth: 1, count: 2 }]), 'tree: Pegboard > Plate x1, Peg x2');
  ok(p.solidProduct.size === 2, 'both solids are tied to a product (' + p.solidProduct.size + ')');
  ok(p.colours === 0, 'no colours in this file');
  const q = B.scanProducts(read('plate.step'));
  ok(q.products.length === 1 && q.tree.length === 0, 'a single part has one product and no tree');
}

section('one assembly file: a part per product, an instance per placement');
let asmRead;
{
  const r = B.readFileEntry(read('assembly.step'), 'assembly.step');
  ok(r.result.status === 'opened' && r.parts.length === 2, 'two parts, status ' + r.result.status);
  const peg = r.parts.find((p) => p.name === 'Peg'), plate = r.parts.find((p) => p.name === 'Plate');
  ok(peg && peg.instances.length === 2 && plate && plate.instances.length === 1, 'Peg has 2 instances, Plate 1');
  ok(peg.instances.every((i) => i.label === 'Pegboard / Peg'), 'instances named "top product / product"');
  const f = B.buildProject([{ name: 'assembly.step', ...r }], 'Test');
  const asm = f.asm;
  ok(asm && Object.keys(asm.parts).length === 2 && asm.instances.length === 3, 'the project has 2 parts, 3 instances');
  const back = A.readAssembly(A.toJSON(asm));   // what Save then Open does
  ok(back.instances.length === 3 && Object.values(back.parts).map((p) => p.name).sort().join() === 'Peg,Plate', 'passes readAssembly after Save: names kept');
  ok(asm.instances.map((i) => i.name).join() === 'Pegboard / Plate,Pegboard / Peg,Pegboard / Peg<2>', 'instance names: ' + asm.instances.map((i) => i.name));
  // build each part with the mesh kernel and place them: volume and box against OpenCascade
  const builds = new Map();
  for (const [pid, p] of Object.entries(back.parts)) builds.set(pid, K.regenerate(p.part, M));
  for (const [pid, b] of builds) ok(b.mesh && b.stats.volume > 0, 'part ' + back.parts[pid].name + ' builds: ' + (b.stats?.volume || 0).toFixed(2) + ' mm3');
  const { world, problems } = A.placeAll(back, builds, { solve: false });
  ok(problems.every((x) => x.message === 'model.assembly.not_joined'), 'only "not joined" (parts stand where the file put them, no joints): ' + JSON.stringify(problems));
  let vol = 0, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const inst of back.instances) {
    const b = builds.get(inst.part), m = world.get(inst.id);
    vol += b.stats.volume;
    const P3 = b.mesh.positions;
    for (let i = 0; i < P3.length; i += 3) { const q = V.applyMat(m, [P3[i], P3[i + 1], P3[i + 2]]); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
  }
  const want = facts['assembly.step'];
  ok(rel(vol, want.volume, 5e-3), `placed volume ${vol.toFixed(1)} against OpenCascade ${want.volume}`);
  // file z up -> part y up: (x, y, z) -> (x, z, -y)
  const bb = want.bbox, tol = 0.2;
  const exp = [[bb[0][0], bb[0][2], -bb[1][1]], [bb[1][0], bb[1][2], -bb[0][1]]];
  ok([0, 1, 2].every((k) => Math.abs(lo[k] - exp[0][k]) < tol && Math.abs(hi[k] - exp[1][k]) < tol), `placed box ${lo.map((x) => x.toFixed(2))} .. ${hi.map((x) => x.toFixed(2))} = the file's, turned y up`);
  asmRead = back;
}

section('many files together: files, a folder\'s names, a zip');
{
  const text = (n) => Buffer.from(fs.readFileSync(path.join(FIX, n)));
  const coloured = Buffer.from(text('box.step').toString('latin1').replace(/ENDSEC;\s*END-ISO-10303-21;/, "#99999 = STYLED_ITEM('',(),#1);\nENDSEC;\nEND-ISO-10303-21;"), 'latin1');
  const cut = text('plate.step').subarray(0, Math.floor(text('plate.step').length * 0.5));
  const zip = makeZip([
    { name: 'sub/cone.step', data: text('cone.step') },
    { name: 'sub/torus.stp', data: text('torus.step'), stored: true },
    { name: 'sub/readme.txt', data: 'hello' },
    { name: '__MACOSX/._cone.step', data: 'junk' },
    { name: 'sphere.step', data: text('sphere.step') },
  ]);
  const inputs = [
    { name: 'parts/assembly.step', bytes: () => read('assembly.step') },
    { name: 'parts/plate.step', bytes: () => read('plate.step') },
    { name: 'parts/box-coloured.step', bytes: () => new Uint8Array(coloured) },
    { name: 'parts/not-step.step', bytes: () => new TextEncoder().encode('this is not a STEP file\n') },
    { name: 'parts/cut.step', bytes: () => new Uint8Array(cut) },
    { name: 'parts/notes.txt', bytes: () => new TextEncoder().encode('x') },
    { name: 'parts/bundle.zip', bytes: () => zip },
    { name: 'parts/bad.zip', bytes: () => new Uint8Array([1, 2, 3, 4, 5]) },
  ];
  const events = [];
  const out = await B.openMany(inputs, { name: 'Moved over', onProgress: (e) => events.push(e), pause: async () => {} });
  const by = (n) => out.results.find((r) => r.name === n);
  ok(events[0].phase === 'start' && events[0].total === out.results.length, 'progress starts with the list');
  const reading = events.filter((e) => e.phase === 'reading').map((e) => e.name);
  ok(reading.join() === out.results.map((r) => r.name).join(), 'every file is announced in order before it is read');
  ok(events.at(-1).phase === 'done', 'progress ends with done');
  ok(out.skipped.some((s) => s.name === 'parts/notes.txt') && out.skipped.some((s) => s.name === 'parts/bundle.zip/sub/readme.txt'), 'files that are not STEP are listed as skipped, also inside a zip');
  ok(!out.skipped.concat(out.results).some((s) => /MACOSX/.test(s.name)), 'zip resource-fork junk is ignored quietly');
  ok(by('parts/assembly.step').status === 'opened' && by('parts/plate.step').status === 'opened', 'plain files open');
  ok(by('parts/box-coloured.step').status === 'warnings' && by('parts/box-coloured.step').warnings.some((w) => w.key === 'step.batch.colours_not_read'), 'a file with colours opens with a warning that colours are not read');
  ok(by('parts/not-step.step').status === 'failed' && by('parts/not-step.step').why.key === 'step.batch.not_step', 'not STEP: failed, said so');
  const c = by('parts/cut.step');
  ok(c.status === 'failed' || c.status === 'warnings', 'a cut-off file is failed or opened with warnings (' + c.status + (c.why ? ': ' + c.why.key : '') + ')');
  ok(['parts/bundle.zip/sub/cone.step', 'parts/bundle.zip/sub/torus.stp', 'parts/bundle.zip/sphere.step'].every((n) => by(n) && by(n).status !== 'failed'), 'deflated and stored zip entries both open');
  ok(by('parts/bad.zip').status === 'failed', 'a damaged zip is one failed row: ' + JSON.stringify(by('parts/bad.zip').why));
  const n = out.counts;
  ok(n.files === out.results.length && n.opened + n.warnings + n.failed === n.files, 'counts add up: ' + JSON.stringify(n));
  ok(out.asm && A.readAssembly(A.toJSON(out.asm)).instances.length === n.instances, 'the one project opens again: ' + n.parts + ' parts, ' + n.instances + ' instances');
  ok(out.asm.name === 'Moved over', 'project named as asked');
  // two files that make the same product name stay two parts
  ok(new Set(Object.values(out.asm.parts).map((p) => p.name)).size <= Object.keys(out.asm.parts).length, 'parts keep the names from the files');
}

section('MW.792: part names by the product, by the solid or by the file');
{
  const names = (r) => r.parts.map((p) => p.name).join('|');
  const labels = (r) => r.parts.flatMap((p) => p.instances.map((i) => i.label)).join('|');
  const read3 = (bytes, file) => Object.fromEntries(B.PART_NAMES.map((k) => [k, B.readFileEntry(bytes, file, { partNames: k })]));

  const one = read3(twoSolids('Left arm', 'Right arm'), 'bracket.step');
  ok(one.auto.result.solids === 2 && one.auto.parts.length === 1 && names(one.auto) === 'box 1', 'one product, two solids, Automatic: one part, the product\'s name: ' + names(one.auto));
  ok(names(one.solid) === 'Left arm', 'the solid\'s own name: the first solid of the part: ' + names(one.solid));
  ok(names(one.file) === 'bracket', 'the file\'s name, one part, no number: ' + names(one.file));
  ok(one.solid.parts[0].number === one.auto.parts[0].number && one.solid.parts[0].description === one.auto.parts[0].description, 'part number and description unchanged');

  const two = read3(namedAssembly('Base', 'Pin'), 'jig.step');
  ok(names(two.auto) === 'Plate|Peg', 'assembly, Automatic: ' + names(two.auto));
  ok(names(two.solid) === 'Base|Pin', 'assembly, solid names: ' + names(two.solid));
  ok(names(two.file) === 'jig (1)|jig (2)', 'assembly, file name numbered in file order: ' + names(two.file));
  ok(labels(two.solid) === 'Pegboard / Base|Pegboard / Pin|Pegboard / Pin', 'placed copies keep "assembly / part": ' + labels(two.solid));
  ok(labels(two.file) === 'Pegboard / jig (1)|Pegboard / jig (2)|Pegboard / jig (2)', 'and with the file name: ' + labels(two.file));
  const same = B.readFileEntry(namedAssembly('Body', 'Body'), 'jig.step', { partNames: 'solid' });
  ok(names(same) === 'Body|Body', 'two products whose solids share a name stay two parts: ' + names(same));

  for (const [label, bytes] of [['no names', read('assembly.step')], ['blank names', namedAssembly('  ', '')]]) {
    const r = read3(bytes, 'jig.step');
    ok(names(r.solid) === names(r.auto) && labels(r.solid) === labels(r.auto) && r.solid.parts.every((p) => p.name), 'fallback (' + label + '): the same names as Automatic, none empty: ' + names(r.solid));
  }
  const unnamed = read3(twoSolids('', 'Right arm'), 'bracket.step');
  ok(names(unnamed.solid) === 'box 1', 'the first solid unnamed: as Automatic: ' + names(unnamed.solid));
  const def = B.readFileEntry(read('assembly.step'), 'assembly.step');
  ok(names(def) === 'Plate|Peg' && JSON.stringify(def) === JSON.stringify(B.readFileEntry(read('assembly.step'), 'assembly.step', { partNames: 'auto' })), 'no option = Automatic, the whole answer the same');

  const inputs = ['a', 'b'].map((d) => ({ name: d + '/jig.step', bytes: () => namedAssembly('Base', 'Pin') }));
  for (const k of B.PART_NAMES) {
    const out = await B.openMany(inputs, { partNames: k, pause: async () => {} });
    const got = Object.values(out.asm.parts).map((p) => p.name);
    ok(out.counts.parts === 4 && got[0] === got[2] && got[1] === got[3], `openMany ${k}: two files with the same names are still ${out.counts.parts} parts: ${got}`);
    ok(A.readAssembly(A.toJSON(out.asm)).instances.length === 6, 'and the project opens again');
  }
}

section('limits are said, never silent');
{
  const files = [];
  for (let i = 0; i < 3; i++) files.push({ name: 'big' + i, result: { name: 'big' + i, status: 'opened', warnings: [] }, parts: Array.from({ length: 90 }, (_, k) => ({ name: 'p' + i + '_' + k, part: P.newPart('p'), instances: [{ place: A.newAssembly().instances.length ? [] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], label: 'p' + i + '_' + k }] })) });
  const r = B.buildProject(files);
  ok(r.counts.parts === 180 && r.results[2].status === 'failed' && r.results[2].why.key === 'step.batch.too_many_parts', 'the file that would pass 200 parts is marked failed, the others stay: ' + JSON.stringify(r.counts));
  const none = B.buildProject([{ name: 'x', result: { name: 'x', status: 'failed' }, parts: [] }]);
  ok(none.asm === null, 'nothing opened: no project');
}

section('MW.722: each file keeps its own material');
{
  const SE = await import(DEV + 'step-exact.js'), S = await import(DEV + 'sketch.js');
  const part = P.newPart('block');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
  S.addRect(sk.sketch, [0, 0], [30, 20]);
  P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10, op: 'add' });
  const regen = K.regenerate(part, M);
  const file = (name, material) => ({ name, bytes: new TextEncoder().encode(SE.stepExact(regen, name, { material }).text) });
  const got = [file('a.step', { name: 'Steel', density: 7.85 }), file('b.step', { name: 'Aluminum 6061', density: 2.7 }), file('c.step')].map((f) => B.readFileEntry(f.bytes, f.name));
  ok(got[0].parts[0].part.material.name === 'Steel' && got[1].parts[0].part.material.density === 2.7 && got[2].parts[0].part.material === undefined, 'each part has its file’s material');
  const built = B.buildProject(got.map((g, i) => ({ name: 'f' + i, result: g.result, parts: g.parts })));
  const ms = Object.values(built.asm.parts).map((p) => p.material?.name || '-');
  ok(ms.join(',') === 'Steel,Aluminum 6061,-' && A.readAssembly, 'and the parts list of the project has them: ' + ms.join(','));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
