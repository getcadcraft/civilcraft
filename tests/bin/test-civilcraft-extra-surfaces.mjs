#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// civilcraft#6: more than one TIN surface in a project. The project API (extra-surfaces.js), the project file, LandXML open and export,
// IFC import and export, and switching the existing ground.   node bin/test-civilcraft-extra-surfaces.mjs [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { init, t } = await mod('i18n.js');
init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await mod('project.js'), XS = await mod('extra-surfaces.js'), { mountFiles } = await mod('files-ui.js');
const { readLandXml } = await mod('landxml.js'), IM = await mod('ifc-civil-model.js'), IW = await mod('ifc-civil.js'), RD = await mod('ifc-civil-read.js'), S3 = await mod('site3d.js');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };
const section = (s) => console.log('\n== ' + s);

/** A square TIN `n` × `n` cells, x from x0, height z0 + slope·x (two triangles a cell). */
function grid(x0, y0, n, z0, slope = 0.01, step = 10) {
  const pts = [], faces = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push({ x: x0 + i * step, y: y0 + j * step, z: z0 + slope * i * step });
  const at = (i, j) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)]); faces.push([at(i, j), at(i + 1, j + 1), at(i, j + 1)]); }
  return { pts, faces };
}
const lx = (name, g, id) => `<Surface name="${name}"><Definition surfType="TIN"><Pnts>${g.pts.map((p, i) => `<P id="${i + 1}">${p.y} ${p.x} ${p.z}</P>`).join('')}</Pnts><Faces>${g.faces.map((f) => `<F>${f.map((i) => i + 1).join(' ')}</F>`).join('')}</Faces></Definition></Surface>`;
const landxml = (surfs) => `<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units><Project name="Two surfaces"/><Surfaces>${surfs.join('')}</Surfaces></LandXML>`;
const A = grid(1000, 2000, 4, 100), B = grid(1000, 2000, 4, 95), C = grid(1000, 2000, 3, 90);

section('the project API');
{
  const p = new Project(); p.state.units = 'm';
  ok(!('surfaces' in p.toJSON()), 'a project with no extra surfaces writes no `surfaces` key (older files stay as they were)');
  p.setTin('ground', { pts: A.pts, faces: A.faces }, (st) => { st.surface.name = 'Existing'; });
  const n0 = p.undoStack.length;
  const ids = p.addExtraSurfaces('add', [{ name: 'Stripped', ...B, from: 'ifc' }, { name: 'Stockpile', ...C }]);
  ok(ids.length === 2 && p.extraList().length === 2 && p.undoStack.length === n0 + 1, 'two extra surfaces in ONE undo step', [ids, p.undoStack.length - n0]);
  ok(p.extraBuilt(ids[0]).surface?.stats().triangles === 32 && p.extraBuilt(ids[1]).surface?.stats().triangles === 18, 'each builds its own surface');
  p.undo(); ok(p.extraList().length === 0 && p.xtins.size === 0 && !('surfaces' in p.toJSON()), 'undo takes both out (list and triangles)');
  p.redo(); ok(p.extraList().length === 2 && p.xtins.size === 2, 'redo brings them back');
  // the project file
  const json = JSON.parse(JSON.stringify(p.toJSON()));
  ok(Array.isArray(json.surfaces) && json.surfaces.length === 2 && json.surfaces[0].tin.pts.length === 25 && json.surfaces[0].from === 'ifc', 'saved in the project file with its triangles');
  const q = Project.fromJSON(json).project;
  ok(q.extraList().map((m) => m.name).join('|') === 'Stripped|Stockpile' && q.xtins.size === 2 && q.extraBuilt(q.extraList()[1].id).surface.stats().triangles === 18, 'opened again: the same names and triangles');
  ok(q.extraList().every((m, i) => m.id === json.surfaces[i].id) && /^sf\d+$/.test(q.nextId('sf')), 'ids kept, new ids go past them');
  // 3D
  const v = q.extraViews3d(); ok(v.length === 2, 'both are in the 3D view list');
  q.showExtraSurface(q.extraList()[0].id, false); ok(q.extraViews3d().length === 1, 'Show in 3D off takes one out');
  q.showExtraSurface(q.extraList()[0].id, true);
  ok(q.extraForExport().length === 2 && q.extraForExport()[0].pts.length === 25, 'both are offered to the exporters');
  // rename / remove
  q.renameExtraSurface(q.extraList()[0].id, 'Stripped surface'); ok(q.extraList()[0].name === 'Stripped surface', 'rename');
  q.undo(); ok(q.extraList()[0].name === 'Stripped', 'rename undoes');
  const rid = q.extraList()[1].id; q.removeExtraSurface(rid);
  ok(q.extraList().length === 1 && !q.xtins.has(rid), 'remove'); q.undo(); ok(q.extraList().length === 2 && q.xtins.has(rid), 'remove undoes');
}

