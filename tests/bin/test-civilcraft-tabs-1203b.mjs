#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-tabs-1203b.mjs — FX.805 (s-2467): the ribbon tabs by discipline. DOM-free, in Node.
 *
 *   node bin/test-civilcraft-tabs-1203b.mjs [--build dev|x.y] [--verbose]
 *
 * Hand-checked: tab list and order in both styles; every command on exactly one tab per style (moved, never copied); none lost against the
 * command lists the two styles had before FX.805 (copied below); Home's Create arrow list is shorter (32 -> 2); the tabs hold what the
 * discipline says; the workspace layouts' ribbon (workspace-civilcraft.js LAYOUT) knows each new group.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const IC = await import(pathToFileURL(path.join(APP, 'input-civilcraft.js')).href);
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m, d === undefined ? '' : JSON.stringify(d)); } };
const section = (s) => console.log('\n== ' + s);

// the command lists the styles had before FX.805 (sorted)
const BEFORE = {
  ribbon: ["design.alignment","design.pad","design.pipe","design.profile","design.pvi-add","edit.copy","edit.cut","edit.delete","edit.duplicate","edit.paste","edit.paste-in-place","edit.select-all","edit.select-none","export.dwg","export.dxf","export.ifc","export.landxml","export.pdf","file.open","gis.analysis","gis.basemap","gis.crs","gis.export","gis.import","gis.table","measure.label-point","measure.label-slope","measure.label-soe","measure.labels","measure.station","measure.two-point","surface.asbuilt","surface.boundary","surface.breakline","surface.cad-open","surface.corridor-templates","surface.corridors","surface.design-point","surface.eg-earthwork","surface.eg-pond","surface.eg-progress","surface.eg-rain","surface.eg-route","surface.eg-site","surface.feature","surface.feature-groups","surface.fences","surface.fl-break","surface.fl-extend","surface.fl-group","surface.fl-join","surface.fl-long","surface.fl-offset","surface.fl-reverse","surface.fl-slope","surface.fl-team","surface.fl-terrain","surface.fl-trim","surface.free-section","surface.geo-link","surface.geo-mine","surface.geo-rail","surface.geo-road","surface.geo-soil","surface.geo-survey","surface.grades","surface.ground-contours","surface.issues","surface.landscape","surface.mass","surface.mass-options","surface.measure","surface.parking","surface.point-groups","surface.powerlines","surface.ramp","surface.river","surface.sample-lines","surface.scan-start","surface.section-lines","surface.sections","surface.solar","surface.surface-merge","surface.terrain-templates","surface.terrains","surface.util-run","surface.utilities","surface.water","view.fit","view.select","view.view3d"],
  drafting: ["design.alignment","design.pad","design.pipe","design.profile","design.pvi-add","edit.copy","edit.cut","edit.delete","edit.duplicate","edit.paste","edit.paste-in-place","edit.select-all","edit.select-none","export.dwg","export.dxf","export.ifc","export.landxml","export.pdf","gis.analysis","gis.basemap","gis.crs","gis.export","gis.import","gis.table","measure.label-point","measure.label-slope","measure.label-soe","measure.labels","measure.station","measure.two-point","surface.asbuilt","surface.boundary","surface.breakline","surface.cad-open","surface.corridor-templates","surface.corridors","surface.design-point","surface.eg-earthwork","surface.eg-pond","surface.eg-progress","surface.eg-rain","surface.eg-route","surface.eg-site","surface.feature","surface.feature-groups","surface.fences","surface.fl-break","surface.fl-extend","surface.fl-group","surface.fl-join","surface.fl-long","surface.fl-offset","surface.fl-reverse","surface.fl-slope","surface.fl-team","surface.fl-terrain","surface.fl-trim","surface.free-section","surface.geo-link","surface.geo-mine","surface.geo-rail","surface.geo-road","surface.geo-soil","surface.geo-survey","surface.grades","surface.ground-contours","surface.issues","surface.landscape","surface.mass","surface.mass-options","surface.measure","surface.parking","surface.point-groups","surface.powerlines","surface.ramp","surface.river","surface.sample-lines","surface.scan-start","surface.section-lines","surface.sections","surface.solar","surface.surface-merge","surface.terrain-templates","surface.terrains","surface.util-run","surface.utilities","surface.water","view.fit","view.select","view.view3d"],
};
const items = (pn) => [...pn.items.flatMap((i) => (typeof i === 'string' ? [i] : i.id ? [i.id] : i.split || [])), ...(pn.more || [])];
const tabsOf = (k) => IC.STYLES[k].tabs.filter((tb) => !/landscape|powerlines/.test(tb.label));
const idsOf = (tb) => tb.panels.flatMap(items);
const name = (tb) => tb.label.replace('input.m.', '');
const tabHolding = (k, id) => tabsOf(k).filter((tb) => idsOf(tb).includes(id)).map(name);
const ORDER = { ribbon: 'home,drawing,geometry,surfaces,site,corridors,drainage,modify,geolocation,view,output', drafting: 'home,drawing,geometry,surfaces,site,corridors,drainage,insert,output' };   // FX.958 (12-09): the Drawing tab comes after Home

