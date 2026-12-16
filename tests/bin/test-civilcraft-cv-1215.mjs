#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-cv-1215.mjs — CivilCraft 0.15, lane cvl (s-2918): FX.1298 mouse settings (wheel always zooms, right click = Enter),
 * FX.1299 template kinds (Site template) and 38 more material kinds, FX.1300 the seed terrain template "Pavement and base below the
 * terrain" (origin at the top left) and cut and fill measured to the bottom of the lowest component. DOM-free.
 *   node bin/test-civilcraft-cv-1215.mjs [--build dev]
 * The ground is flat at 100; the pad is 40 x 40 at 102 (1600 sq ft); the seed template is 5/12 ft of surface over 1 ft of base: 1.416667 deep.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const I18N = await imp('i18n.js'); I18N.init({ strings: EN });
const TP = await imp('templates.js');
const IM = await imp('input-mouse.js');
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

section('FX.1298 the wheel setting');
ok(IM.wheelAlwaysZoom() === false, 'the wheel starts in automatic (the default stays)');
IM.setWheelAlwaysZoom(true); ok(IM.wheelAlwaysZoom() === true, 'on: the wheel always zooms'); IM.setWheelAlwaysZoom(false);
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
for (const f of ['pointer-ui.js', 'profile-ui.js', 'sections-ui.js']) ok(/!wheelAlwaysZoom\(\) && \w+\.isSwipe\(e\)/.test(src(f)), f + ': a swipe pans only when the wheel is not set to always zoom');
ok(/!wheelAlwaysZoom\(\) && looksLikePad/.test(src('site-view3d.js')), 'the 3D view too');
const inc = fs.readFileSync(path.join(APP, 'settings.inc'), 'utf8');
ok(/name="cvRightEnter"/.test(inc) && /name="cvWheelZoom"/.test(inc), 'both check boxes are in Settings');
ok(/rightEnter: false, wheelZoom: false/.test(src('civilcraft.js')), 'both default to off');
ok(/dispatchEvent\(new KeyboardEvent\('keydown', \{ key: 'Enter'/.test(src('pointer-ui.js')), 'a right click sends the very same Enter the keyboard does');
for (const k of ['set.mouse', 'set.mouse.right', 'set.mouse.right.hint', 'set.mouse.wheel', 'set.mouse.wheel.hint']) ok(typeof EN[k] === 'string', 'text key ' + k);

section('FX.1299 template kinds and material kinds');
ok(['pavement', 'end', 'terrain'].every((k) => TP.TPL_KINDS.includes(k)) && TP.TPL_KINDS.includes('site'), 'the old kinds stay, "site" is added');
ok(EN['tpl.kind.pavement'] === 'Pavement (attaches outward)' && /^Site template/.test(EN['tpl.kind.site']), 'the old name stays; a Site template entry reads');
const asked = ['Barrier Block', 'Barrier Concrete', 'Barrier Noisewall', 'Cement Stabilized Soil', 'Curb Asphalt', 'Curb Concrete', 'Embankment Borrow', 'Embankment Fill', 'Excavation', 'Gutter Concrete', 'Null Component', 'Pavement Filling', 'Pavement Milling', 'Piles Sheet', 'Removal Pavement', 'Removal Base', 'Removal Structure', 'Removal Subbase', 'Removal Topsoil', 'Rock Cut', 'Sidewalk Concrete', 'Sidewalk HMA', 'Slope Armor', 'Slope Paving', 'Slope RipRap', 'Structural Backfill', 'Structural Base', 'Structural Excavation', 'Structure Concrete', 'Structure Steel', 'Surface Course Concrete', 'Surface Course HMA', 'Unsuitable', 'Wall Base', 'Wall Block', 'Wall Concrete', 'Wall Coping', 'Wall Footing'];
ok(asked.length === 38, '38 materials asked for');
const names = TP.COMP_KINDS.map((k) => EN['tpl.ck.' + k]);
ok(asked.every((n) => names.includes(n)), 'every one is in the material kind list under its own name', asked.filter((n) => !names.includes(n)));
ok(['surface', 'binder', 'base', 'subbase', 'concrete', 'wall', 'fill', 'topsoil', 'other'].every((k) => TP.COMP_KINDS.includes(k)) && new Set(TP.COMP_KINDS).size === TP.COMP_KINDS.length && TP.COMP_KINDS.length === 47, 'the nine old kinds stay, no duplicates, 47 in all');
ok(TP.COMP_KINDS.every((k) => typeof EN['tpl.ck.' + k] === 'string'), 'every kind has its text');
const raw = { name: 'Wall run', kind: 'site', params: [], points: [{ code: 'P1', from: '0', kind: 'slope', dx: 3, slope: 0, top: true }, { code: 'P2', from: 'P1', kind: 'vertical', dz: -2 }, { code: 'P3', from: '0', kind: 'vertical', dz: -2 }],
  components: [{ name: 'Wall', material: 'Concrete', kind: 'wall_concrete', pts: ['0', 'P1', 'P2', 'P3'] }] };
const c = TP.cleanTemplate(raw, 'ft');
ok(c.kind === 'site' && c.components[0].kind === 'wall_concrete', 'a site template with a new material kind survives cleaning (and a save)');
ok(TP.cleanTemplate({ ...raw, kind: 'nonsense' }, 'ft').kind === 'pavement' && TP.cleanTemplate({ ...raw, components: [{ ...raw.components[0], kind: 'nonsense' }] }, 'ft').components[0].kind === 'other', 'junk kinds fall back as before');
ok(!TP.templateProblems(c).some((p) => p.code === 'notop' || p.code === 'pavementends'), 'a site template has no problem a pavement would not have');
ok(TP.templateProblems({ ...c, points: [...c.points, { code: 'D', from: 'P1', kind: 'daylight', cut: 2, fill: 3, top: true }] }).some((p) => p.code === 'pavementends'), 'a site template that ends at the ground is flagged like a pavement');
const pj = new Project();
pj.change('t', (s) => { s.templates = [{ ...c, id: 'sx', source: 'project' }]; });
ok(JSON.parse(JSON.stringify(pj.state.templates))[0].kind === 'site', 'the project keeps it');

section('FX.1300 the seed terrain template, origin at the top left');
const seed = TP.exampleTemplates('ft').find((x) => x.id === 'ex-belowpave');
ok(seed && seed.kind === 'terrain' && EN[seed.name] === 'Pavement and base below the terrain', 'it is in the default library, a terrain template, named as asked');
const ev = TP.evalTemplate(seed, {});
const zs = ev.comps.flatMap((q) => q.poly.map((p) => p.z)), os = ev.comps.flatMap((q) => q.poly.map((p) => p.o));
ok(near(Math.max(...zs), 0) && near(Math.min(...os), 0), 'the 0,0 point is the top left: nothing above it, nothing left of it');
ok(near(Math.min(...zs), -(5 / 12 + 1), 1e-9), 'the lowest component ends 1.416667 ft below it');
const m = TP.exampleTemplates('m').find((x) => x.id === 'ex-belowpave'); ok(near(Math.min(...TP.evalTemplate(m, {}).comps.flatMap((q) => q.poly.map((p) => p.z))), -(0.125 + 0.3), 1e-9), 'in meters too: 0.425 m');
const L = TP.terrainLayers(seed, {});
ok(L.length === 2 && L.every((x) => x.where === undefined) && near(L[0].top, 0) && near(L[0].bottom, -5 / 12) && near(L[1].bottom, -(5 / 12 + 1)), 'two layers: surface course 0 to -5/12, base course below it');

section('Cut and fill to the bottom of the lowest component (a pad at 102 on ground 100, the seed template on the pad)');
const DEPTH = 5 / 12 + 1;
function site(basis) {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('all', (s) => {
    s.pads.push({ id: 'p1', name: 'Pad', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 });
    s.templates = [{ ...TP.cleanTemplate(JSON.parse(JSON.stringify(seed)), 'ft'), id: 'tp1', source: 'project' }];
    s.terrainTemplates = [{ id: 'tt1', name: 'Pavement', tpl: 'tp1', surface: 'fg', clip: { kind: 'pad', id: 'p1' } }];
  });
  p.setDisplay('secBasis', basis);
  return p;
}
const top = site('top').volumes(1), bot = site('bottom').volumes(1);
// by hand: fill over the pad to the finished grade = 2 x 1600 = 3200; to the bottom of the base = (2 - 1.416667) x 1600 = 933.33; the difference is 1.416667 x 1600 = 2266.67
ok(near(top.fill - bot.fill, DEPTH * 1600, 1e-6), 'the project volumes: fill is ' + (DEPTH * 1600).toFixed(2) + ' less to the bottom (top ' + top.fill.toFixed(2) + ', bottom ' + bot.fill.toFixed(2) + ')', [top.fill, bot.fill]);
ok(near(top.cut, bot.cut, 1e-9), 'the cut is the same (the subgrade is above the ground)');
const r = site('bottom').terrainResults()[0];
ok(r?.q?.ok && r.q.grade, 'the template\'s own result carries the grade figures');
const g = r.q.grade, rel = (a, b) => Math.abs(a - b) / b;
ok(near(g.depth, DEPTH, 1e-9), 'depth to the bottom = 1.416667');
ok(rel(g.fillFG, 3200) < 0.02 && g.cutFG < 1, 'to the finished grade: fill ~3200 (' + g.fillFG.toFixed(1) + '), no cut');
ok(rel(g.fillSub, (2 - DEPTH) * 1600) < 0.03 && g.cutSub < 1, 'to the bottom of the lowest component: fill ~' + ((2 - DEPTH) * 1600).toFixed(1) + ' (' + g.fillSub.toFixed(1) + '), no cut');
ok(rel(g.fillFG - g.fillSub, DEPTH * 1600) < 0.03, 'the template panel and the project volumes agree: the layers take ' + (g.fillFG - g.fillSub).toFixed(1) + ' out of the fill');
// a thick template cuts: pad at 100.5, 1.416667 deep -> subgrade 99.083, ground 100: 0.9167 x 1600 of cut, no fill
{
  const p = site('bottom'); p.change('low', (s) => { s.pads[0].z = 100.5; });
  const q = p.terrainResults()[0].q.grade;
  ok(rel(q.cutSub, (DEPTH - 0.5) * 1600) < 0.03 && q.fillSub < 1 && rel(q.fillFG, 800) < 0.03, 'a low pad (100.5): to the grade fill ~800; to the bottom a cut of ~' + ((DEPTH - 0.5) * 1600).toFixed(0) + ' (' + q.cutSub.toFixed(0) + ')');
}
// a template laid on the existing ground is not given a grade table
{ const p = site('bottom'); p.change('eg', (s) => { s.terrainTemplates[0].surface = 'eg'; s.terrainTemplates[0].clip = { kind: 'pad', id: 'p1' }; });
  ok(!p.terrainResults()[0].q.grade, 'on the existing ground: no cut and fill table (nothing proposed)'); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
