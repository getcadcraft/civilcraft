#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-topo-surface.mjs — ТЗ-001: point-by-point editing of the existing-ground TIN, DOM-free in Node
 * through host.js's dispatcher (the same code the page uses).
 *   node bin/test-civilcraft-topo-surface.mjs [--build dev] [--verbose]
 *
 * Covers the nine mandatory checks: create/rebuild, elevation, move + Properties equivalent, edits across
 * retriangulation and Remove edits, invalid edge/triangle picks, breaklines and boundary, CSV/PNEZD + LandXML
 * roundtrip, preview/batch/undo, and a 100,000-point surface.
 */
const fs = await import('node:fs');
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js'); I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const PTS = await imp('points.js');
const SE = await imp('surface-edit.js');
const AG = await imp('civil-agent.js');
const LX = await imp('landxml.js');
const { createDispatcher } = await imp('host.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n== ' + s);
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;

function world(n = 5) {
  const p = new Project(), pts = [];
  let k = 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pts.push({ n: String(k++), x: i * 10, y: j * 10, z: plane(i * 10, j * 10), d: 'GND' });
  p.setPoints(pts, 'grid');
  return p;
}
const reopen = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
const tris = (p) => p.eg().surface.nT;
const zAt = (p, x, y) => p.eg().surface.elevationAt(x, y);

let p = world();
let changed = 0;
const downloads = [];
const app = {
  project: () => p,
  changed: () => { changed++; },
  download: (bytes, name, mime) => downloads.push({ bytes, name, mime }),
  select: () => 0,
};
let allowed = ['read', 'edit', 'save', 'export'];
const d = createDispatcher({ server: { name: 'civilcraft', title: 'CivilCraft', version: 'test' }, allowed: () => allowed, rollback: AG.civilRollback(app) });
for (const def of AG.civilTools(app)) d.tool(def);
const call = async (name, a = {}) => { const r = await d.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };

// ------------------------------------------------------------------------------------------------ 1
section('topo_surface_builds_tin_and_rebuilds_on_point_add');
{
  const five = [
    { n: '1', x: 0, y: 0, z: 100, d: 'GND' }, { n: '2', x: 40, y: 0, z: 100.8, d: 'GND' },
    { n: '3', x: 40, y: 40, z: 101.2, d: 'GND' }, { n: '4', x: 0, y: 40, z: 100.4, d: 'GND' },
    { n: '5', x: 20, y: 20, z: 101, d: 'GND' },
  ];
  p = new Project();
  const c = await call('toposurface_create', { points: five, name: 'Test topo', interval: 10 });
  ok(!c.r.isError && c.v.points === 5 && c.v.triangles === 4, '5 points make 4 triangles', c.v);
  const desc = await call('toposurface_describe');
  ok(desc.v.name === 'Test topo' && desc.v.points === 5 && near(desc.v.minZ, 100) && near(desc.v.maxZ, 101.2) && desc.v.contourInterval === 10, 'describe: counts, z range, interval', desc.v);
  const t0 = desc.v.triangles, z0 = zAt(p, 20, 20);
  const a = await call('topo_point_add', { x: 20, y: 5, z: 130 });
  ok(!a.r.isError && a.v.edit.k === 'add' && tris(p) > t0, 'a 6th off-plane point changes the triangle count', a.v);
  ok(zAt(p, 20, 5) === 130 && zAt(p, 20, 10) > z0 + 1, 'the new point carries its elevation and changes its neighbourhood', [zAt(p, 20, 5), z0, zAt(p, 20, 10)]);
  const desc2 = await call('toposurface_describe');
  ok(desc2.v.maxZ >= 130 && desc2.v.edits.total === 1, 'describe follows the rebuild', desc2.v);
  const few = await call('toposurface_create', { points: [{ x: 0, y: 0, z: 1 }, { x: 10, y: 0, z: 2 }] });
  ok(few.r.isError && (few.text).match(/3 points/), 'fewer than 3 points is refused with a clear message');
}

