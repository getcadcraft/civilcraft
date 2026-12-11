#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dwg3d.mjs — MW.587: a DWG or DXF's 3D content as PartCraft bodies and parts (partcraft/dev/dwg3d.js), in Node. Light (a second or two).
 *   node tools/partcraft-test/test-dwg3d.mjs
 * Fixture: tools/partcraft-test/dwg3d-fixture.mjs (made here): a 3DSOLID box, a box of twelve 3DFACE triangles, an open sheet of two
 * 3DFACEs, 2D lines; blocks BRACKET (placed twice), PIN (once, and once inside PLATE), PLATE, FLAT (2D only).
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PC = path.join(ROOT, 'public_html/assets/apps/partcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(PC, f)).href);
const Fx = await import('./dwg3d-fixture.mjs');
const D = await imp('dwg3d.js'), acis = await imp('acis/index.js'), { readDwg } = await imp('dwg/read.js'), SK = await imp('dxf-sketch.js');
const A = await imp('assembly.js'), P = await imp('part.js'), MI = await imp('meshimport.js');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('  FAIL ' + what); } };
const near = (a, b, r = 1e-3) => Math.abs(a - b) <= Math.abs(b) * r + 1e-9;
const section = (s) => console.log('§ ' + s);

section('copies');
for (const [script, args] of [['tools/acis/sync.mjs', ['--check', 'partcraft']], ['tools/dxfread/sync.mjs', ['--check']]]) {
  const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], { encoding: 'utf8' });
  ok(r.status === 0, script + ' ' + args.join(' ') + (r.status ? ': ' + r.stdout.trim() : ''));
}

