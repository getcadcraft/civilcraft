#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// LandXML <F b="…"> (which sides of a triangle lie on a breakline) is kept on open, in the project file and on export (suggestion s-3193).
//   node bin/test-civilcraft-landxml-edges.mjs
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { init } = await mod('i18n.js');
init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { readLandXml, writeLandXml } = await mod('landxml.js'), { Project } = await mod('project.js'), { compactTin } = await mod('extra-surfaces.js'), { surfaceFromFaces } = await mod('tin.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };

const xml = (b) => `<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units><Surfaces><Surface name="Edges"><Definition surfType="TIN"><Pnts><P id="10">5700000 420000 0</P><P id="20">5700000 420010 1</P><P id="50">5700010 420010 2</P><P id="90">5700010 420020 4</P></Pnts><Faces name="first"><F${b === null ? '' : ` b="${b}"`}>10 20 50</F><F>20 90 50</F></Faces></Definition></Surface></Surfaces></LandXML>`;
// the sides as plan positions, so the order of points and faces does not matter
const sides = (pts, edges) => (edges || []).map(([i, j]) => [pts[i], pts[j]].map((p) => (p.x - 420000) + ',' + (p.y - 5700000)).sort().join(' ')).sort();
const want = { 0: [], 1: ['0,0 10,0'], 2: ['10,0 10,10'], 3: ['0,0 10,0', '10,0 10,10'], 4: ['0,0 10,10'], 5: ['0,0 10,0', '0,0 10,10'], 6: ['0,0 10,10', '10,0 10,10'], 7: ['0,0 10,0', '0,0 10,10', '10,0 10,10'] };

for (const fast of [true, false]) for (let b = 0; b <= 7; b++) {
  const s = readLandXml(xml(b), { fast }).surfaces[0];
  ok(JSON.stringify(sides(s.pts, s.edges)) === JSON.stringify(want[b]), `b=${b} fast=${fast}: the marked sides`, sides(s.pts, s.edges));
  ok(!s.breaklines.length, `b=${b} fast=${fast}: no breakline lines are made up`);
}
for (const v of [null, 9, -1, 'x']) { const d = readLandXml(xml(v)); ok(!d.surfaces[0].edges && !d.notes.some((n) => /marked as/.test(n)), `b=${v}: nothing kept, nothing said`, d.notes); }
const d = readLandXml(xml(5));
ok(d.notes.some((n) => /"Edges": 2 triangle sides are marked/.test(n)), 'the open report says what is kept', d.notes);

// into a project, through the project file, and out again
const p = new Project(), s0 = d.surfaces[0];
p.state.units = 'm';
p.state.surface.tin = { pts: s0.pts, faces: s0.faces, edges: s0.edges };
const q = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project ?? Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON())));
ok(JSON.stringify(sides(q.state.surface.tin.pts, q.state.surface.tin.edges)) === JSON.stringify(want[5]), 'the project file keeps them', q.state.surface.tin.edges);
const out = writeLandXml({ units: 'm', surfaces: [{ name: 'Edges', surface: q.eg().surface, marked: q.state.surface.tin }] });
const back = readLandXml(out).surfaces[0];
ok(/<F b="\d">/.test(out) && JSON.stringify(sides(back.pts, back.edges)) === JSON.stringify(want[5]), 'export writes them and they read back the same', sides(back.pts, back.edges));
ok(!/<F b=/.test(writeLandXml({ units: 'm', surfaces: [{ name: 'Plain', surface: surfaceFromFaces({ pts: s0.pts, faces: s0.faces }).surface }] })), 'a surface with no marks writes plain faces');

// an extra surface (the second and later surfaces of a file)
const c = compactTin({ pts: s0.pts, faces: s0.faces, edges: s0.edges });
p.addExtraSurfaces('x', [{ name: 'Two', from: 'landxml', ...c }]);
const x = p.extraForExport()[0];
ok(JSON.stringify(sides(x.marked.pts, x.marked.edges)) === JSON.stringify(want[5]), 'an extra surface keeps them', x.marked.edges);
p.useExtraAsGround(x.id);
ok(p.state.surface.tin.edges?.length === 2 && p.extraForExport()[0].marked.edges?.length === 2, 'switching the existing ground keeps both sets');

console.log(`test-civilcraft-landxml-edges: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