// ------------------------------------------------------------------------------------------------ 2
section('topo_point_elevation_stores_edit_and_undoes_in_one_step');
{
  p = world();
  const surveyBefore = p.points.find((q) => q.x === 20 && q.y === 20).z;
  const before = zAt(p, 20, 20), steps = p.undoStack.length, contours0 = p.contours().length;
  const pv = await call('topo_point_elevation', { at: [20, 20], z: before + 5, preview: true });
  ok(!pv.r.isError && pv.v.preview === true && pv.v.applied === false && p.undoStack.length === steps && zAt(p, 20, 20) === before, 'preview: true changes nothing', pv.v);
  const e = await call('topo_point_elevation', { at: [20, 20], z: before + 5 });
  ok(!e.r.isError && e.v.edit.k === 'elev' && p.undoStack.length === steps + 1, 'one edit, one undo step', e.v);
  ok(near(zAt(p, 20, 20), before + 5) && near(p.points.find((q) => q.x === 20 && q.y === 20).z, surveyBefore), 'the surface point moved, the survey point did not');
  const list = await call('topo_edits_list');
  ok(list.v.total === 1 && list.v.edits[0].k === 'elev' && list.v.edits[0].state === 'applied' && (list.v.edits[0].description).match(/from/), 'topo_edits_list reports old → new', list.v);
  ok(p.contours().length !== contours0 || p.contours().some((c, i) => c.z !== contours0[i]), 'contours rebuilt');
  const rt = reopen(p);
  ok(rt.state.surface.edits.length === 1 && near(zAt(rt, 20, 20), before + 5), 'saved and reopened');
  p.undo();
  ok(near(zAt(p, 20, 20), before) && !p.state.surface.edits, 'Undo returns the old geometry in one step');
  p.redo();
  ok(near(zAt(p, 20, 20), before + 5), 'Redo restores the edit');
  // Properties equivalent: field edit through the same journal entry
  const p2 = world();
  p2.change('Properties: Z', (s) => { (s.surface.edits ||= []).push({ k: 'elev', x: 20, y: 20, z: 150, oldZ: zAt(p2, 20, 20) }); });
  const zProp = zAt(p2, 20, 20);
  p = p2;
  const viaTool = await call('topo_point_elevation', { at: [20, 20], z: 150 });
  ok(viaTool.r.isError && (viaTool.text).match(/already/) && zAt(p, 20, 20) === zProp, 'Properties Z edit is equivalent to topo_point_elevation');
}

// ------------------------------------------------------------------------------------------------ 3
section('topo_point_move_updates_xy_and_z_and_properties');
{
  p = world();
  await call('topo_point_elevation', { at: [20, 20], z: 160 });   // make the vertex visibly off-plane
  const zHigh = zAt(p, 20, 20);
  const survey = p.points.map((q) => ({ ...q }));
  const steps = p.undoStack.length;
  const m = await call('topo_point_move', { at: [20, 20], to: [22, 20] });
  ok(!m.r.isError && m.v.edit.k === 'move' && p.undoStack.length === steps + 1, 'move in plan: one edit, one undo step', m.v);
  ok(!near(zAt(p, 20, 20), zHigh, 0.05) && near(zAt(p, 22, 20), 160), 'the vertex left the old place and arrived at the new one', [zAt(p, 20, 20), zAt(p, 22, 20)]);
  ok(p.points.every((q, i) => q.x === survey[i].x && q.y === survey[i].y && q.z === survey[i].z), 'the survey table is untouched');
  const mz = await call('topo_point_move', { at: [22, 20], to: [22, 20], z: 140 });
  ok(!mz.r.isError && mz.v.edit.k === 'move' && mz.v.edit.z === 140 && near(zAt(p, 22, 20), 140), 'move with Z updates elevation too');
  const list = await call('topo_edits_list');
  ok(list.v.total === 3 && list.v.edits.every((x) => x.state === 'applied'), 'a second move creates a second edit');
  // Backspace / Properties equivalence: direct pointEditsOnInput must not mutate input
  const input = { points: [{ x: 0, y: 0, z: 1 }, { x: 10, y: 0, z: 2 }, { x: 0, y: 10, z: 3 }] };
  const r = SE.pointEditsOnInput(input, [{ k: 'move', from: { x: 0, y: 0 }, to: { x: 2, y: 3 } }]);
  ok(input.points[0].x === 0 && r.points[0].x === 2 && r.points[0].y === 3 && r.points[0].z === 1, 'pointEditsOnInput is non-mutating and preserves elevation');
  p.undo(); p.undo(); p.undo();
  ok(near(zAt(p, 20, 20), 100.6) && !p.state.surface.edits, 'three undos return to the original surface');
}

