#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sitelink-apply-test.mjs — 0.13 FX.720 P6 (lane site-pointcloud): civilcraft/dev/sitelink-civil-apply.js applyChange(project, change). DOM-free.
 *   node tools/civilcraft-test/sitelink-apply-test.mjs
 * A wall change (thickness, tops) and a lot change (boundary, angle, region, sizes) are applied as one undo step; refused changes (unknown id or pad, an edge that is not a wall,
 * a bad value, a region the table does not have, a boundary that gives no stalls) change NOTHING and come back with a code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), AP = await mod('sitelink-civil-apply.js'), PA = await mod('parking-apply.js'), K = await mod('parking.js');
const PS = (await mod('landscape/plants.js')).readPlants(JSON.parse(fs.readFileSync(path.join(APP, 'landscape/plants-seed.json'), 'utf8'))).library.species;
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, x !== '' ? JSON.stringify(x).slice(0, 300) : ''); } };
const rect = (w, h, x0 = 0, y0 = 0) => [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
const mk = () => { const p = new PJ.Project(); const pts = []; let n = 1; for (let x = -10; x <= 110; x += 5) for (let y = -10; y <= 70; y += 5) pts.push({ n: String(n++), x, y, z: 100 + 0.01 * x + 0.005 * y, d: 'G' }); p.setPoints(pts, 'g.csv'); p.state.units = 'm'; return p; };
const snap = (p) => JSON.stringify([p.state.pads, p.state.parking]);
const change = (id, set) => ({ format: 'cadcraft-site-change', version: 1, link: 'L', id, baseHash: 'h', from: 'bimcraft', at: '2026-12-02T00:00:00Z', set, units: 'm' });

const p = mk();
p.change('pad', (s) => { s.pads = [{ id: 'p1', name: 'Pad', pts: rect(20, 10, 30, 20), z: 101, cut: 2, fill: 2, sides: { edges: [null, { wall: true }, null, null], wallT: 0.3, wallLimit: 1, maxSlope: null, u: 'm' } }]; });
// ---- walls
ok(AP.parseId('wall:p1:1')?.edge === 1 && AP.parseId('lot:pk1')?.lot === 'pk1' && AP.parseId('road:a1:lane:l') === null && AP.parseId('wall:p1:x') === null && AP.parseId('lot:') === null, 'ids are parsed: wall:<pad>:<edge>, lot:<id>; anything else null');
let u0 = p.undoStack.length;
let r = AP.applyChange(p, change('wall:p1:1', { thickness: 0.45 }));
ok(r.ok && r.problems.length === 0 && p.state.pads[0].sides.wallT === 0.45 && p.undoStack.length === u0 + 1, 'wall thickness: pad wallT is 0.45 m, one undo step', r);
ok(p.state.pads[0].sides.edges[1].wall === true, 'the wall edge is still a wall');
p.undo(); ok(p.state.pads[0].sides.wallT === 0.3, 'undo puts the thickness back');
r = AP.applyChange(p, change('wall:p1:1', { topA: 101.5, topB: 102 }));
ok(r.ok && p.state.pads[0].pts[1].z === 101.5 && p.state.pads[0].pts[2].z === 102 && p.state.pads[0].pts[0].z === undefined && r.applied.join() === 'topA,topB', 'tops: the corners at the start and the end of edge 1 take their levels', [r, p.state.pads[0].pts]);
p.undo();
const before = snap(p);
for (const [c, code] of [[change('wall:p1:0', { thickness: 0.4 }), 'not_a_wall'], [change('wall:p1:9', { thickness: 0.4 }), 'not_a_wall'], [change('wall:p9:1', { thickness: 0.4 }), 'unknown_pad'], [change('wall:p1:1', { thickness: -1 }), 'bad_value'],
  [change('wall:p1:1', { thickness: 1000 }), 'bad_value'], [change('wall:p1:1', { topA: NaN }), 'bad_value'], [change('wall:p1:1', { colour: 'red' }), 'bad_value'], [change('wall:p1:1', {}), 'no_values'], [change('road:a1:lane:l', { x: 1 }), 'unknown_id'], [null, 'bad_change'], [{ id: 'wall:p1:1' }, 'bad_change']]) {
  const q = AP.applyChange(p, c);
  ok(!q.ok && q.problems[0] === code, 'refused: ' + code + (c && c.set ? ' (' + Object.keys(c.set).join() + ')' : ''), q);
}
ok(snap(p) === before && p.undoStack.length === u0, 'every refusal left the project exactly as it was and made no undo step');

// ---- lots
const zAt = (x, y) => { const z = p.eg().surface?.elevationAt(x, y); return Number.isFinite(z) ? z : null; };
const made = PA.buildLot(p, { boundary: rect(55, 18.3, 5, 40), opts: { orientation: 0, region: 'us' } }, { zAt, seed: PS });
ok(made.ok, 'a lot to change', made.problems);
const id = made.id, tot0 = p.state.parking[0].boundary.length;
u0 = p.undoStack.length;
const count = () => PA.computeLot(p.state.parking.find((q) => q.id === id), { units: 'm', zAt }).layout.counts;
const c0 = count();
r = AP.applyChange(p, change('lot:' + id, { region: 'uk-surrey' }), { zAt, seed: PS });
ok(r.ok && p.state.parking[0].opts.region === 'uk-surrey' && p.undoStack.length === u0 + 1, 'lot region changed to uk-surrey: the record says so, one undo step', [r, p.state.parking[0].opts]);
const c1 = count();
ok(c1.total !== c0.total || c1.accessible !== c0.accessible, 'the lot was laid out again with that region (counts changed: ' + c0.total + ' -> ' + c1.total + ')', [c0, c1]);
ok(AP.applyChange(p, change('lot:' + id, { angle: 60, traffic: 'one' }), { zAt, seed: PS }).ok && p.state.parking[0].opts.angle === 60 && p.state.parking[0].opts.traffic === 'one', 'angle and traffic change');
ok(AP.applyChange(p, change('lot:' + id, { stallW: 2.5, stallL: 5, aisleW: 5 }), { zAt, seed: PS }).ok && p.state.parking[0].opts.stallW === 2.5 && p.state.parking[0].opts.stallL === 5 && p.state.parking[0].opts.aisleW === 5, 'stall and aisle sizes change');
r = AP.applyChange(p, change('lot:' + id, { boundary: [[5, 40], [60, 40], [60, 58.3], [5, 58.3], [5, 50]] }), { zAt, seed: PS });
ok(r.ok && p.state.parking[0].boundary.length === 5 && p.state.parking[0].boundary[4].y === 50, 'the boundary is replaced (5 corners)', r);
const b4 = snap(p), u1 = p.undoStack.length;
for (const [c, code] of [[change('lot:pk99', { angle: 90 }), 'unknown_lot'], [change('lot:' + id, { angle: 77 }), 'bad_value'], [change('lot:' + id, { traffic: 'three' }), 'bad_value'], [change('lot:' + id, { region: 'atlantis' }), 'bad_value'],
  [change('lot:' + id, { stallW: 0 }), 'bad_value'], [change('lot:' + id, { boundary: [[0, 0], [1, 1]] }), 'bad_value'], [change('lot:' + id, { boundary: [[0, 0], [1, 1], [NaN, 2]] }), 'bad_value'], [change('lot:' + id, { orientation: 1 }), 'bad_value']]) {
  const q = AP.applyChange(p, c, { zAt, seed: PS });
  ok(!q.ok && q.problems[0] === code, 'refused: ' + code, q);
}
const tiny = AP.applyChange(p, change('lot:' + id, { boundary: [[0, 0], [1, 0], [1, 1], [0, 1]] }), { zAt, seed: PS });
ok(!tiny.ok && tiny.problems.length > 0 && snap(p) === b4 && p.undoStack.length === u1, 'a boundary that gives no stalls is refused with the layout\'s code and changes nothing', tiny);
ok(snap(p) === b4 && p.undoStack.length === u1, 'every refusal left the lots untouched');
ok(K.REGION_IDS.includes('uk-surrey') && tot0 === 4, 'sanity');
console.log(`sitelink apply: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
