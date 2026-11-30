#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// civilcraft#7: a design profile that runs before the alignment's start / past its end comes back unchanged from IFC 4.3, as from IFC4 / IFC2x3.
//   node bin/test-civilcraft-ifc-profile.mjs [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), IM = await mod('ifc-civil-model.js'), IW = await mod('ifc-civil.js'), RD = await mod('ifc-civil-read.js');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 400) : '')); } };
const NOW = new Date('2026-10-26T00:00:00Z');
const fx = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/fixtures/ifc/demo.civilcraft.json'), 'utf8'));

function project(pvis) {
  const p = PJ.Project.fromJSON(JSON.parse(JSON.stringify(fx))).project;
  p.state.alignments[0].pvis = pvis.map(([sta, z, L]) => ({ sta, z, L }));
  return p;
}
const same = (a, b) => a.length === b.length && a.every((q, i) => Math.abs(q.sta - b[i].sta) < 1e-5 && Math.abs(q.z - b[i].z) < 1e-5 && Math.abs((q.L || 0) - (b[i].L || 0)) < 1e-5);
const back = (p, schema, edit) => {
  let text = IW.writeCivilIfc(IM.civilIfcModel(p, { lat: 48.75, lon: 9 }), { schema, now: NOW, seed: 'ifc-profile' }).text;
  if (edit) text = edit(text);
  return RD.readCivilIfc(new TextEncoder().encode(text), { units: 'm' }).alignments[0];
};

// the issue's example: alignment 1000 .. 1918.885 m, profile 950 .. 2068.885 m
const issue = [[950, 101, 0], [1300, 110, 120], [1700, 114, 0], [1898.885, 117, 80], [2068.885, 116, 0]];
console.log('== civilcraft#7: the issue example');
{
  const p = project(issue), al = p.alignment(p.state.alignments[0]);
  ok(Math.abs(al.start - 1000) < 1e-9 && Math.abs(al.end - 1918.885) < 1e-3, 'the alignment runs 1000 to 1918.885 m', [al.start, al.end]);
  const want = p.state.alignments[0].pvis;
  for (const schema of IW.SCHEMAS) {
    const b = back(p, schema);
    ok(b && same(b.pvis, want), schema + ': the same five PVIs back (station, elevation, curve length)', b?.pvis);
  }
  const b = back(p, 'IFC4X3_ADD2');
  ok(b.from === 'layout', 'IFC 4.3 is still read from the layout (the geometry for other readers is unchanged)', b.from);
}
console.log('== the profile is not clipped in the IFC 4.3 geometry itself');
{
  const text = IW.writeCivilIfc(IM.civilIfcModel(project(issue), { lat: 48.75, lon: 9 }), { schema: 'IFC4X3_ADD2', now: NOW, seed: 'ifc-profile' }).text;
  const total = [...text.matchAll(/IFCALIGNMENTVERTICALSEGMENT\(([^;]*)\);/g)].map((m) => m[1]);
  ok(total.length > 0, 'vertical segments are written', total.length);
  const ends = total.map((r) => r.split(',')).map((f) => +f[2] + +f[3]);   // StartDistAlong + HorizontalLength
  ok(ends.length > 0 && Math.max(...ends) <= 918.885 + 1e-3, 'no vertical segment lies outside the horizontal alignment (to 918.885 m along it)', Math.max(...ends));
}
console.log('== profiles that stay inside, and that start inside only');
{
  const inside = [[1000, 102, 0], [1400, 108, 100], [1918.885, 112, 0]];
  const p1 = project(inside);
  for (const schema of IW.SCHEMAS) ok(same(back(p1, schema).pvis, p1.state.alignments[0].pvis), schema + ': a profile inside the alignment is unchanged');
  const over = [[900, 100, 0], [1500, 109, 150], [1800, 111, 0]];
  const p2 = project(over);
  for (const schema of IW.SCHEMAS) ok(same(back(p2, schema).pvis, p2.state.alignments[0].pvis), schema + ': a profile that starts before the alignment is unchanged');
}
console.log('== an edited file keeps what its layout says');
{
  const p = project(issue);
  // the PVI table changed by hand after export: it no longer matches the layout, so the layout wins (clipped, as before)
  const b = back(p, 'IFC4X3_ADD2', (t) => t.replace(/(PVIs'?,?[^;]*?IFCTEXT\(')950,101,0;/, '$1950,141,0;'));
  ok(b.pvis.length >= 2 && Math.abs(b.pvis[0].sta - 1000) < 1e-6 && Math.abs(b.pvis[0].z - 102.286) < 1e-3, 'a table that disagrees with the layout is ignored', b.pvis[0]);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