section('Tab list and order');
for (const k of ['ribbon', 'drafting']) {
  ok(tabsOf(k).map(name).join() === ORDER[k], k + ': tabs ' + ORDER[k], tabsOf(k).map(name));
  ok(tabsOf(k).length === (k === 'ribbon' ? 11 : 9), k + ': tab count ' + tabsOf(k).length);
}
ok(EN['input.m.drainage'] === 'Drainage and utilities' && EN['input.m.site'] === 'Site' && EN['input.m.corridors'] === 'Corridors', 'the three new tabs have names');
ok(tabsOf('ribbon').length - 8 === 3, 'ribbon: three tabs added (Site, Corridors, Drainage and utilities), as agreed');
{
  const dr = IC.STYLES.ribbon.tabs.find((t) => name(t) === 'drainage');
  ok(dr.panels.map((p) => p.label).join() === 'input.m.drainagegrp,input.m.utilitiesgrp', 'ONE Drainage and utilities tab with two groups (Utilities has 3 tools, under 4)');
  ok(dr.panels[0].items.length === 4 && dr.panels[1].items.length === 3, 'Drainage 4 tools, Utilities 3 tools');
}

section('Each command on exactly one tab, none lost');
for (const k of ['ribbon', 'drafting']) {
  const now = new Set(tabsOf(k).flatMap(idsOf));
  ok(BEFORE[k].every((id) => now.has(id)), k + ': no command lost', BEFORE[k].filter((id) => !now.has(id)));
  const NEWER = ['surface.table-points', 'surface.table-parcels', 'surface.table-courses', 'surface.parcel-row', 'surface.element-styles', 'surface.fl-flatten', 'surface.fl-elevpoint', 'surface.boundary-extract', 'surface.boundary-remove', 'surface.erosion', 'edit.my-objects', 'surface.offset-alignment', 'surface.points', 'surface.triangles', 'design.alignment-from-line', 'surface.station-offset', 'surface.edit-boundary', 'surface.tin-tri', 'surface.tin-add', 'surface.tin-rm', 'surface.tin-flip', 'surface.tin-line', 'surface.tin-unedit', 'surface.tin-reset', 'surface.surface-volume',
    // 0.17: the coordinate grid, Offset surface, four feature line commands, curve returns and intersections, the machine control export and the rendered picture
    'surface.coord-grid', 'surface.offset-surface', 'surface.fl-drape', 'surface.fl-update', 'surface.fl-quickft', 'surface.fl-boundary', 'surface.intersection-corridors', 'surface.curve-return', 'surface.ix-new', 'surface.ix-edit', 'surface.ix-rebuild', 'surface.ix-explode', 'export.machine', 'export.render'];   /* MW.172 */   // 0.13.1 s-2582 / s-2578: Edit boundary, the Edit surface tools and Station and offset input; 0.13 FX.845 (s-2486): Points and Triangles on the Surfaces tab; 0.13 PO.3 (civil-13): My objects, in the Edit group, not a discipline tool; 0.13 WB.11: Offset alignment, in the Corridors group
  const DRAWN = (id) => id.startsWith('cvdraw.') || id === 'surface.create-points' || id.startsWith('survey.') || id === 'measure.label-bearing';   // FX.958; s-2732: the surveyor's Inverse, Best fit and bearing labels: the Drawing tab's commands (and today's Tangent arc, Fillet), Create points
  ok([...now].every((id) => BEFORE[k].includes(id) || NEWER.includes(id) || DRAWN(id)), k + ': nothing new appears', [...now].filter((id) => !BEFORE[k].includes(id) && !NEWER.includes(id) && !DRAWN(id)));
  const reg = new Set(IC.COMMANDS.map((c) => c.id));
  ok([...now].every((id) => reg.has(id)), k + ': every listed id is a registry command');
  const unnamed = NEWER.filter((id) => !EN[IC.COMMANDS.find((c) => c.id === id)?.label]?.trim());
  ok(!unnamed.length, k + ': every newer command has a name', unnamed);
  ok(NEWER.every((id) => now.has(id)), k + ': every newer command is on a tab', NEWER.filter((id) => !now.has(id)));
  // Measure is on Home (its own group) and Surfaces > Analyze, as since 0.12: the one command on two tabs
  const twice = [...now].filter((id) => tabHolding(k, id).length !== 1 && id !== 'surface.measure');
  ok(!twice.length, k + ': every other command on exactly one tab', twice.map((id) => [id, tabHolding(k, id)]));
  const within = tabsOf(k).flatMap((tb) => tb.panels.flatMap((p) => { const l = items(p); return l.filter((id, i) => l.indexOf(id) !== i); }));
  ok(!within.length, k + ': no command twice inside a group', within);
}