section('switching the existing ground');
{
  const p = new Project(); p.state.units = 'm';
  p.setTin('ground', { pts: A.pts, faces: A.faces }, (st) => { st.surface.name = 'Existing'; });
  const [b] = p.addExtraSurfaces('add', [{ name: 'Stripped', ...B }]);
  const z0 = p.eg().surface.elevationAt(1010, 2010);
  const n0 = p.undoStack.length;
  ok(p.useExtraAsGround(b) && p.undoStack.length === n0 + 1, 'Use as existing ground is one undo step');
  ok(p.state.surface.name === 'Stripped' && Math.abs(p.eg().surface.elevationAt(1010, 2010) - (z0 - 5)) < 1e-9, 'the chosen surface is the existing ground (5 m lower)');
  ok(p.extraList().length === 1 && p.extraList()[0].name === 'Existing' && p.extraList()[0].id !== b, 'the old ground is kept as an extra surface');
  p.undo();
  ok(p.state.surface.name === 'Existing' && Math.abs(p.eg().surface.elevationAt(1010, 2010) - z0) < 1e-9 && p.extraList()[0].name === 'Stripped' && p.xtins.has(b), 'undo puts it all back');
  // a ground built from survey points becomes an extra TIN when it is replaced
  const q = new Project(); q.state.units = 'm';
  q.setPoints(A.pts.map((x, i) => ({ n: String(i + 1), x: x.x, y: x.y, z: x.z, d: '' })), 'pts');
  const [c] = q.addExtraSurfaces('add', [{ name: 'Other', ...B }]);
  ok(!q.state.surface.tin && q.eg().surface, 'a ground built from points');
  q.useExtraAsGround(c);
  ok(q.state.surface.tin && q.extraList().length === 1 && q.extraBuilt(q.extraList()[0].id).surface.stats().points === 25, 'the points ground is kept as a TIN extra');
}

section('limits and untrusted files');
{
  const many = Array.from({ length: XS.MAX_EXTRA + 6 }, (_, i) => ({ id: 'sf' + (i + 1), name: 'S' + i, tin: { pts: C.pts, faces: C.faces } }));
  const bad = [{ name: 'no faces', tin: { pts: C.pts, faces: [] } }, { name: 'hole', tin: { pts: [null, ...C.pts], faces: C.faces } }, { name: 'index', tin: { pts: C.pts, faces: [[0, 1, 99999]] } }, null, 5, { name: 'x' }];
  const base = { format: 'civilcraft-project', version: 1, name: 'x', units: 'm', points: [] };
  let r = Project.fromJSON({ ...base, surfaces: [...bad, ...many] });
  ok(r.project.extraList().length === XS.MAX_EXTRA, 'at most ' + XS.MAX_EXTRA + ' extra surfaces are kept', r.project.extraList().length);
  ok(r.notes.some((n) => n === t('xs.open.dropped', { n: 4 + 6 })), 'what was left out is said (four bad objects + the six over the limit)', r.notes);
  ok(new Set(r.project.extraList().map((m) => m.id)).size === r.project.extraList().length, 'ids are unique');
  r = Project.fromJSON({ ...base, surfaces: [{ id: 'sf1', name: 'a', tin: C }, { id: 'sf1', name: 'b', tin: C }, { id: '<b>', name: '\u0000x\u0001'.repeat(100), tin: C }] });
  const L = r.project.extraList();
  ok(L.length === 3 && new Set(L.map((m) => m.id)).size === 3 && L.every((m) => /^sf\d+$/.test(m.id)) && L[2].name.length <= 120 && !/[\u0000-\u001f]/.test(L[2].name), 'repeated or odd ids are made new; names are cleaned and cut', L);
  ok(Project.fromJSON({ ...base, surfaces: 'nope' }).project.extraList().length === 0 && Project.fromJSON({ ...base }).project.extraList().length === 0, 'a file with no (or a broken) list opens with none');
  const p = new Project(); p.addExtraSurfaces('x', many.map((x) => ({ name: x.name, ...C })));
  ok(p.extraList().length === XS.MAX_EXTRA, 'adding past the limit keeps ' + XS.MAX_EXTRA);
}

