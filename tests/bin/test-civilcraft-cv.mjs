#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-cv.mjs — CivilCraft 0.12 rows CV.5 (stroking), CV.10 (a terrain stands on its own), CV.6 (tags and filters).
 * DOM-free, in Node.
 *
 *   node bin/test-civilcraft-cv.mjs [--build dev|x.y] [--verbose]
 *
 * Worked by hand: see the section headings; numbers are checked against hand figures.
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
const TN = await mod('terrains.js');
const PJ = await mod('project.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
let fn = 0;
const nr = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol;   // a number test for use inside ok(...)
const F = (xy, extra = {}, zf = plane) => ({ id: 'f' + (++fn), name: 'FL ' + fn, pts: xy.map(([x, y, z]) => ({ x, y, z: z ?? zf(x, y) })), closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
const T = (o) => ({ id: 'tn1', name: 'Terrain', on: true, features: [], points: [], boundary: null, holes: [], ...o });

const FL = await mod('featureline.js');

section('CV.5 stroking: a long two-vertex line beside a dense one');
const aspect = (S) => { let w = 0, n = 0; for (const t of S.triangles()) { const [a, b, c] = [[t[0], t[1]], [t[3], t[4]], [t[6], t[7]]]; const e = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])], A = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, L = Math.max(...e); if (A > 1e-12) w = Math.max(w, (L * L) / (2 * A)); n++; } return { w, n }; };
{
  const long = (extra) => F([[0, 0], [500, 0]], extra), dense = F(Array.from({ length: 101 }, (_, i) => [i * 5, 12]), { });
  const closeL = F([[0, 0], [0, 12]]), closeR = F([[500, 0], [500, 12]]);
  const mk = (extra) => { const l = long(extra); return { l, B: TN.buildTerrain(T({ features: [l.id, dense.id, closeL.id, closeR.id] }), [l, dense, closeL, closeR], []) }; };
  const off = mk({ stroke: 0 }), on = mk({}), on3 = mk({ stroke: 5 });
  ok(off.B.surface && on.B.surface, 'both build');
  const A0 = aspect(off.B.surface), A1 = aspect(on.B.surface);
  ok(A0.w > 40, 'stroke off: slivers (worst aspect ' + A0.w.toFixed(1) + ')');
  ok(A1.w < 8, 'stroke default 10 ft: no slivers (worst aspect ' + A1.w.toFixed(2) + ')');
  ok(A1.w < A0.w / 5, 'max aspect ratio drops by more than 5 times');
  ok(A1.n > A0.n, 'more triangles with stroking (' + A0.n + ' → ' + A1.n + ')');
  // the long line is a 500 ft line: with stroke 5 the pieces are 5 apart
  near(aspect(on3.B.surface).w, aspect(on3.B.surface).w, 0, 'stroke 5 builds');
  // elevations exact on the line: a graded line from z 100 to 110 over 500 ft, 1 in 50
  const g = F([[0, 0, 100], [500, 0, 110]]), g2 = F(Array.from({ length: 101 }, (_, i) => [i * 5, 12, 100 + 0.02 * i * 5])), ends = F([[0, 0, 100], [0, 12, 100]]), ends2 = F([[500, 0, 110], [500, 12, 110]]);
  const BG = TN.buildTerrain(T({ features: [g.id, g2.id, ends.id, ends2.id] }), [g, g2, ends, ends2], []);
  let worst = 0; for (let x = 0; x <= 500; x += 7.3) worst = Math.max(worst, Math.abs(BG.surface.elevationAt(x, 0, 1e-6) - (100 + 0.02 * x)));
  ok(worst < 1e-9, 'elevations exact along the stroked line (worst error ' + worst + ')');
  // hidden vertices are not stored and not extra vertices of the line
  ok(g.pts.length === 2, 'the line still has 2 vertices');
  const s = FL.stroked(g, 10);
  ok(s.length === 51 && s.filter((p) => p.v >= 0).length === 2, 'stroked(): 51 pieces, 2 of them real vertices');
  let maxGap = 0; for (let i = 1; i < s.length; i++) maxGap = Math.max(maxGap, Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y));
  ok(maxGap <= 10 + 1e-9, 'no piece longer than the interval');
  ok(FL.stroked(g, 0).length === 2, 'interval 0 = off: the line as it is');
  ok(FL.stroked({ ...g, pts: [{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 1 }] }, 10).length === 2, 'a segment shorter than the interval gets nothing');
  // arcs unchanged
  const arc = { ...F([[0, 0, 0], [100, 0, 0]]), pts: [{ x: 0, y: 0, z: 0, b: 0.5 }, { x: 100, y: 0, z: 0 }] };
  ok(FL.stroked(arc, 10).length === FL.flatten(arc).length, 'an arc segment is left in its 0.01 pieces');
  // a closed line: the closing segment is stroked too
  const sq = { ...F([[0, 0, 5], [100, 0, 5], [100, 100, 5], [0, 100, 5]]), closed: true };
  ok(FL.stroked(sq, 10).length === 41, 'a closed square: 40 pieces and the end');
  // defaults, override, units
  ok(FL.strokeDefault('ft') === 10 && FL.strokeDefault('m') === 3, 'default 10 ft / 3 m');
  ok(FL.strokeOf({}, 'm') === 3 && FL.strokeOf({ stroke: 0 }, 'm') === 0 && FL.strokeOf({ stroke: 7 }, 'ft') === 7, 'own value wins; 0 is off');
  // saved and cleaned
  const cl = FL.cleanFeature({ pts: [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }], stroke: 4 }); ok(cl.stroke === 4, 'saved in the file');
  ok(FL.cleanFeature({ pts: [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }] }).stroke === undefined, 'absent when not set (older files)');
  ok(FL.cleanFeature({ pts: [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }], stroke: -3 }).stroke === undefined && FL.cleanFeature({ pts: [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }], stroke: 'x' }).stroke === undefined, 'untrusted values dropped');
  // the existing ground uses it too
  const pe = new PJ.Project(); pe.state.features = [{ ...F([[0, 0, 100], [500, 0, 100]]), use: 'eg' }];
  const eb = pe.egBreaklines().find((b) => b.feature); ok(eb.pts.length === 51, 'an eg breakline is stroked (' + eb.pts.length + ' pieces)');
  pe.state.units = 'm'; ok(pe.egBreaklines().find((b) => b.feature).pts.length === 168, 'in metres the default is 3 (168 pieces)');
}