const volume = (part) => {   // sum of the closed bodies' volumes by the mesh (mm³)
  let v = 0;
  for (const f of part.features) {
    if (f.reference) continue;
    const m = MI.meshOf(f.mesh);
    for (let i = 0; i < m.indices.length; i += 3) {
      const a = [0, 1, 2].map((k) => m.positions[m.indices[i] * 3 + k]), b = [0, 1, 2].map((k) => m.positions[m.indices[i + 1] * 3 + k]), c = [0, 1, 2].map((k) => m.positions[m.indices[i + 2] * 3 + k]);
      v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  return Math.abs(v);
};

for (const kind of ['dwg', 'dxf']) {
  section(kind.toUpperCase());
  let model, extra = null;
  if (kind === 'dwg') model = readDwg(Fx.dwgBytes());
  else { const r = SK.dxfModelOf(new TextEncoder().encode(Fx.dxfText())); model = r.model; extra = D.scan3dDxf(r.text); }
  ok(D.unitOf(model)?.mm === 1, kind + ': units from INSUNITS (mm)');
  const read = D.gather(model, { acis, extra });
  const { part, assembly, report } = D.plan(read, { name: 'Machine', unit: 1 });
  ok(!part && !!assembly, kind + ': blocks with 3D content make an assembly');
  ok(report.solids === 4, kind + ': 4 solid bodies (model-space box, BRACKET, PIN, PLATE) got ' + report.solids);
  ok(report.meshBodies === 1, kind + ': 1 mesh body (the closed cube of 3DFACEs) got ' + report.meshBodies);
  ok(report.reference === 1, kind + ': 1 open sheet kept as a reference body got ' + report.reference);
  ok(report.parts === 4, kind + ': 4 parts (model space, BRACKET, PIN, PLATE; none for FLAT) got ' + report.parts);
  ok(report.placed === 6, kind + ': 6 placements (model space, BRACKET ×2, PIN ×2 (one inside PLATE), PLATE) got ' + report.placed);
  ok(report.left.LINE === 1 && report.left.CIRCLE === 1 && report.left['INSERT (2D)'] === 1, kind + ': the 2D line, circle and FLAT block are counted as left out ' + JSON.stringify(report.left));
  const names = assembly.instances.map((i) => i.name);
  ok(names.includes('BRACKET') && names.includes('BRACKET<2>'), kind + ': two BRACKETs named after the block: ' + names.join(', '));
  const pids = new Set(assembly.instances.filter((i) => /^BRACKET/.test(i.name)).map((i) => i.part));
  ok(pids.size === 1, kind + ': both BRACKETs are one part definition');
  // the PIN inside PLATE sits at (30, 20, 3) of the plate, the plate at (0, 200, 0): scene = (x, z, −y)
  const pinInsts = assembly.instances.filter((i) => /^PIN/.test(i.name));
  const places = pinInsts.map((i) => i.place.slice(12, 15).map((v) => Math.round(v * 1000) / 1000).join(','));
  ok(places.includes('100,0,-100') && places.includes('30,3,-220'), kind + ': PIN placements ' + places.join(' | '));
  const b2 = assembly.instances.find((i) => i.name === 'BRACKET<2>');
  ok(b2 && near(b2.place[12], 50) && near(b2.place[14], -100), kind + ': the turned BRACKET at its insert point');
  // the turned one: 90° about drawing z → x axis of the part goes to drawing +y → scene −z
  ok(b2 && near(b2.place[2], -1, 1e-6) || b2 && Math.abs(b2.place[2] + 1) < 1e-6, kind + ': the turned BRACKET is turned 90° (' + (b2 && b2.place.slice(0, 3).map((v) => Math.round(v * 1e3) / 1e3).join(',')) + ')');
  ok(near(volume(Object.values(assembly.parts).find((p) => p.name === 'BRACKET').part), 20 * 10 * 5, 0.01), kind + ': BRACKET volume 1000');
  ok(near(volume(Object.values(assembly.parts).find((p) => p.name === 'PLATE').part), 60 * 40 * 3, 0.01), kind + ': PLATE volume 7200 (its pin is its own part)');
  A.readAssembly(A.toJSON(assembly));
  ok(true, kind + ': the assembly reads back as an assembly file');
  const modelSpace = Object.values(assembly.parts).find((p) => p.name === 'Machine').part;
  ok(modelSpace.features.length === 3 && near(volume(modelSpace), 40 * 30 * 20 + 1000, 0.01), kind + ': model space part: box + cube (' + modelSpace.features.map((f) => f.name).join(', ') + ') volume ' + Math.round(volume(modelSpace)));
  // units: inches
  const inch = D.plan(read, { name: 'Machine', unit: 25.4 });
  const b = Object.values(inch.assembly.parts).find((p) => p.name === 'BRACKET').part;
  ok(near(volume(b), 1000 * 25.4 ** 3, 0.01), kind + ': in inches the BRACKET is 25.4³ times larger');
  // scaled insert: the same block at scale 2 is another part of 8 times the volume
  const m2 = structuredClone(model);
  const ms = m2.blocks.find((x) => /^\*model_space$/i.test(x.name));
  const ins = ms.entities.find((e) => e.type === 'INSERT' && e.block === 'BRACKET');
  ins.scale = { x: 2, y: 2, z: 2 };
  const sc = D.plan(D.gather(m2, { acis, extra }), { unit: 1 });
  const bs = Object.values(sc.assembly.parts).filter((p) => /^BRACKET/.test(p.name));
  ok(bs.length === 2 && bs.map((p) => Math.round(volume(p.part))).sort((x, y) => x - y).join() === '1000,8000', kind + ': a scaled insert is a part of its own (' + bs.map((p) => p.name + ' ' + Math.round(volume(p.part))).join(', ') + ')');
}

section('only 2D, and no solids reader');
{
  const m = Fx.model();
  m.blocks = [{ name: '*Model_Space', entities: [m.blocks[0].entities.find((e) => e.type === 'LINE')] }];
  const r = D.plan(D.gather(m, { acis }), {});
  ok(!r.part && !r.assembly && r.report.notes.some((n) => n.key === 'ccd3.note.no_3d'), 'a drawing with no 3D content says so');
  const noAcis = D.plan(D.gather(Fx.model(), { acis: null }), {});
  ok(noAcis.report.unread >= 4, 'without the ACIS reader the solids are counted as not read (' + noAcis.report.unread + ')');
  ok(!!noAcis.part && noAcis.part.features.length === 2, 'the cube and the sheet still come in as one part');
}
console.log(fail ? `FAIL: ${fail} failed, ${pass} passed` : `OK: ${pass} checks passed`);
process.exit(fail ? 1 : 0);
