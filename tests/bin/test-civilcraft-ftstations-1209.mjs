#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-ftstations-1209.mjs — #2598 lane B (2026-12-09): where a feature template puts its sections along its feature line.
 *   node bin/test-civilcraft-ftstations-1209.mjs [--build dev|0.13]    (on 0.13 the three "new" groups fail: that is the change)
 * By hand: ground z 100 on a 10 ft grid, a curb template (example) along a feature line at z 101.
 *  - a straight line 80 ft long, no stroking interval of its own: a section every 10 ft from its start (0, 10 ... 80: 9 sections), as before.
 *  - the same line with its own stroking interval 4: a section every 4 ft (0, 4 ... 80: 21 sections). Interval 0 (off) keeps the 10.
 *  - an L: 33 ft east then 40 ft north: the corner at station 33 gets a section: 0 10 20 30 33 40 50 60 70 73 (the grid stations 30 and 40 stay: 3 and 7 ft
 *    away). A corner 0.004 ft from a grid station replaces it (one section, at the corner).
 *  - an arc: the start and end of the arc (PC, PT) are vertices of the line, so each gets a section at its exact station (arc length of the 90 degree
 *    arc of radius 30: 47.1238898038469).
 *  - a very small interval on a long line never makes more than ~4000 sections.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const TP = await imp('templates.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const same = (a, b, e = 1e-6) => a.length === b.length && a.every((v, i) => near(v, b[i], e));
const section = (s) => console.log('\n' + s);
const EX = TP.exampleTemplates('ft');
const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
function site(pts2, extra = {}, size = 200) {
  const p = new Project(), pts = []; let n = 1;
  for (let x = -20; x <= size; x += 10) for (let y = 0; y <= 200; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('ft', (s) => { s.templates = [tpl('curb', 'tp3')]; s.features = [{ id: 'f1', name: 'Island', pts: pts2, closed: false, use: 'off', ...extra }]; s.featureTemplates = [{ id: 'ft1', name: 'Curb', line: 'f1', tpl: 'tp3', side: 'both', on: true }]; });
  return p;
}
const stas = (p) => p.graded().items.find((x) => x.id === 'ft1').sections.map((s) => s.sta);
const line = [{ x: 20, y: 80, z: 101 }, { x: 100, y: 80, z: 101 }];

section('a straight line with no interval of its own (as before)');
{
  const p = site(line), s = stas(p);
  ok(same(s, [0, 10, 20, 30, 40, 50, 60, 70, 80]), 'a section every 10 ft from the start: 9 sections', s);
}
section('NEW: the feature line\'s own stroking interval');
{
  const p = site(line, { stroke: 4 }), s = stas(p);
  ok(same(s, Array.from({ length: 21 }, (_, i) => i * 4)), 'interval 4: a section every 4 ft, 21 sections', s);
  const q = site(line, { stroke: 0 });
  ok(same(stas(q), [0, 10, 20, 30, 40, 50, 60, 70, 80]), 'interval 0 (stroking off) keeps the old 10 ft');
  const r = site(line, { stroke: 25 });
  ok(same(stas(r), [0, 25, 50, 75, 80]), 'interval 25: 0 25 50 75 and the end', stas(r));
  const z = (pp, x, y) => pp.graded().surface.elevationAt(x, y);
  ok(near(z(p, 60, 82.3), 101.34, 0.02), 'the curb is built the same (top 101.34)', z(p, 60, 82.3));
  const j = JSON.parse(JSON.stringify(p.toJSON())); const back = Project.fromJSON(j).project;
  ok(same(stas(back), stas(p)), 'the interval is the line\'s own key: it survives Save and reopen');
}
section('NEW: a section at every corner');
{
  const L = [{ x: 20, y: 80, z: 101 }, { x: 53, y: 80, z: 101 }, { x: 53, y: 120, z: 101 }];
  const s = stas(site(L));
  ok(same(s, [0, 10, 20, 30, 33, 40, 50, 60, 70, 73]), 'corner at station 33 has a section, the grid is kept', s);
  const L2 = [{ x: 20, y: 80, z: 101 }, { x: 60.004, y: 80, z: 101 }, { x: 60.004, y: 119.996, z: 101 }];
  const s2 = stas(site(L2));
  ok(s2.filter((v) => Math.abs(v - 40) < 0.01).length === 1, 'a corner 0.004 ft from a grid station: one section there, at the corner', s2);
  ok(s2.every((v, i) => i === 0 || v - s2[i - 1] >= 0.01 - 1e-9), 'no two sections closer than the tolerance (0.01 ft)', s2);
  const L3 = [{ x: 20, y: 80, z: 101 }, { x: 40, y: 80, z: 101 }, { x: 60, y: 80, z: 102 }, { x: 100, y: 80, z: 102 }];
  ok(same(stas(site(L3)), [0, 10, 20, 30, 40, 50, 60, 70, 80]), 'a vertex that falls on the grid is one section, not two');
  const L4 = [{ x: 20, y: 80, z: 101 }, { x: 53, y: 80, z: 101 }, { x: 53, y: 120, z: 101 }];
  const q = site(L4, { stroke: 12 });
  ok(same(stas(q), [0, 12, 24, 33, 36, 48, 60, 72, 73]), 'corner plus the 12 ft interval', stas(q));
}
section('NEW: the start and end of a curve (PC and PT)');
{
  const R = 30, arcLen = (Math.PI / 2) * R;
  // a 90 degree arc of radius 30 from (20,80) to (50,110) (bulge tan(22.5 deg) = 0.41421356), then straight east 30 ft
  const A = [{ x: 20, y: 80, z: 101, b: Math.tan(Math.PI / 8) }, { x: 50, y: 110, z: 101 }, { x: 80, y: 110, z: 101 }];
  const s = stas(site(A));
  // the line is drawn as short chords within 0.01 ft of the true arc, so the station of PT is the chords' length (47.1188, 0.005 short of the true arc)
  const pt = s.find((v) => near(v, arcLen, 0.01));
  ok(pt !== undefined && s.filter((v) => Math.abs(v - arcLen) < 0.5).length === 1, 'the end of the arc (PT) has a section at its station (' + pt + ' for an arc of ' + arcLen.toFixed(4) + ')', s);
  ok(s.includes(0) && near(s[s.length - 1], arcLen + 30, 0.01), 'the start and the end of the line are there');
  ok(s.every((v, i) => i === 0 || v - s[i - 1] > 0.0099), 'no duplicates', s);
}
section('a cap on the number of sections');
{
  const long = [{ x: 0, y: 80, z: 101 }, { x: 30000, y: 80, z: 101 }];
  const p = site(long, { stroke: 0.5 }, 200);
  const rig = p.featureTemplateRig(p.state.featureTemplates[0]);
  ok(rig.ok && rig.asm.stationStep >= 30000 / 4000 - 1e-9, 'an interval of 0.5 ft on a 30,000 ft line is held to length / 4000 = 7.5 ft', rig.asm?.stationStep);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
