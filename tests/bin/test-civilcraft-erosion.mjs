#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-erosion.mjs — MW.139: erosion and sediment control measures (erosion.js). DOM-free.
 *   node bin/test-civilcraft-erosion.mjs [--build dev]
 * By hand, ground z = 100 + 0.1 x (x -0..200, y 0..160, feet), so a line running 100 ft east is 100·√1.01 = 100.4987562… along the ground.
 * A feature line (0,10,100) → (30,50,112) has plan length 50 and 3D length √(2500 + 144).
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
const I18N = await imp('i18n.js');
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
I18N.init({ strings: EN });
const { Project } = await imp('project.js');
const E = await imp('erosion.js');
const { toDxfEntities } = await imp('scene.js');
const { writeDxf } = await imp('dxf.js');
const { writeDwg } = await imp('dwg-write.js');
const { measure } = await imp('measure.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const words = { kind: (id) => EN['ec.k.' + id], tag: (id) => EN['ec.tag.' + id], phase: (p) => EN['ec.phase.' + p], basis: (b) => EN['ec.basis.' + b], head: ['Phase', 'Measure', 'Count', 'Length (ft)', 'Area (sq ft)', 'Length is'], disturbed: EN['ec.disturbed'], notClosed: EN['ec.notclosed'], legend: EN['ec.legend'], schedule: EN['ec.schedule'], areaUnit: 'sq ft' };

function site() {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100 + 0.1 * x, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('lines', (s) => {
    s.features.push({ id: 'f1', name: 'Low side', pts: [{ x: 0, y: 10, z: 100 }, { x: 30, y: 50, z: 112 }], closed: false });
    s.parcels.push({ id: 'r1', name: 'Lot', pts: [{ x: 20, y: 20 }, { x: 60, y: 20 }, { x: 60, y: 50 }, { x: 20, y: 50 }] });
  });
  return p;
}
let seq = 0;
const add = (p, kind, geom, extra = {}) => { const r = E.cleanErosion({ id: 'ec' + (++seq), kind, geom, ...extra }); p.change('ec', (s) => { (s.erosion ||= []).push(r); }); return r; };

section('records (untrusted)');
{
  ok(E.cleanErosion(null) === null && E.cleanErosion({ kind: 'silt-fence' }) === null && E.cleanErosion({ kind: '<b>', geom: { at: [0, 0] } }) === null, 'junk is dropped');
  ok(E.cleanErosion({ kind: 'silt-fence', geom: { pts: [[0, 0], [NaN, 1], ['1', 2]] } }) === null, 'a line with one good point is dropped');
  const r = E.cleanErosion({ id: 'x"', kind: 'inlet', phase: 'later', name: 'a\u0000b'.repeat(100), geom: { at: [1, 2], angle: -90 } });
  ok(r.id === '' && r.phase === 'during' && r.name.length <= 80 && !/\u0000/.test(r.name) && r.geom.angle === 270 && r.on === true, 'bad id, phase and control characters cleaned; angle 270', r);
  ok(E.cleanErosion({ kind: 'berm', geom: { line: '../x y', of: 'feature' } }) === null && E.cleanErosion({ kind: 'berm', geom: { line: 'f1', of: 'pipe' } }) === null, 'a line reference of a wrong shape is dropped');
  const k = E.cleanErosionKind({ id: 'ek3', name: ' Gravel bag ', type: 'line', color: 'red;x', pattern: 'dots' });
  ok(k.name === 'Gravel bag' && k.color === '#6b6f76' && k.pattern === 'solid', 'own kind: bad colour and pattern replaced', k);
  ok(E.cleanErosionKind({ type: 'line' }) === null && E.cleanErosionKind({ name: 'a', type: 'cube' }) === null, 'a kind needs a name and a type');
}

section('lengths and areas');
const p = site();
{
  const a = add(p, 'silt-fence', { line: 'f1', of: 'feature' }, { phase: 'before' });
  const b = add(p, 'fibre-roll', { pts: [[50, 80], [150, 80]] });
  const c = add(p, 'fibre-roll', { pts: [[150, 80], [300, 80]] });
  const outline = [[10, 100], [60, 100], [60, 140], [30, 150]];
  const d = add(p, 'seeding', { pts: outline, closed: true }, { phase: 'after' });
  for (const at of [[1, 1], [2, 2], [3, 3]]) add(p, 'inlet', { at });
  add(p, 'entrance', { at: [5, 5], angle: 30 }, { phase: 'before' });
  const s = E.erosionSchedule(p);
  const A = s.items.get(a.id), B = s.items.get(b.id), C = s.items.get(c.id), D = s.items.get(d.id);
  ok(A.basis === 'line' && near(A.length, Math.hypot(50, 12), 1e-9), 'on a feature line: its own 3D length √2644 = ' + A.length);
  ok(B.basis === 'ground' && near(B.length, 100 * Math.sqrt(1.01), 1e-6), 'drawn on the ground: 100·√1.01 = ' + B.length);
  ok(C.basis === 'plan' && near(C.length, 150), 'off the surface: plan length 150', C);
  const m = measure(outline.map(([x, y]) => ({ x, y })), { closed: true });
  ok(near(D.area, m.area, 1e-9), 'seeding area equals Measure area: ' + m.area);
  const row = (kind, phase) => s.rows.find((r) => r.kind === kind && r.phase === phase);
  ok(row('inlet', 'during').count === 3 && row('entrance', 'before').count === 1, 'counts 3 inlet protections, 1 entrance');
  ok(row('fibre-roll', 'during').count === 2 && near(row('fibre-roll', 'during').length, B.length + C.length) && row('fibre-roll', 'during').basis === 'mixed', 'two fibre rolls summed, basis mixed');
  ok(s.rows.map((r) => r.phase).join() === 'before,before,during,during,after', 'rows grouped by phase', s.rows.map((r) => r.phase + ' ' + r.kind));
  ok(s.disturbed.state === 'none', 'no limit of disturbance yet');
  p.change('off', (st) => { st.erosion.find((x) => x.id === c.id).on = false; });
  ok(near(E.erosionSchedule(p).rows.find((r) => r.kind === 'fibre-roll').length, B.length), 'a measure that is off is not counted');
  p.change('lod', (st) => { st.erosion.push(E.cleanErosion({ id: 'ec900', kind: 'limit', geom: { line: 'r1', of: 'parcel' } })); });
  ok(E.erosionSchedule(p).disturbed.state === 'closed' && near(E.erosionSchedule(p).disturbed.area, 1200), 'limit of disturbance on a parcel: 1200 sq ft');
  const o = add(p, 'limit', { pts: [[0, 0], [10, 0], [10, 10]] });
  ok(E.erosionSchedule(p).disturbed.state === 'open', 'an open limit line says not closed');
  p.change('shut', (st) => { st.erosion.find((x) => x.id === o.id).geom.closed = true; });
  ok(near(E.erosionSchedule(p).disturbed.area, 1250), 'closed: 1200 + 50');
  const gone = add(p, 'berm', { line: 'f99', of: 'feature' });
  const s2 = E.erosionSchedule(p);
  ok(s2.items.get(gone.id).problem === 'gone' && s2.rows.find((r) => r.kind === 'berm').count === 0 && s2.rows.find((r) => r.kind === 'berm').problems === 1, 'a deleted line is reported, not counted');
  const openArea = add(p, 'mulch', { line: 'f1', of: 'feature' });
  ok(E.erosionSchedule(p).items.get(openArea.id).problem === 'open', 'an area on an open line holds no area');
  p.change('rm', (st) => { st.erosion = st.erosion.filter((x) => x.id !== gone.id && x.id !== openArea.id); });
  const csv = E.scheduleCsv(E.erosionSchedule(p), words);
  ok(csv.startsWith('Phase,Measure,Count,') && csv.includes('Before construction,Silt fence,1,' + Math.hypot(50, 12).toFixed(2) + ',') && csv.includes('Inlet protection,3,,,') && csv.includes('Total disturbed area,,,1250.00,'), 'CSV has the same numbers', csv);
}

section('curves');
{
  const q = site();
  q.change('arc', (st) => { st.features.push({ id: 'f2', name: 'Round', pts: [{ x: 50, y: 50, z: 105, b: 1 }, { x: 70, y: 50, z: 105, b: 1 }], closed: true }); });
  const r = add(q, 'matting', { line: 'f2', of: 'feature' });
  ok(near(E.erosionSchedule(q).items.get(r.id).area, Math.PI * 100, 1e-9), 'a circle of radius 10 from two arcs: π·100 exactly', E.erosionSchedule(q).items.get(r.id));
}

section('own kinds, file round trip, older files');
{
  p.change('own', (st) => { st.erosionKinds = [E.cleanErosionKind({ id: 'ek1', name: 'Gravel bags', type: 'line', color: '#123456', pattern: 'dash' }), E.cleanErosionKind({ id: 'ek2', name: '=Ø', type: 'point', color: '#ff0000', pattern: 'box' })]; st.erosionPlace = { legend: { x: 210, y: 150 }, schedule: { x: 210, y: 60 } }; });
  add(p, 'ek1', { pts: [[0, 0], [20, 0]] });
  add(p, 'ek2', { at: [9, 9] });
  const st = p.state;
  ok(E.layerOf(st, E.kindById(st, 'ek1')) === 'EC-GRAVEL-BAGS' && E.layerOf(st, E.kindById(st, 'ek2')) === 'EC-EK2' && E.layerOf(st, E.kindById(st, 'silt-fence')) === 'EC-SILT-FENCE', 'layer names');
  ok(E.scheduleCsv(E.erosionSchedule(p), words).includes("'=Ø"), 'a name starting with = is safe in the CSV');
  const file = JSON.parse(JSON.stringify(p.toJSON()));
  const back = Project.fromJSON(file).project;
  ok(JSON.stringify(back.state.erosion) === JSON.stringify(st.erosion) && JSON.stringify(back.state.erosionKinds) === JSON.stringify(st.erosionKinds) && JSON.stringify(back.state.erosionPlace) === JSON.stringify(st.erosionPlace), 'measures, kinds and places kept');
  ok(back.state.seq > Math.max(...st.erosion.map((x) => Number(x.id.slice(2)))), 'new ids come after the file’s');
  const dup = Project.fromJSON({ ...file, erosion: [file.erosion[0], file.erosion[0]] }).project.state.erosion;
  ok(dup.length === 2 && dup[0].id !== dup[1].id, 'a repeated id is given a new one');
  const old = JSON.parse(JSON.stringify(site().toJSON()));
  ok(!('erosion' in old) && !('erosionKinds' in old) && !('erosionPlace' in old), 'a project without measures writes none of the keys');
  const o = Project.fromJSON(old).project.state;
  ok(o.erosion === undefined && o.erosionKinds === undefined && o.erosionPlace === undefined, 'and opens with none');
}

section('ids as the app hands them out');
{
  const n = 4294967294 * 2097152 + 5, a = 'ec' + n, k = 'ek' + (n + 1);   // history/ids.js: the largest session tag
  ok(String(n).length === 16 && E.cleanErosion({ id: a, kind: 'inlet', geom: { at: [0, 0] } }).id === a && E.cleanErosionKind({ id: k, name: 'x', type: 'line' }).id === k && E.cleanErosion({ kind: k, geom: { pts: [[0, 0], [1, 1]] } })?.kind === k, 'a 16-digit id is kept: ' + a);
}

section('plan, DXF and DWG');
{
  const sched = E.erosionSchedule(p);
  const items = [...E.erosionItems(p, { mm: 1, words }),
    ...E.legendItems(p.state, new Set(p.state.erosion.map((r) => r.kind)), p.state.erosionPlace.legend, { mm: 1, words }).items,
    ...E.scheduleItems(sched, p.state.erosionPlace.schedule, { mm: 1, words }).items];
  const layers = new Set(items.map((i) => i.layer));
  ok(['EC-SILT-FENCE', 'EC-FIBRE-ROLL', 'EC-SEEDING', 'EC-INLET', 'EC-ENTRANCE', 'EC-LIMIT', 'EC-GRAVEL-BAGS', 'EC-LEGEND', 'EC-SCHEDULE'].every((l) => layers.has(l)), 'one EC- layer a kind', [...layers]);
  ok(items.every((i) => (i.kind === 'poly' && i.pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) || (i.kind === 'text' && Number.isFinite(i.x) && Number.isFinite(i.y) && typeof i.text === 'string')), 'only plain lines and text, all finite');
  ok(items.some((i) => i.layer === 'EC-SILT-FENCE' && i.kind === 'text' && i.text === 'SF'), 'the silt fence carries SF');
  ok(!E.erosionItems(p, { mm: 1, phase: 'before', words }).some((i) => i.layer === 'EC-INLET' || i.layer === 'EC-SEEDING'), 'the phase filter leaves the other phases out');
  const huge = E.areaFill('EC-SEEDING', [{ x: 0, y: 0 }, { x: 1e5, y: 0 }, { x: 1e5, y: 1e5 }, { x: 0, y: 1e5 }], 'dots', 0.01);
  ok(huge.length > 100 && huge.length <= 9000, 'a huge area thins its pattern: ' + huge.length);
  ok(E.linePattern('EC-X', [{ x: 0, y: 0 }, { x: 1e7, y: 0 }], false, 'ticks', 'SF', 0.001).length < 4300, 'a very long line thins its ticks');
  const entities = toDxfEntities({ items }, 1);
  const { text } = writeDxf({ units: 'ft', entities });
  ok(['EC-SILT-FENCE', 'EC-INLET', 'EC-SEEDING', 'EC-SCHEDULE'].every((l) => new RegExp('\\r\\n  2\\r\\n' + l + '\\r\\n').test(text)), 'DXF has the EC- layers in its table');
  const dwg = writeDwg({ units: 'ft', entities });
  ok(dwg.bytes.length > 1000 && dwg.report.layers.some((l) => l.name === 'EC-SILT-FENCE'), 'DWG written with the layers', dwg.report.layers?.map((l) => l.name));
}

console.log('\ntest-civilcraft-erosion: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