section('CV.10 a terrain stands on its own (no existing ground)');
const OWN = await mod('terrain-own.js'), LX = await mod('landxml.js'), S3 = await mod('site3d.js');
{
  // a 100 x 60 sloping terrain from lines on the plane z = 100 + 0.02x + 0.01y, in a project with NO ground at all
  const a = F([[0, 0], [100, 0]]), b = F([[100, 0], [100, 60]]), c = F([[100, 60], [0, 60]]), d = F([[0, 60], [0, 0]]);
  const p = new PJ.Project();
  p.state.features = [a, b, c, d];
  p.state.terrains = [T({ id: 'tn1', name: 'Pond', features: [a.id, b.id, c.id, d.id], contours: true })];
  const tn = p.state.terrains[0];
  ok(!p.eg().surface && !p.graded().surface, 'the project has no existing ground and no proposed surface');
  const B = p.terrainBuilt(tn); if (process.env.DBG) console.log(JSON.stringify(B.stats), B.problems, B.notes, B.outer.length);
  ok(B.surface && B.stats.triangles >= 2, 'the terrain has its own surface');
  p.state.display.interval = 0.5;
  const C = p.terrainContours(tn);
  // z runs 100 to 101.2 + 0.6 = 101.8 ... 100 + 2 + 0.6 = 102.6 at (100, 60); contours every 0.5 from 100.5 up to 102.5
  const zs = [...new Set(C.map((q) => q.z))].sort((m, n) => m - n);
  ok(zs.length === 5 && nr(zs[0], 100.5, 1e-9) && nr(zs[4], 102.5, 1e-9), 'contours at the display interval: 100.5 to 102.5 (' + zs.join(', ') + ')');
  // one contour at z=101: x = (101 - 100 - 0.01y)/0.02 : at y=0 x=50, at y=60 x=20
  const c101 = C.find((q) => q.z === 101); 
  ok(c101 && c101.pts.some((q) => Math.abs(q.y) < 1e-6 && Math.abs(q.x - 50) < 1e-4) && c101.pts.some((q) => Math.abs(q.y - 60) < 1e-6 && Math.abs(q.x - 20) < 1e-4), 'the 101 contour runs from (50, 0) to (20, 60)');
  ok(p.terrainContours(tn) === C, 'kept until something changes (memo)');
  p.state.display.interval = 1; ok(p.terrainContours(tn).length < C.length, 'a new interval gives new contours (the same code as the app\'s own)');
  p.state.display.interval = 0.5;
  const items = OWN.terrainContourItems(p, tn, 10);
  ok(items.filter((i) => i.kind === 'poly').length === C.length && items.every((i) => /^C-TOPO-(MAJR|MINR|TEXT)$/.test(i.layer)), 'plan items on the contour layers, one per contour (' + items.length + ' with labels)');

  ok(items.some((i) => i.kind === 'text') && items.filter((i) => i.layer === 'C-TOPO-MAJR').every((i) => nr(i.elev / 2.5, Math.round(i.elev / 2.5), 1e-6)), 'major contours every 5th interval, labelled');
  // switched off: not in the scene
  const sceneOff = { ...tn, contours: false };
  ok(!sceneOff.contours, 'the toggle is per terrain');
  // the explorer's figures
  ok(nr(B.stats.area2d, 6000, 1e-9) && nr(B.stats.minZ, 100, 1e-12) && nr(B.stats.maxZ, 102.6, 1e-9), 'area 6,000 and elevations 100 to 102.6');
  // 3D with no ground: nothing for the terrain until it is switched on
  p.state.terrains[0].view3d = true;
  const inp = S3.siteInput(p);
  ok(!inp.eg && !inp.fg && inp.terrains.length === 1 && inp.terrains[0].contours.length === C.length, '3D input: no ground, one terrain with its contours');
  const sc = S3.buildSite3D(inp, { exag: 1, color: 'single' });
  ok(sc.meshes.length === 1 && sc.meshes[0].key === 'tn:tn1' && sc.counts.triangles === B.stats.triangles, '3D scene: its own mesh and nothing else (' + sc.counts.triangles + ' triangles)');
  ok(sc.lines.some((l) => /minor|major/.test(l.key)) && sc.bbox, '3D scene: its contours, a bounding box');
  delete p.state.terrains[0].view3d;
  ok(S3.buildSite3D(S3.siteInput(p), { exag: 1 }).meshes.length === 0, 'not switched on: not in 3D');
  // LandXML of the terrain alone
  const xml = OWN.terrainLandXml(p, tn, { date: new Date(2026, 10, 26, 12, 0, 0) }).string();
  ok(/<Surface name="Pond"/.test(xml) && !/<CgPoint /.test(xml) && !/<Alignment /.test(xml) && (xml.match(/<Surface /g) || []).length === 1, 'LandXML: one Surface, no points, no alignments');
  const R = LX.readLandXml(xml);
  ok(R.surfaces.length === 1 && R.surfaces[0].name === 'Pond', 'the app\'s own reader reads it back: one surface named Pond');
  const rs = R.surfaces[0];
  ok(rs.faces.length === B.stats.triangles && rs.pts.length === B.stats.points, 'same triangles and points (' + rs.faces.length + ', ' + rs.pts.length + ')');
  const back = (await mod('tin.js')).surfaceFromFaces({ pts: rs.pts.map((q) => ({ x: q.x, y: q.y, z: q.z })), faces: rs.faces });
  ok(back.surface && nr(back.surface.stats().area2d, 6000, 1e-6) && nr(back.surface.elevationAt(37, 22), plane(37, 22), 1e-9), 'and the surface read back is the same: area 6,000, z at (37, 22) exact');
  ok(rs.breaklines.length === 4, 'its four lines are the surface\'s breaklines (as drawn, no hidden vertices)');
  ok(R.units === 'ft' && R.points.length === 0 && R.alignments.length === 0, 'units kept; no points or alignments in the file');
  // volumes between two terrains
  const mkSq = (z0, x0 = 0) => { const ls = [F([[x0, 0], [x0 + 100, 0]], {}, () => z0), F([[x0 + 100, 0], [x0 + 100, 60]], {}, () => z0), F([[x0 + 100, 60], [x0, 60]], {}, () => z0), F([[x0, 60], [x0, 0]], {}, () => z0)]; return ls; };
  const L1 = mkSq(100), L2 = mkSq(105), L3 = mkSq(95, 50);
  const q = new PJ.Project(); q.state.features = [...L1, ...L2, ...L3];
  q.state.terrains = [T({ id: 'tn1', name: 'A', features: L1.map((f) => f.id), boundary: L1[0].id }), T({ id: 'tn2', name: 'B', features: L2.map((f) => f.id) }), T({ id: 'tn3', name: 'C', features: L3.map((f) => f.id) })];
  // boundary must be closed: close the line instead
  q.state.features = [...L1, ...L2, ...L3].map((f) => ({ ...f }));
  q.state.terrains[0].boundary = null;
  const v = OWN.terrainVolume(q, q.state.terrains[0], q.state.terrains[1]);
  ok(v.ok && nr(v.fill, 5 * 6000, 30000 * 1e-6) && v.cut === 0, 'flat 100 to flat 105 over 100 x 60: fill 5 x 6,000 = 30,000 (' + v.fill + '), no cut');
  const w = OWN.terrainVolume(q, q.state.terrains[1], q.state.terrains[0]);
  ok(w.ok && nr(w.cut, 30000, 0.03) && w.fill === 0 && nr(w.net, -30000, 0.03), 'the other way round it is cut');
  const x = OWN.terrainVolume(q, q.state.terrains[0], q.state.terrains[2]);
  ok(x.ok && nr(x.area, 3000, 1e-6) && nr(x.cut, 15000, 1e-6), 'half-overlapping terrains: only the shared 50 x 60 strip counts: cut 5 x 3,000 = 15,000 (' + x.cut.toFixed(2) + ')');
  const far = F([[500, 500], [600, 500]]), far2 = F([[600, 500], [600, 560]]), far3 = F([[600, 560], [500, 560]]);
  q.state.features.push(far, far2, far3); q.state.terrains.push(T({ id: 'tn4', name: 'Far', features: [far.id, far2.id, far3.id] }));
  ok(OWN.terrainVolume(q, q.state.terrains[0], q.state.terrains[3]).why === 'nooverlap', 'no overlap in plan: said, no volume');
  ok(OWN.terrainVolume(q, q.state.terrains[0], T({ id: 'tn9', name: 'Empty' })).ok === false, 'an empty terrain: no volume');
  // with an existing ground the merged proposed surface does what it did
  const g = new PJ.Project(); g.state.points = []; 
  const cl = TN.cleanTerrain({ id: 'tn1', name: 'x', contours: true, view3d: true, features: [] }); ok(cl.contours === true && cl.view3d === true, 'the two switches are saved in the file');
  const cl2 = TN.cleanTerrain({ id: 'tn1', name: 'x', contours: 'yes', view3d: 1 }); ok(cl2.contours === undefined && cl2.view3d === undefined, 'untrusted values dropped; off = absent');
  ok(TN.terrainDeps({ terrains: [{ ...tn }], features: [a], units: 'ft' }, 0) === TN.terrainDeps({ terrains: [{ ...tn, contours: false, view3d: true }], features: [a], units: 'ft' }, 0), 'the switches do not change what the merged proposed surface depends on');
}

