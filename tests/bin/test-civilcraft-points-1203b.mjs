#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-points-1203b.mjs — FX.801 (s-2347): the Geometry ribbon tab, the Pick buttons' edits of a point, snapping a dragged point. DOM-free, in Node.
 *
 *   node bin/test-civilcraft-points-1203b.mjs [--build dev|x.y] [--verbose]
 *
 * Hand-checked: Geometry holds points, alignments, profiles, sections, import and export; the tab count is one more than before (ribbon 6 -> 7, drafting 3 -> 4)
 * and no command is lost or shown on two tabs; a Pick of a position or an elevation is one undo step; a dragged point snaps to another point or vertex but never to itself.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PE = await mod('point-edit.js');
const PJ = await mod('project.js');
const PTS = await mod('points.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (s) => console.log('\n== ' + s);

const csv = fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/site-topo.csv'), 'utf8');
const fresh = () => { const p = new PJ.Project(); p.setPoints(PTS.parsePoints(csv).points, 'site-topo.csv'); return p; };


const IC = await mod('input-civilcraft.js');
const SN = await mod('snap.js');
const tabsOf = (k) => IC.STYLES[k].tabs.filter((tb) => !['input.m.landscape', 'input.m.powerlines'].includes(tb.label));
const idsOf = (tb) => tb.panels.flatMap((p) => [...p.items, ...(p.more || [])].flatMap((it) => (typeof it === 'string' ? [it] : it.split ? it.split : [it.id])));

section('Geometry tab');
for (const [k, before] of [['ribbon', 6], ['drafting', 3]]) {
  const tabs = tabsOf(k), geo = tabs.find((tb) => tb.label === 'input.m.geometry');
  ok(!!geo, k + ': a Geometry tab exists');
  // FX.805 moved the tab counts on (ribbon 7 -> 10, Drafting 4 -> 8): Geometry is still the first shared tab. FX.958 put the Drawing tab between Home and it.
  ok(tabs[1]?.label === 'input.m.drawing' && tabs[2] === geo, k + ': Home, Drawing, then Geometry');
  const g = idsOf(geo);
  for (const id of ['surface.design-point', 'surface.point-groups', 'design.alignment', 'design.profile', 'design.pvi-add', 'surface.sections', 'surface.free-section', 'surface.section-lines', 'export.landxml', 'gis.import', 'gis.export'])
    ok(g.includes(id), k + ': Geometry holds ' + id);
  // moved, not copied: each of them is on no other tab
  for (const id of g) ok(tabs.filter((tb) => idsOf(tb).includes(id)).length === 1 || id === 'surface.measure', k + ': ' + id + ' on one tab only');
  ok(geo.panels.map((p) => p.label.replace('input.m.', '')).join() === 'points,alignments,profiles,sections,exchange', k + ': groups points, alignments, profiles, sections, exchange');
}
{
  // every command of the registry that either style listed before is still listed (the old lists, from FX.724)
  const all = new Set(IC.COMMANDS.map((c) => c.id));
  const listed = new Set(tabsOf('ribbon').flatMap(idsOf));
  for (const id of ['surface.design-point', 'surface.point-groups', 'design.alignment', 'design.pad', 'design.pipe', 'surface.feature', 'surface.breakline', 'surface.boundary', 'export.landxml', 'export.dxf', 'export.dwg', 'export.ifc', 'gis.export', 'gis.import', 'file.open', 'surface.cad-open'])
    ok(all.has(id) && listed.has(id), 'ribbon still lists ' + id);
  ok(!idsOf(tabsOf('ribbon').find((tb) => tb.label === 'input.m.surfaces')).includes('surface.design-point'), 'Surfaces no longer holds the design point');
  ok(!idsOf(tabsOf('ribbon').find((tb) => tb.label === 'input.m.output')).includes('export.landxml'), 'Output no longer holds LandXML');
}

section('A Pick edits one point, one undo step each');
{
  const p = fresh(); const n = p.points[0].n, z0 = p.points[0].z, x0 = p.points[0].x;
  const u0 = p.undoStack.length;
  let r = PE.editPoint(p, n, { x: 1000.5, y: 2000.25 }, { label: 'Pick position' });   // the Easting / Northing Pick: one snapped place
  ok(r.ok && p.points[0].x === 1000.5 && p.points[0].y === 2000.25 && p.points[0].z === z0, 'position set, elevation kept');
  ok(p.undoStack.length === u0 + 1, 'one undo step for the position');
  r = PE.editPoint(p, n, { z: 123.456 }, { label: 'Pick elevation' });   // the Elevation Pick
  ok(r.ok && p.points[0].z === 123.456 && p.points[0].x === 1000.5, 'elevation set, position kept');
  ok(p.undoStack.length === u0 + 2, 'one undo step for the elevation');
  p.undo(); ok(p.points[0].z === z0 && p.points[0].x === 1000.5, 'undo takes the elevation back only');
  p.undo(); ok(p.points[0].x === x0, 'undo takes the position back');
  r = PE.editPoint(p, n, { x: x0, y: p.points[0].y }); ok(!r.ok && !r.message, 'picking the place it is on changes nothing and adds no step');
}

section('Snap targets a dragged point lands on');
{
  const state = { alignments: [], pads: [{ id: 'p1', pts: [{ x: 100, y: 100, z: 50 }, { x: 140, y: 100, z: 50 }, { x: 140, y: 140, z: 50 }, { x: 100, y: 140, z: 50 }], z: 50 }], features: [{ id: 'f1', pts: [{ x: 10, y: 10, z: 7 }, { x: 60, y: 10, z: 9 }] }] };
  const toScreen = (x, y) => ({ x: x * 2, y: y * 2 });   // 2 px per foot
  const t = SN.snapTargets(state);
  const a = SN.nearestSnap(t, toScreen, { x: 2 * 141, y: 2 * 99 }, 10);   // 1 ft off the pad corner (140, 100)
  ok(a && a.x === 140 && a.y === 100 && a.z === 50 && a.kind === 'corner', 'near a pad corner: lands on it, with its elevation 50');
  const b = SN.nearestSnap(t, toScreen, { x: 2 * 80, y: 2 * 80 }, 10);
  ok(b === null, 'nowhere near anything: no snap');
  const m = SN.segmentSnap(SN.snapSegments(state), { x: 35, y: 10.3 }, 10 / 2, {});
  ok(m && Math.abs(m.x - 35) < 1e-9 && Math.abs(m.y - 10) < 1e-9 && Math.abs(m.z - 8) < 1e-9, 'on a feature line: the nearest place, elevation read along it = 8');
}

console.log(`\ntest-civilcraft-points-1203b: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