section('LandXML: open, save and reopen, export');
{
  let exported;
  const ctx = { project: new Project(), view: { fit() {}, invalidateScene() {} }, say() {}, busy() {}, confirmDiscard: async () => true, refresh() {}, rebind() {}, eg: () => ctx.project.eg(), graded: () => ctx.project.graded(), gisReg: { extents: [] }, fileHost: { download(blob) { exported = blob; } } };
  const files = mountFiles(ctx);
  await files.openText(landxml([lx('Existing ground', A), lx('Stripped', B), lx('Stockpile', C)]), 'two.xml');
  const p = ctx.project;
  ok(p.state.surface.name === 'Existing ground' && p.eg().surface.stats().triangles === 32, 'the first surface is the existing ground');
  ok(p.extraList().map((m) => m.name).join('|') === 'Stripped|Stockpile' && p.extraList().every((m) => m.from === 'landxml'), 'the other two are kept as extra surfaces');
  ok(p.undoStack.length === 0, 'opening leaves no undo step');
  ok(ctx.lastReport?.some((n) => n.includes('Stripped') && n.includes('Stockpile') && n.includes('2')), 'the open note names them (it no longer says they were lost)', ctx.lastReport);
  ok(!ctx.lastReport?.some((n) => /Only the first surface/.test(n)), 'no "only the first surface" note');
  const file = JSON.parse(JSON.stringify(p.toJSON()));
  await files.openText(JSON.stringify(file), 'two.civilcraft.json');
  ok(ctx.project.extraList().length === 2 && ctx.project.extraBuilt(ctx.project.extraList()[0].id).surface.stats().triangles === 32, 'save and reopen: still there');
  exported = null; files.exportLandXml();
  const back = readLandXml(await exported.text());
  ok(back.surfaces.map((s) => s.name).join('|') === 'Existing ground|Stripped|Stockpile', 'LandXML export writes all three surfaces', back.surfaces.map((s) => s.name));
  ok(back.surfaces[1].faces.length === 32 && back.surfaces[2].faces.length === 18, 'with their triangles', back.surfaces.map((s) => s.faces.length));
  const zs = (s) => s.pts.map((q) => q.z);
  ok(Math.max(...zs(back.surfaces[1])) === Math.max(...B.pts.map((q) => q.z)), 'and their elevations');
  // the ground can be switched, and the export follows
  ctx.project.useExtraAsGround(ctx.project.extraList()[0].id);
  exported = null; files.exportLandXml();
  const b2 = readLandXml(await exported.text());
  ok(b2.surfaces.length === 3 && b2.surfaces[0].name === 'Stripped' && b2.surfaces.map((s) => s.name).includes('Existing ground'), 'after switching: three surfaces, the new ground first', b2.surfaces.map((s) => s.name));
  // a file with a surface that has no triangles
  const flat = landxml([lx('Ground', A), '<Surface name="Grid"><Definition surfType="GRID"><Pnts><P id="1">1 2 3</P></Pnts></Definition></Surface>']);
  await files.openText(flat, 'flat.xml');
  ok(ctx.project.extraList().length === 0, 'a surface with no triangles is not made an extra');
}