// ------------------------------------------------------------------------------------------------ 4
section('topo_edits_persist_across_retriangulation_and_remove_edits');
{
  p = world();
  const e = await call('topo_point_elevation', { at: [20, 20], z: 145 });
  const f = await call('topo_edge_swap', { at: [15, 15] });
  ok(!e.r.isError && !f.r.isError && (p.state.surface.edits || []).length === 2, 'elevation + flip recorded', p.state.surface.edits);
  const zBefore = zAt(p, 20, 20), nBefore = tris(p);
  const pa = await call('points_add', { points: [{ n: '99', x: 45, y: 45, z: plane(45, 45), d: 'GND' }] });
  ok(!pa.r.isError && tris(p) !== nBefore, 'a new survey point retriangulates the surface');
  const list = await call('topo_edits_list');
  ok(list.v.total === 2 && list.v.edits.every((x) => x.state === 'applied') && near(zAt(p, 20, 20), 145), 'both edits survive retriangulation and are applied');
  // Remove one edit by index, as Remove edits does
  p.change('Remove edit', (s) => { s.surface.edits.splice(0, 1); });
  ok(near(zAt(p, 20, 20), plane(20, 20)) && (p.state.surface.edits || []).length === 1, 'removing one edit reverts only that edit');
  const reset = await call('topo_reset', {});
  ok(reset.r.isError && (reset.text).match(/confirm/) && p.state.surface.edits.length === 1, 'topo_reset requires confirm: true');
  const done = await call('topo_reset', { confirm: true });
  ok(!done.r.isError && !p.state.surface.edits && done.v.removed === 1, 'topo_reset drops all edits');
  p.undo();
  ok(p.state.surface.edits.length === 1, 'Ctrl+Z / undo puts the edits back');
}

// ------------------------------------------------------------------------------------------------ 5
section('topo_edge_swap_and_triangle_delete_refuse_invalid_picks');
{
  p = world();
  const before = tris(p);
  const f = await call('topo_edge_swap', { at: [15, 15] });
  ok(!f.r.isError && f.v.edit.k === 'flip' && tris(p) === before, 'a valid flip swaps diagonals without changing triangle count', f.v);
  const back = await call('topo_edge_swap', { at: [15, 15] });
  ok(!back.r.isError && back.v.undone === true && !(p.state.surface.edits || []).length, 'clicking the swapped edge again removes the flip edit');
  const edge = await call('topo_edge_swap', { at: [5, 0] });
  ok(edge.r.isError && (edge.text).match(/outside/), 'outer edge refused with a reason', edge.text);
  p.change('Boundary', (s) => { s.surface.boundary = [{ x: 5, y: 5 }, { x: 35, y: 5 }, { x: 35, y: 35 }, { x: 5, y: 35 }]; });
  const fixed = await call('topo_edge_swap', { at: [20, 5] });
  ok(fixed.r.isError && (fixed.text).match(/breakline|boundary/), 'boundary edge refused with a reason', fixed.text);
  p = world();
  const t = await call('topo_triangle_delete', { at: [17, 7] });
  ok(!t.r.isError && t.v.edit.k === 'tri' && tris(p) === before - 1, 'triangle deleted', t.v);
  const miss = await call('topo_triangle_delete', { at: [500, 500] });
  ok(miss.r.isError && (miss.text).match(/No triangle/), 'a pick outside the surface is refused');
  const along = await call('topo_delete_by_line', { points: [{ x: 0, y: 20 }, { x: 40, y: 20 }] });
  ok(along.r.isError && (along.text).match(/no triangles/), 'a line running along edges deletes nothing');
  const cut = await call('topo_delete_by_line', { points: [{ x: 5, y: 25 }, { x: 35, y: 25 }] });
  ok(!cut.r.isError && cut.v.edit.k === 'line' && tris(p) < before - 1, 'a line through triangles deletes them');
}