section('What each tab holds');
const WANT = {
  surfaces: ['surface.breakline', 'surface.boundary', 'surface.terrains', 'surface.terrain-templates', 'surface.surface-merge', 'surface.ground-contours', 'surface.grades', 'surface.measure', 'surface.eg-earthwork', 'surface.eg-progress', 'surface.geo-soil', 'surface.offset-surface'],
  site: ['design.pad', 'surface.parking', 'surface.fences', 'surface.ramp', 'surface.feature', 'surface.feature-groups', 'surface.erosion', 'surface.mass', 'surface.mass-options', 'surface.solar', 'surface.eg-site',
    'surface.fl-terrain', 'surface.fl-group', 'surface.fl-offset', 'surface.fl-slope', 'surface.fl-long', 'surface.fl-trim', 'surface.fl-extend', 'surface.fl-break', 'surface.fl-join', 'surface.fl-reverse', 'surface.fl-team', 'surface.fl-flatten', 'surface.fl-elevpoint', 'surface.fl-drape', 'surface.fl-update', 'surface.fl-quickft', 'surface.fl-boundary'],
  corridors: ['surface.corridors', 'surface.corridor-templates', 'surface.geo-road', 'surface.geo-rail', 'surface.eg-route', 'surface.intersection-corridors', 'surface.curve-return', 'surface.ix-new', 'surface.ix-edit', 'surface.ix-rebuild', 'surface.ix-explode'],
  drainage: ['design.pipe', 'surface.eg-rain', 'surface.eg-pond', 'surface.river', 'surface.utilities', 'surface.util-run', 'surface.water'],
  geometry: ['surface.sections', 'surface.sample-lines', 'surface.free-section', 'surface.section-lines', 'surface.geo-survey', 'design.alignment', 'design.profile', 'surface.design-point', 'surface.coord-grid'],
  output: ['export.machine', 'export.render'],
};
for (const [tab, ids] of Object.entries(WANT)) for (const k of ['ribbon', 'drafting'])
  ok(ids.every((id) => tabHolding(k, id).includes(tab)), k + ': ' + tab + ' holds its ' + ids.length + ' tools', ids.filter((id) => !tabHolding(k, id).includes(tab)));
