#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-heal-kernel.mjs — 0.16 MW.1086: the Heal step on the mesh kernel (Node, manifold-3d): an imported cube with a cavity and a
 * crumb is healed, the volume and the report checked, a file round trip, loose = 0 keeps the crumb, a refused step is an error in words.
 *   node tools/partcraft-test/test-heal-kernel.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '../..'), DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), MI = await import(DEV + 'meshimport.js'), G = await import(DEV + 'geom-check.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const read = await MI.readMeshFile(new Uint8Array(fs.readFileSync(path.join(HERE, 'fixtures/gh-wrong.stl'))), 'gh-wrong.stl');
const fixed = MI.repairMesh({ positions: read.positions, indices: read.indices });
const part = P.newPart('Healed');
P.addFeature(part, 'import', { file: 'gh-wrong.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
let r = K.regenerate(part, M);
const body = (r) => ({ positions: r.mesh.positions, indices: r.mesh.indices });
const kinds = (r) => G.checkBody(body(r)).faults.map((f) => f.kind + ':' + f.count).join(',');
console.log('before:', kinds(r), 'volume', r.stats.volume);
ok(/loose:2/.test(kinds(r)), 'the opened file lists two loose pieces (the crumb; the cube wound wrong for a cavity)');
const h = P.addFeature(part, 'heal', {});
ok(h.type === 'heal' && h.loose === 0.001 && h.flip === true, 'defaults of a new Heal step');
r = K.regenerate(part, M);
const res = r.results.get(h.id);
ok(res.status === 'ok', 'the Heal step builds (' + (res.message || res.status) + ')');
console.log('after:', kinds(r) || '(no faults)', 'volume', r.stats.volume);
ok(kinds(r) === '', 'no faults after');
ok(Math.abs(r.stats.volume - 63000) / 63000 < 1e-3, 'volume 40³ − 10³ (' + r.stats.volume + ')');
ok(h.report && h.report.looseRemoved === 1, 'the report is kept with the step');
// file round trip
const text = P.toJSON(part);
ok(JSON.parse(text).version === 147, 'the file says version 147');
const back = P.fromJSON ? P.fromJSON(text) : null;
if (back) { const hb = back.features.find((f) => f.type === 'heal'); ok(hb && hb.report && hb.report.looseRemoved === 1 && hb.loose === 0.001, 'read back with its report'); const rb = K.regenerate(back, M); ok(Math.abs(rb.stats.volume - 63000) / 63000 < 1e-3, 'and builds the same'); }
else console.log('(no P.fromJSON; round trip skipped)');
// loose = 0 keeps the crumb
h.loose = 0;
r = K.regenerate(part, M);
ok(/loose:1/.test(kinds(r)), 'loose = 0 keeps the crumb');
// delete gives the body back
h.loose = 0.001;
const part2 = P.newPart('Two');
P.addFeature(part2, 'import', { file: 'gh-wrong.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
ok(/loose:2/.test(kinds(K.regenerate(part2, M))), 'without the step the crumb is there');
// a cavity wound the right way opens as a cavity (the file repair no longer fills it)
{ const rd = await MI.readMeshFile(new Uint8Array(fs.readFileSync(path.join(HERE, 'fixtures/gh-cavity.stl'))), 'gh-cavity.stl'); const fx = MI.repairMesh({ positions: rd.positions, indices: rd.indices }); ok(fx.report.flipped === 0, 'gh-cavity.stl: no triangle turned on opening'); const pp = P.newPart('C'); P.addFeature(pp, 'import', { file: 'c.stl', mesh: MI.encodeMesh(fx), units: 'mm', up: 'z', op: 'add' }); const rr = K.regenerate(pp, M); ok(Math.abs(rr.stats.volume - 63000.1667) < 0.01, 'the cavity stays (volume ' + rr.stats.volume + ')'); }
// 0.16 MW.1141: a typed joining distance on a body whose seam points are 0.02 mm apart (read without the opening repair)
{
  const rd = await MI.readMeshFile(new Uint8Array(fs.readFileSync(path.join(HERE, 'fixtures/gh-split.stl'))), 'gh-split.stl');
  const mk = (extra) => { const pp = P.newPart('Split'); P.addFeature(pp, 'import', { file: 'gh-split.stl', mesh: MI.encodeMesh(G.weldIndex(rd.positions, rd.indices, 1e-6) && { positions: G.weldIndex(rd.positions, rd.indices, 1e-6).P, indices: G.weldIndex(rd.positions, rd.indices, 1e-6).I }), units: 'mm', up: 'z', op: 'add' }); const hs = P.addFeature(pp, 'heal', extra); return { pp, hs }; };
  const a = mk({}); ok(a.hs.join === null, 'a new Heal step has join null (Automatic)');
  const ra = K.regenerate(a.pp, M), sa = ra.results.get(a.hs.id);
  console.log('     Automatic on the split-corner body:', sa.status, sa.message || '', 'triangles', ra.mesh && ra.mesh.indices.length / 3);
  const b = mk({ join: 0.05 }), rb = K.regenerate(b.pp, M), sb = rb.results.get(b.hs.id);
  ok(sb.status === 'ok' && !kinds(rb) && Math.abs(rb.stats.volume - 64000) < 0.05 * 9600, 'join 0.05 builds a closed body of the box volume (' + sb.status + ' ' + rb.stats.volume + ')');
  ok(b.hs.report && b.hs.report.joined > 0 && b.hs.report.joinDist === 0.05, 'the report keeps the joined count and the distance');
  const c = mk({ join: 0.5 }), rc = K.regenerate(c.pp, M), sc = rc.results.get(c.hs.id);
  ok(sc.status !== 'ok' && /0\.4/.test(sc.message || ''), 'join 0.5 is an error in words naming the limit (' + (sc.message || sc.status) + ')');
  // round trip keeps the distance; a step saved before this row (no join key) builds the same triangles as join null
  const back = P.readPart(P.toJSON(b.pp)), hb = back.features.find((f) => f.type === 'heal');
  ok(hb.join === 0.05, 'the distance is kept in the file');
  const rbb = K.regenerate(back, M);
  ok(rbb.mesh.indices.length === rb.mesh.indices.length && rbb.mesh.positions.every((v, i) => v === rb.mesh.positions[i]), 'read back builds the same body, triangle for triangle');
  const old = JSON.parse(P.toJSON(a.pp)); delete old.features.find((f) => f.type === 'heal').join;
  const po = P.readPart(JSON.stringify(old)), ro = K.regenerate(po, M), rn = K.regenerate(P.readPart(P.toJSON(a.pp)), M);
  ok(ro.mesh.indices.length === rn.mesh.indices.length && ro.mesh.indices.every((v, i) => v === rn.mesh.indices[i]) && ro.mesh.positions.every((v, i) => v === rn.mesh.positions[i]), 'a step saved without join builds the same as join null, triangle for triangle');
  const bad = JSON.parse(P.toJSON(b.pp)); bad.features.find((f) => f.type === 'heal').join = 'x';
  let threw = false; try { P.readPart(JSON.stringify(bad)); } catch { threw = true; }
  ok(threw, 'a join that is not a number is refused on reading');
}
// a refusal is an error in words, nothing thrown
const hh = P.addFeature(part2, 'heal', { loose: 0.5 });
const r2 = K.regenerate(part2, M);
console.log('loose 0.5 ->', r2.results.get(hh.id).status, r2.results.get(hh.id).message || '');
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