// ------------------------------------------------------------------------------------------------ 6
section('topo_breakline_constrains_triangles_and_boundary_trims_surface');
{
  p = world();
  const bl = await call('topo_breakline_add', { points: [{ x: 0, y: 20 }, { x: 20, y: 20 }, { x: 40, y: 20 }] });
  ok(!bl.r.isError && bl.v.segments === 2 && p.egBreaklines().length === 1, 'a 3-point breakline is added', bl.v);
  const S = p.eg().surface;
  const crosses = segCrossPlan(S, { x: 0, y: 20 }, { x: 40, y: 20 });
  ok(crosses === 0, 'no triangle edge crosses the breakline', crosses);
  const moveBl = await call('topo_point_move', { at: [20, 20], to: [22, 20] });
  ok(moveBl.r.isError && (moveBl.text).match(/breakline|boundary/), 'breakline vertex cannot be moved as a surface point');
  const bnd = await call('topo_boundary_set', { points: [{ x: 5, y: 5 }, { x: 35, y: 5 }, { x: 35, y: 35 }, { x: 5, y: 35 }] });
  ok(!bnd.r.isError && near(bnd.v.area2d, 900, 1e-6), 'boundary trims the surface to 30 × 30', bnd.v);
  const bowtie = await call('topo_boundary_set', { points: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }] });
  ok(bowtie.r.isError && (bowtie.text).match(/crosses itself/) && near(zAt(p, 20, 20), plane(20, 20)), 'self-intersecting boundary is refused and the old surface stays');
  const rm = await call('topo_boundary_remove', {});
  ok(!rm.r.isError && near(p.eg().surface.stats().area2d, 1600, 1e-6), 'Remove boundary restores the full triangulation', rm.v);
}
function segCrossPlan(S, a, b) {
  const cross = (ax, ay, bx, by) => ax * by - ay * bx;
  const o = (p, q, r) => cross(q.x - p.x, q.y - p.y, r.x - p.x, r.y - p.y);
  let n = 0;
  for (let i = 0; i < S.tris.length; i += 3) {
    const v = [0, 1, 2].map((k) => { const j = S.tris[i + k]; return { x: S.X[j] + S.ox, y: S.Y[j] + S.oy }; });
    for (let k = 0; k < 3; k++) {
      const p = v[k], q = v[(k + 1) % 3];
      const d1 = o(a, b, p), d2 = o(a, b, q);
      if (d1 * d2 < 0 && o(p, q, a) * o(p, q, b) < 0) n++;
    }
  }
  return n;
}

// ------------------------------------------------------------------------------------------------ 7
section('topo_import_export_csv_pnezd_and_landxml_roundtrip');
{
  const csv = '1,0,0,100,GND\n2,40,0,100.8,GND\n3,40,40,101.2,GND\n4,0,40,100.4,GND\n5,20,20,101,RIDGE\n';
  const parsed = PTS.parsePoints(csv, { format: 'PNEZD' });
  ok(parsed.points.length === 5 && parsed.points[4].d === 'RIDGE', 'PNEZD/CSV import keeps descriptions');
  p = new Project();
  const c = await call('toposurface_create', { points: parsed.points });
  ok(!c.r.isError && c.v.points === 5, 'surface built from imported points', c.v);
  const back = PTS.writePoints(p.points, 3);
  const again = PTS.parsePoints(back, { format: 'PNEZD' });
  ok(again.points.length === 5 && again.points.every((q, i) => near(q.z, parsed.points[i].z) && q.d === parsed.points[i].d), 'CSV roundtrip keeps all points and elevations');
  const xml = AG.landXmlOf(p);
  const rd = LX.readLandXml(xml);
  ok((xml).match(/LandXML/) && (xml).match(/RIDGE/) && rd, 'LandXML contains points and descriptions and reads back');
  ok((rd.points || []).length === 5 && (rd.surfaces || []).length >= 1, 'LandXML roundtrip: 5 points and a surface', { pts: rd.points?.length, surfaces: rd.surfaces?.length });
  const dxf = await call('topo_contours_export', { interval: 0.5 });
  const last = downloads[downloads.length - 1];
  ok(!dxf.r.isError && dxf.v.contours > 0 && last && (new TextDecoder().decode(last.bytes)).match(/C-TOPO-CONTR/), 'DXF contours export from the current surface', dxf.v.contours);
}

