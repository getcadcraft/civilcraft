#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-free-view.mjs — 0.15 MW.674: a drawing view in any orientation (drawing-views.js): orthonormal frames, From 3D
 * view equals the camera, turns, projected views following, the file and its version, and the marks on figures.
 *   node tools/partcraft-test/test-drawing-free-view.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);

const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const V = await pc('vec.js'), DV = await pc('drawing-views.js'), DM = await pc('drawing-model.js'), P = await pc('part.js'), A = await pc('assembly.js');
const D = await pc('drawing.js'), DD = await pc('drawing-dims.js'), AN = await pc('drawing-anchors.js'), K = await pc('kernel.js'), S = await pc('sketch.js');
const { sheetDxf } = await pc('drawing-dxf.js'), { sheetSvg } = await pc('drawing-svg.js'), { sheetDwgModel } = await pc('drawing-dwg.js');
const { solveSketch } = await pc('solver.js');
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const same = (a, b, tol = 1e-9) => V.len(V.sub(a, b)) <= tol;

// ---- frames
const cam = DV.frameFromCamera({ eye: [0, 0, 500], target: [0, 0, 0], up: [0, 1, 0] });
ok(same(cam.dir, [0, 0, 1]) && same(cam.up, [0, 1, 0]) && same(cam.right, [1, 0, 0]), 'a camera in front is the front view');
const eye = [130, 77, 310], target = [4, -3, 9], odd = DV.frameFromCamera({ eye, target, up: [0.1, 0.98, -0.15] });
ok(DV.validFrame(odd) && same(odd.dir, V.norm(V.sub(eye, target))) && V.dot(odd.up, [0.1, 0.98, -0.15]) > 0.9, 'From 3D view looks as the camera does');
let f = odd;
for (let i = 0; i < 2000; i++) f = DV.turnFrame(f, ['right', 'up', 'dir'][i % 3], 17.3);
ok(DV.validFrame(f) && near(V.len(f.right), 1) && near(V.dot(f.up, f.dir), 0), 'two thousand turns stay orthonormal');
const t15 = DV.turnFrame(cam, 'up', 15), c = Math.cos(15 * Math.PI / 180), s = Math.sin(15 * Math.PI / 180);
// the part turned +15° about the view's up: its +x axis comes toward the viewer's back, its front face turns to the right
ok(same(t15.up, [0, 1, 0]) && same(t15.dir, [-s, 0, c]) && same(t15.right, [c, 0, s]), 'turn 15° about up: ' + JSON.stringify(t15));
ok(near(V.dot([0, 0, 1], t15.right), s), 'the front face normal now points to the right of the view');
ok(same(DV.turnFrame(t15, 'up', -15).dir, cam.dir), 'and back again');
ok(!DV.validFrame({ right: [1, 0, 0], up: [0, 1, 0], dir: [0, 0, -1] }) && !DV.validFrame({ right: [2, 0, 0], up: [0, 1, 0], dir: [0, 0, 1] }) && !DV.validFrame(null), 'mirrored, stretched and missing frames are refused');

// ---- the drawing: a turned view, its projected view, and the file
const d = { section: null, detail: null, notes: [] };
const v = DM.addView(d, { type: 'standard', std: 'free', frame: t15 });
const q = DM.addView(d, { type: 'proj', of: v, side: 'right' });
const Bv = DV.basisOf(d, v), Bq = DV.basisOf(d, q);
ok(Bv.turned && Bq.turned && same(Bq.dir, Bv.right) && same(Bq.up, Bv.up) && DV.validFrame(Bq), 'the view to the right looks from the parent\'s right');
ok(DM.defaultAlign(d, q).to === v && DM.parentOf(d, q) === v, 'it lines up with its parent');
const before = Bq.dir;
DM.addedView(d, v).frame = DV.turnFrame(t15, 'up', 10);
ok(!same(DV.basisOf(d, q).dir, before) && same(DV.basisOf(d, q).dir, DV.basisOf(d, v).right), 'turning the parent turns the projected view');
ok(!DV.basisOf({ views: [{ id: 'v1', type: 'proj', of: 'front', side: 'top' }] }, 'v1').turned, 'a projected view of the front view is not a turned one');