ok(['surface.sample-lines', 'surface.sections'].every((id) => tabHolding('ribbon', id).join() === 'geometry'), 'Sample lines and Sections stay on Geometry');
ok(tabHolding('ribbon', 'surface.issues').join() === 'view' && tabHolding('drafting', 'surface.issues').join() === 'home', 'Issues: View tab (ribbon), Home (Drafting)');

section('Home keeps the short things');
{
  const home = IC.STYLES.ribbon.tabs[0], create = home.panels.find((p) => p.label === 'input.m.create');
  const beforeArrow = 32, now = (create.more || []).length;
  ok(now < beforeArrow && now === 2, 'Home > Create arrow list ' + beforeArrow + ' -> ' + now, now);
  ok(items(create).join() === 'surface.geo-mine,surface.geo-link,surface.landscape,surface.powerlines', 'Home > Create holds only what fits no tab', items(create));
ok(home.panels.map((p) => p.label.replace('input.m.', '')).join() === 'ground,create,measure,styles', 'Home: ground data, create, measure, styles (s-3194: Element styles on Home)');
  const dh = IC.STYLES.drafting.tabs[0];
  const draw = dh.panels.find((p) => p.label === 'input.m.draw');
  ok(items(draw).join() === 'surface.geo-mine,surface.geo-link,surface.landscape,surface.powerlines', 'Drafting Home: short Draw list (was 36)', items(draw));
}

section('Typed names unchanged, workspace layouts know the groups');
{
  const typed = IC.STYLES.drafting.typed;
  for (const [id, w] of [['design.pad', 'PAD'], ['design.pipe', 'PIPE'], ['surface.terrains', 'TERRAINS'], ['surface.surface-merge', 'MERGE'], ['surface.corridors', 'CORRIDORS'], ['surface.feature', 'FL'], ['surface.sample-lines', 'SAMPLELINES'], ['surface.fl-offset', 'FLOFFSET'], ['surface.breakline', 'BREAKLINE']])
    ok((typed[id] || []).includes(w), 'typed ' + w + ' still runs ' + id);
  const ws = fs.readFileSync(path.join(APP, 'workspace-civilcraft.js'), 'utf8');
  const groups = new Set(IC.STYLES.ribbon.tabs.slice(2, 6).flatMap((tb) => tb.panels.map((p) => p.label.replace('input.m.', ''))));   // the groups of the discipline tabs
  const miss = [...groups].filter((g) => !/^(ls-|pl-)/.test(g) && !new RegExp('^  ' + g + ': \\{', 'm').test(ws));
  ok(!miss.length, 'workspace-civilcraft.js LAYOUT has every ribbon group', miss);
  const lay = (g) => { const m = ws.match(new RegExp('^  ' + g + ": \\{ large: \\[([^\\]]*)\\], small: \\[([^\\]]*)\\]", 'm')); return m ? (m[1] + ',' + m[2]).match(/'[^']+'/g)?.map((x) => x.slice(1, -1)) || [] : []; };
  for (const tb of IC.STYLES.ribbon.tabs.slice(2, 6)) for (const p of tb.panels) {
    const g = p.label.replace('input.m.', ''), a = lay(g), all = items(p);
    ok(a.every((id) => all.includes(id)), 'layout group ' + g + ' names only its own commands', a.filter((id) => !all.includes(id)));
  }
  for (const k of ['input.m.site', 'input.m.corridors', 'input.m.drainage', 'input.m.sitedesign', 'input.m.features', 'input.m.terrains', 'input.m.roadrail', 'input.m.drainagegrp', 'input.m.utilitiesgrp', 'input.m.review'])
    ok(EN[k], 'words exist: ' + k);
}

console.log('\ntest-civilcraft-tabs-1203b: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