// ------------------------------------------------------------------------------------------------ 8
section('topo_mcp_commands_preview_batch_and_undo');
{
  p = world();
  const tools = d.list().map((x) => x.name);
  const want = ['toposurface_create', 'topo_point_add', 'topo_point_delete', 'topo_point_move', 'topo_point_elevation', 'topo_edge_swap', 'topo_triangle_delete', 'topo_delete_by_line', 'topo_boundary_set', 'topo_boundary_remove', 'topo_breakline_add', 'topo_reset', 'toposurface_describe', 'topo_elevation', 'topo_volume', 'topo_edits_list'];
  ok(want.every((x) => tools.includes(x)), 'all ТЗ-001 tools are registered', want.filter((x) => !tools.includes(x)));
  const steps0 = p.undoStack.length, depth0 = p.state.surface.edits?.length || 0;
  for (const [name, args] of [
    ['topo_point_elevation', { at: [20, 20], z: 160 }],
    ['topo_point_move', { at: [30, 20], to: [32, 20] }],
    ['topo_point_delete', { at: [10, 10] }],
    ['topo_point_add', { x: 25, y: 25, z: 170 }],
    ['topo_edge_swap', { at: [15, 15] }],
    ['topo_triangle_delete', { at: [5, 5] }],
  ]) {
    const pv = await call(name, { ...args, preview: true });
    ok(!pv.r.isError && pv.v.preview === true && pv.v.applied === false, name + ' preview: true predicts without applying', pv.text);
  }
  ok(p.undoStack.length === steps0 && (p.state.surface.edits?.length || 0) === depth0, 'all previews left the document and undo stack untouched');
  const vol0 = await call('topo_volume', { datum: 100.5 });
  ok(!vol0.r.isError && vol0.v.cut > 0 && vol0.v.fill > 0, 'topo_volume computes cut and fill against a datum', vol0.v);
  // batch of calls (as a client issues them): one undo step per operation
  const b1 = await call('topo_point_elevation', { at: [20, 20], z: 160 });
  const b2 = await call('topo_point_move', { at: [30, 20], to: [32, 20] });
  ok(!b1.r.isError && !b2.r.isError && p.undoStack.length === steps0 + 2 && (p.state.surface.edits || []).length === depth0 + 2, 'batch of two edit calls = two undo steps');
  allowed = ['read'];
  const denied = await call('topo_point_elevation', { at: [10, 10], z: 120 });
  ok(denied.r.isError && (denied.text).match(/edit permission/) && p.undoStack.length === steps0 + 2, 'edit permission is enforced');
  allowed = ['read', 'edit', 'save', 'export'];
}

// ------------------------------------------------------------------------------------------------ 9
section('topo_surface_large_point_count_pick_performance');
{
  const N = 316; // 316² = 99,856 points
  const pts = [];
  let k = 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pts.push({ n: String(k++), x: i * 10, y: j * 10, z: plane(i * 10, j * 10), d: 'GND' });
  p = new Project();
  p.setPoints(pts, 'large');
  const t0 = Date.now();
  const build = p.eg().surface;
  const buildMs = Date.now() - t0;
  ok(build && build.nT > 190000, '99,856 points triangulated (' + build.nT + ' triangles, ' + buildMs + ' ms)');
  const t1 = Date.now();
  const q = await call('topo_elevation', { points: [{ x: 1500, y: 1500 }] });
  const z = await call('topo_point_elevation', { at: [1500, 1500], z: 300 });
  const editMs = Date.now() - t1;
  ok(!q.r.isError && !z.r.isError && near(zAt(p, 1500, 1500), 300) && editMs < 30000, 'pick and one point edit on 100k points (' + editMs + ' ms)');
  p.undo();
  ok(!near(zAt(p, 1500, 1500), 300), 'undo on the large surface');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