const part = P.newPart('X'); part.drawing = P.readDrawing(JSON.parse(JSON.stringify(d)));
ok(P.fileVersion(part) === 72 && P.VERSION >= 72, 'a part with a turned view says the new version: ' + P.fileVersion(part));
const back = P.readPart(JSON.parse(P.toJSON(part))).drawing;
ok(JSON.stringify(back.views) === JSON.stringify(part.drawing.views) && back.views[1].side === 'right' && DV.validFrame(back.views[0].frame), 'saved and read back the same');
ok(A.fileVersion({ drawing: part.drawing, instances: [], joints: [], parts: {} }) === 21 && A.VERSION >= 21, 'the same for an assembly drawing');
const bad = (mut) => { const x = JSON.parse(JSON.stringify(part.drawing)); mut(x); try { P.readDrawing(x); return false; } catch { return true; } };
ok(bad((x) => { x.views[0].frame.dir = [0, 0, -1]; }) && bad((x) => { delete x.views[0].frame; }) && bad((x) => { x.views[1].side = 'behind'; }) && bad((x) => { x.views[1].of = 'v99'; }), 'damaged views are refused');
const gone = JSON.parse(JSON.stringify(part.drawing)); DM.removeView(gone, v); ok(!gone.views?.length, 'deleting the parent takes the projected view');

// ---- on a real box: figures and the sheet
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();
const box = P.newPart('Box'), sk = S.newSketch(), rect = S.addRect(sk, [0, 0], [100, 50]);
solveSketch(sk);
const s1 = P.addFeature(box, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
P.addFeature(box, 'extrude', { sketch: s1.id, depth: 20 });
const regen = K.regenerate(box, M);
const build = (drawing) => { const data = D.meshViews(regen.mesh, { M, drawing }); const model = DD.dimModel(box, regen, []); return { data, model, sheet: D.composeSheet(data, { name: 'Box', date: new Date('2026-12-13T00:00:00Z'), drawing, model }) }; };
const base = { section: null, detail: null, notes: [], sheet: 'a1', scale: 1 };
const front = JSON.parse(JSON.stringify(base));
const fv = DM.addView(front, { type: 'standard', std: 'free', frame: cam });
let b = build(front);
// the long bottom front edge of the box
const edge = (B) => AN.pickAnchor(AN.viewCandidates(B.model.ix, B.sheet.maps[fv].basis), B.sheet.maps[fv].project([50, 0, 0]), 0.4, ['line']);
const hit = edge(b);
ok(!!hit, 'the edge is picked');
DD.addDim(front, { view: fv, type: 'aligned', refs: [AN.stored(hit.anchor)], off: [0, -12] });
b = build(front);
ok(b.sheet.dims[0].text === '100' && !b.sheet.dims[0].foreshortened, 'square on, the figure is the length with no mark: ' + b.sheet.dims[0].text);
DM.addedView(front, fv).frame = DV.turnFrame(cam, 'up', 15);
b = build(front);
const it = b.sheet.dims[0];
ok(near(it.value, 100 * c, 1e-6) && it.foreshortened && it.text.endsWith('(not true length)'), 'turned 15°, the figure reads short and says so: ' + it.text);
ok(sheetDxf(b.sheet).includes('(not true length)'), 'the DXF carries the mark');
ok(sheetSvg(b.sheet).includes('(not true length)') && JSON.stringify(sheetDwgModel(b.sheet)).includes('(not true length)'), 'so do the SVG and the DWG model');
ok(b.sheet.texts.some((x) => x.text === 'Turned view'), 'the view is named on the sheet');
const two = JSON.parse(JSON.stringify(front)); DM.addView(two, { type: 'proj', of: fv, side: 'right' });
const b2 = build(two);
ok(Object.keys(b2.sheet.maps).length >= 5 && b2.sheet.texts.some((x) => x.text === 'Projected view') && !b2.sheet.omitted.length, 'the projected view is on the sheet: ' + b2.sheet.omitted);
const [pm, cm] = [b2.sheet.maps[fv], Object.values(b2.sheet.maps).find((m) => m.parent === fv)];
ok(cm && near(pm.y + pm.h / 2, cm.y + cm.h / 2, 1e-6) && cm.x > pm.x, 'and it stands level with its parent on the right');

console.log(`test-drawing-free-view: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