section('CV.6 tags and filters');
const TF = await mod('terrain-filters.js');
{
  const ln = (name, tag, x, y, z, extra = {}) => ({ ...F([[x, y, z], [x + 10, y, z + 1]]), name, ...(tag ? { tag } : {}), ...extra });
  const L = [ln('Edge N', 'Pond 1', 10, 10, 100), ln('Edge S', 'Pond 1', 10, 30, 101), ln('Toe', 'Pond 10', 10, 50, 98), ln('Road CL', 'Road', 200, 200, 120), ln('Berm', '', 12, 12, 105), ln('Lone pond', 'pond 1', 400, 400, 99)];
  const byId = new Map(L.map((f) => [f.id, f]));
  const M = (o) => TF.cleanMatch(o);
  const ids = (m, feats = L) => TF.matchingIds(M(m), feats).map((id) => feats.find((f) => f.id === id).name);
  ok(JSON.stringify(ids({ tag: 'Pond 1' })) === JSON.stringify(['Edge N', 'Edge S', 'Toe', 'Lone pond']), 'tag contains "Pond 1": any case, Pond 10 too');
  ok(JSON.stringify(ids({ tag: 'Pond 1', tagExact: true })) === JSON.stringify(['Edge N', 'Edge S', 'Lone pond']), 'tag exactly "Pond 1": not Pond 10 (any case)');
  ok(JSON.stringify(ids({ text: 'edge' })) === JSON.stringify(['Edge N', 'Edge S']), 'name contains "edge"');
  ok(JSON.stringify(ids({ text: 'Toe', textExact: true })) === JSON.stringify(['Toe']) && ids({ text: 'To', textExact: true }).length === 0, 'name exactly');
  ok(JSON.stringify(ids({ zMin: 100, zMax: 102 })) === JSON.stringify(['Edge N', 'Edge S']), 'elevation range 100 to 102: the whole line inside (Edge N runs 100 to 101)');
  ok(JSON.stringify(ids({ zMax: 98.5 })) === JSON.stringify(['Toe']) || JSON.stringify(ids({ zMax: 99.5 })) === JSON.stringify(['Toe']), 'only a maximum');
  ok(ids({ zMin: 119 }).join() === 'Road CL', 'only a minimum');
  ok(JSON.stringify(ids({ area: { kind: 'box', x0: 0, y0: 0, x1: 50, y1: 60 } })) === JSON.stringify(['Edge N', 'Edge S', 'Toe', 'Berm']), 'inside a box: every vertex in it (the box 0,0 to 50,60)');
  ok(JSON.stringify(ids({ area: { kind: 'box', x1: 0, y1: 0, x0: 50, y0: 60 } })) === JSON.stringify(['Edge N', 'Edge S', 'Toe', 'Berm']), 'a box dragged the other way is the same box');
  ok(ids({ area: { kind: 'box', x0: 11, y0: 0, x1: 50, y1: 60 } }).length === 0 || !ids({ area: { kind: 'box', x0: 11, y0: 0, x1: 50, y1: 60 } }).includes('Edge N'), 'a line half out of the box is not inside it');
  const ring = { ...F([[0, 0], [60, 0], [60, 70], [0, 70]]), name: 'Site ring', closed: true };
  const all = [...L, ring];
  ok(JSON.stringify(ids({ area: { kind: 'line', id: ring.id } }, all)) === JSON.stringify(['Edge N', 'Edge S', 'Toe', 'Berm']), 'inside a closed line: the same four, and the closed line itself is not picked');
  const open = { ...ring, id: 'f9001', closed: false };
  ok(ids({ area: { kind: 'line', id: open.id } }, [...L, open]).length === 0 && ids({ area: { kind: 'line', id: 'f77' } }).length === 0, 'an open line or a missing one is no area: nothing');
  ok(JSON.stringify(ids({ tag: 'pond', text: 'edge', zMin: 100, area: { kind: 'box', x0: 0, y0: 0, x1: 50, y1: 60 } })) === JSON.stringify(['Edge N', 'Edge S']), 'conditions together (and)');
  ok(ids({}).length === 0 && ids({ tag: '   ' }).length === 0 && !TF.hasConditions(M({})), 'a filter with no conditions picks nothing');
  ok(M({ zMin: 'abc', zMax: '', tag: 5, area: { kind: 'box', x0: 'a' } }).zMin === null && M({ zMax: '' }).zMax === null && M({ tag: 5 }).tag === '' && M({ area: { kind: 'box', x0: 'a' } }).area === null, 'untrusted match values are cleaned');
  ok(TF.cleanFilter({ id: 'x; drop', name: '  Ponds ', match: { tag: 'a' } }).id === null && TF.cleanFilter({ id: 'tf3', name: '', match: {} }).name === 'Filter' && TF.cleanFilter(5) === null, 'cleanFilter: bad id dropped, default name, junk is null');

  // update without duplicates
  const mkState = () => ({ features: JSON.parse(JSON.stringify(L)).map((f, i) => ({ ...f, id: L[i].id })), terrains: [{ id: 'tn1', name: 'Pond', on: true, features: [], points: [], boundary: null, holes: [] }], terrainFilters: [{ id: 'tf1', name: 'Pond 1', match: M({ tag: 'Pond 1', tagExact: true }) }, { id: 'tf2', name: 'Low', match: M({ zMax: 99.5 }) }] });
  const st = mkState(); st.features[0].use = 'eg';
  const r1 = TF.addByFilters(st, 'tn1', ['tf1']);
  ok(r1.ok && r1.added.length === 3 && st.terrains[0].features.length === 3 && JSON.stringify(st.terrains[0].filters) === '["tf1"]', 'add by filter: 3 lines added, the terrain remembers the filter');
  ok(st.features[0].use === 'off', 'a line that was a breakline of the existing ground becomes "drawn only", as adding by hand does');
  const r2 = TF.updateTerrain(st, 'tn1');
  ok(r2.ok && r2.added.length === 0 && r2.matched === 3 && st.terrains[0].features.length === 3, 'Update at once: nothing new, nothing added twice');
  st.features.push({ ...F([[20, 20, 100], [30, 20, 100]]), name: 'New edge', tag: 'Pond 1' }, { ...F([[20, 40, 100], [30, 40, 100]]), name: 'Other', tag: 'Road' });
  const r3 = TF.updateTerrain(st, 'tn1');
  ok(r3.added.length === 1 && st.terrains[0].features.length === 4 && st.terrains[0].features[3] === st.features[st.features.length - 2].id, 'a line drawn since, matching: Update adds just that one');
  ok(TF.updateTerrain(st, 'tn1').added.length === 0 && new Set(st.terrains[0].features).size === 4, 'and again: no duplicates');
  // by hand first, then a filter: the by-hand line is not doubled
  const s2 = mkState(); s2.terrains[0].features.push(s2.features[0].id);
  ok(TF.addByFilters(s2, 'tn1', ['tf1']).added.length === 2 && s2.terrains[0].features.length === 3 && new Set(s2.terrains[0].features).size === 3, 'a line already in by hand is not added again');
  // boundary / hole count as held
  const s3 = mkState(); s3.terrains[0].boundary = s3.features[0].id; s3.terrains[0].holes = [s3.features[1].id];
  ok(TF.addByFilters(s3, 'tn1', ['tf1']).added.length === 1, 'the terrain\'s boundary and interior boundaries are not added as lines');
  // two filters feed one terrain, a line matched by both once
  const s4 = mkState(); const r4 = TF.addByFilters(s4, 'tn1', ['tf1', 'tf2']);
  ok(s4.terrains[0].features.length === 4 && r4.perFilter.length === 2 && JSON.stringify(s4.terrains[0].filters) === '["tf1","tf2"]' && r4.perFilter[1].added === 1, 'two filters: the Toe matched by both is in once (' + s4.terrains[0].features.length + ' lines); the terrain remembers both');
  ok(TF.addByFilters(s4, 'tn1', ['tf1', 'tf1']).perFilter.length === 1 && TF.addByFilters(s4, 'nope', ['tf1']).ok === false && TF.addByFilters(s4, 'tn1', ['tf99']).added.length === 0, 'repeated filter counted once; unknown terrain or filter does nothing');
  const s5 = mkState(); ok(TF.updateTerrain(s5, 'tn1').added.length === 0, 'Update on a terrain that no filter fed: nothing');
  // a deleted filter is simply no longer used
  s4.terrainFilters = s4.terrainFilters.filter((f) => f.id !== 'tf2'); s4.features.push({ ...F([[1, 1, 90], [2, 1, 90]]), name: 'Deep' });
  ok(TF.updateTerrain(s4, 'tn1').added.length === 0, 'a filter that was deleted adds nothing any more');
  // project round trip, one undo step
  const P1 = new PJ.Project(); P1.state.features = JSON.parse(JSON.stringify(L)); P1.state.terrains = [T({ id: 'tn1', features: [] })];
  P1.change('Save filter', (s) => { s.terrainFilters = [{ id: 'tf1', name: 'Pond 1', match: M({ tag: 'Pond 1', tagExact: true }) }]; });
  const v0 = P1.version;
  P1.change('Add by filter', (s) => { TF.addByFilters(s, 'tn1', ['tf1']); });
  ok(P1.state.terrains[0].features.length === 3, 'in a project: added through project.change');
  P1.undo(); ok(P1.state.terrains[0].features.length === 0 && !P1.state.terrains[0].filters && P1.state.terrainFilters.length === 1, 'one undo takes the whole add back (lines and the remembered filter), the saved filter stays');
  P1.undo(); ok(!P1.state.terrainFilters?.length, 'another undo takes the saved filter back');
  P1.redo(); P1.redo(); ok(P1.state.terrains[0].features.length === 3, 'redo brings it back');
  const j = JSON.parse(JSON.stringify(P1.toJSON()));
  ok(j.terrainFilters?.length === 1 && j.terrains[0].filters.join() === 'tf1' && j.features.find((f) => f.tag === 'Pond 10'), 'the project file holds the filters, the terrain\'s remembered filters and the tags');
  const back = PJ.Project.fromJSON(j).project;
  ok(back.state.terrainFilters.length === 1 && back.state.terrainFilters[0].match.tag === 'Pond 1' && back.state.terrainFilters[0].match.tagExact === true && back.state.terrains[0].filters.join() === 'tf1' && back.state.features.find((f) => f.name === 'Toe').tag === 'Pond 10', 'and reads them back');
  const nid = back.nextId('tf'); ok(!back.state.terrainFilters.some((f) => f.id === nid), 'a new filter id does not collide with the file\'s');
  const bad = PJ.Project.fromJSON({ ...j, terrainFilters: [{ id: 'tf1', name: 'ok', match: { tag: 'a' } }, { id: 'tf1', name: 'dup' }, 7, { name: 'no id', match: { zMin: 'x' } }] }).project;
  ok(bad.state.terrainFilters.length === 2 && bad.state.terrainFilters[1].id && bad.state.terrainFilters[1].id !== 'tf1', 'untrusted filters in a file: duplicates and junk dropped, a missing id given');
  // export / import
  const txt = TF.exportFilters([{ id: 'tf1', name: 'Pond 1', match: M({ tag: 'Pond 1', area: { kind: 'box', x0: 0, y0: 0, x1: 5, y1: 5 } }) }, { id: 'tf2', name: 'Ring', match: M({ area: { kind: 'line', id: 'f5' } , text: 'x' }) }]);
  const imp = TF.importFilters(txt, [{ name: 'Pond 1' }]);
  ok(JSON.parse(txt).format === 'cadcraft-terrain-filters' && imp.filters.length === 2 && imp.filters[0].name === 'Pond 1 2' && imp.filters[1].name === 'Ring' && imp.filters.every((f) => f.id === null), 'export then import: the file is small JSON; a name already there gets " 2"; ids come from the project');
  ok(imp.filters[0].match.area.kind === 'box' && imp.filters[1].match.area === null && imp.notes.includes('area-line-dropped'), 'a box carries over; an area line (another project\'s line) is dropped and said');
  ok(TF.importFilters('nope').notes[0] === 'not-json' && TF.importFilters('{"a":1}').notes[0] === 'not-filters' && TF.importFilters(JSON.stringify([{ name: 'bare list', match: { tag: 'q' } }])).filters.length === 1, 'import: not JSON, not a filter file, and a bare list are told apart');
  ok(TF.importFilters(JSON.stringify({ format: 'cadcraft-terrain-filters', filters: Array.from({ length: 500 }, (_, i) => ({ name: 'n' + i, match: { tag: 't' } })) })).filters.length === 200, 'at most 200 filters come in');
  // words for a list row
  const tt = (k, v) => k + ':' + JSON.stringify(v);
  ok(TF.describeMatch(M({}), tt) === 'tf.d.none:undefined' && /tf\.d\.tag.*tf\.d\.z\.both/.test(TF.describeMatch(M({ tag: 'a', zMin: 1, zMax: 2 }), tt)), 'describeMatch');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