section('IFC: export the extra surfaces, import them back');
{
  const p = new Project(); p.state.units = 'm'; p.state.name = 'ifc two';
  p.setTin('ground', { pts: A.pts, faces: A.faces }, (st) => { st.surface.name = 'Existing ground'; });
  p.addExtraSurfaces('add', [{ name: 'Stripped surface', ...B }, { name: 'Proposed stockpile', ...C }]);
  const model = IM.civilIfcModel(p, { lat: 48.75, lon: 9 });
  ok(model.surfaces.map((s) => s.key).join(',') === 'eg,xs:' + p.extraList()[0].id + ',xs:' + p.extraList()[1].id, 'the model lists the ground and each extra');
  for (const schema of IW.SCHEMAS) {
    const text = IW.writeCivilIfc(model, { schema, now: new Date('2026-11-26T00:00:00Z'), seed: 'xs' }).text;
    const r = RD.readCivilIfc(new TextEncoder().encode(text), { units: 'm' });
    const names = r.surfaces.map((s) => s.name).sort().join('|');
    ok(names === 'Existing ground|Proposed stockpile|Stripped surface', schema + ': three surfaces in the file', names);
    ok(r.surfaces.find((s) => s.name === 'Proposed stockpile').kind === 'terrain', schema + ': an extra named "Proposed…" still reads as a terrain surface');
    const q = new Project(); q.state.units = 'm';
    const res = RD.applyIfcImport(q, r, { eg: r.surfaces.findIndex((s) => s.kind === 'eg'), refs: true, file: 'x.ifc' });
    ok(res.extra === 2 && q.extraList().length === 2 && q.undoStack.length === 1, schema + ': import keeps two extra surfaces in ONE undo step', { res, undo: q.undoStack.length });
    ok(q.extraList().every((m) => m.from === 'ifc') && q.extraBuilt(q.extraList()[0].id).surface, schema + ': built and marked as from IFC');
    ok((q.ifcRefs || []).every((x) => x.cls !== 'surface'), schema + ': they are no longer reference-only');
    const re = Project.fromJSON(JSON.parse(JSON.stringify(q.toJSON()))).project;
    ok(re.extraList().length === 2, schema + ': saved and reopened, both are still there');
    q.undo(); ok(q.extraList().length === 0 && !q.state.surface.tin, schema + ': undo removes the import');
    if (schema === IW.SCHEMAS[0]) {
      const sc = S3.buildSite3D(S3.siteInput(re), {});
      ok(sc.meshes.filter((m) => /^xs:/.test(m.key)).length === 2, 'the 3D scene draws both (meshes xs:<id>)', sc.meshes.map((m) => m.key));
    }
  }
  // none chosen as ground: every terrain surface comes in as an extra, the project's own ground stays
  const text = IW.writeCivilIfc(model, { schema: IW.SCHEMAS[0], now: new Date('2026-11-26T00:00:00Z'), seed: 'xs' }).text;
  const r = RD.readCivilIfc(new TextEncoder().encode(text), { units: 'm' });
  const q = new Project(); q.state.units = 'm'; q.setTin('own', { pts: C.pts, faces: C.faces }, (st) => { st.surface.name = 'Mine'; });
  RD.applyIfcImport(q, r, { eg: -1, refs: false, file: 'y.ifc' });
  ok(q.state.surface.name === 'Mine' && q.extraList().length === 3, 'no ground chosen: the project\'s ground stays, all three come in as extras', q.extraList().map((m) => m.name));
  // refs off for surfaces: the old behaviour is still there
  const q2 = new Project(); q2.state.units = 'm';
  const rr = RD.applyIfcImport(q2, r, { eg: 0, refs: true, surfaces: false, file: 'z.ifc' });
  ok(rr.extra === 0 && q2.extraList().length === 0 && q2.ifcRefs.some((x) => x.cls === 'surface'), 'surfaces: false keeps the other surfaces as reference only');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
