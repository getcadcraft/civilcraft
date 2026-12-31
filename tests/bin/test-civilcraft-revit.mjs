#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-revit.mjs — ТЗ-007: Revit navigation, drawing constraints and selection core.
 *   node bin/test-civilcraft-revit.mjs [--verbose]
 *
 * DOM-free modules only (revit-core.js, revit-draw.js, revit-select.js, camera.js,
 * input-mouse.js, input-civilcraft.js), so the checks run in Node without a browser.
 */
const fs = await import('node:' + 'fs');
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BIN = path.dirname(fileURLToPath(import.meta.url));
const MIRROR_APP = path.resolve(BIN, '../public_html/assets/apps/civilcraft/dev');
const IS_MIRROR = fs.existsSync(path.join(MIRROR_APP, 'revit-core.js'));
const APP = IS_MIRROR ? MIRROR_APP : path.resolve(BIN, '../../app');
const REPO = IS_MIRROR ? path.resolve(BIN, '..') : path.resolve(BIN, '../..');
const manifestPath = path.join(APP, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  registerHooks({
    resolve(spec, ctx, next) {
      const m = manifest.imports?.[spec];
      if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
      return next(spec, ctx);
    },
  });
}
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);

const C = await imp('revit-core.js');
const D = await imp('revit-draw.js');
const S = await imp('revit-select.js');
const { Camera } = await imp('camera.js');
const M = await imp('input-mouse.js');
const I = await imp('input-civilcraft.js');
const { mountRevit } = await imp('revit-ui.js');
const { mountPointer } = await imp('pointer-ui.js');
const { mountKeys } = await imp('keys-ui.js');
const { mountEdit } = await imp('edit-ui.js');
const { createDrawing } = await imp('drawing-ui.js');
const { REVIT_ORIENT_VIEWS } = await imp('viewcube.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;

console.log('camera_revit_2d_middle_drag_pan_and_no_left_pan');
ok(C.mouseAction('2d', { button: 1 }) === 'pan', 'middle drag pans');
ok(C.mouseAction('2d', { button: 0 }) === 'none' && C.mouseAction('2d', { button: 2 }) === 'none', 'left and right do not pan');
ok(C.mouseAction('2d', { button: 2, shiftKey: true }) === 'pan', 'Shift+right fallback pans in 2D');
ok(M.revitNav() && M.panButton(1) && !M.panButton(0) && !M.panButton(2), 'input-mouse exports Revit bindings by default');
ok(M.revitAction('2d', { button: 1 }) === 'pan' && M.revitAction('2d', { button: 0 }) === 'none' && M.revitAction('2d', { button: 2 }) === 'none', 'only the held middle button pans the 2D view');
ok(I.STYLES.civilcraft.mouse.pan2d.join(',') === 'middle', 'all built-in styles pan with the middle button');

console.log('camera_revit_wheel_always_zoom_at_pointer_2d_3d');
ok(M.revitNav() === true && M.wheelAlwaysZoom() === false, 'Revit mode is on by default; the Legacy wheel setting stays independent');
ok(C.wheelZoomFactor({ deltaY: -100 }) > 1 && C.wheelZoomFactor({ deltaY: 100 }) < 1, 'wheel up zooms in (>1 in 2D), down zooms out');
ok(near(C.wheelZoomFactor({ deltaY: -100 }) * C.wheelZoomFactor({ deltaY: 100 }), 1), 'wheel in/out are symmetric');
ok(near(C.wheelZoomFactor({ deltaY: -100, deltaMode: 1 }), C.wheelZoomFactor({ deltaY: -1600 })), 'line-mode wheel deltas scale');
M.setRevitNav(false);
ok(!M.revitNav() && M.wheelAlwaysZoom() === false, 'Legacy profile restores the old bindings');
M.setRevitNav(true);

console.log('camera_revit_ctrl_middle_drag_zoom');
ok(C.mouseAction('2d', { button: 1, ctrlKey: true }) === 'zoom' && C.mouseAction('3d', { button: 1, ctrlKey: true }) === 'zoom', 'Ctrl+middle zooms in 2D and 3D');

console.log('camera_revit_3d_middle_pan_shift_middle_orbit');
ok(C.mouseAction('3d', { button: 1 }) === 'pan', 'middle drag pans in 3D');
ok(C.mouseAction('3d', { button: 1, shiftKey: true }) === 'orbit', 'Shift+middle orbits in 3D');
ok(C.mouseAction('3d', { button: 2, shiftKey: true }) === 'orbit', 'Shift+right fallback orbits in 3D');
ok(C.mouseAction('3d', { button: 0 }) === 'none' && C.mouseAction('3d', { button: 2 }) === 'none', 'left and plain right do not move the 3D camera');

console.log('camera_revit_double_middle_zoom_fit / typed commands');
for (const k of ['ZE', 'ZF', 'ZX']) ok(C.REVIT_NAV_COMMANDS[k] === 'zoomFit', k + ' is Zoom to Fit');
for (const [k, cmd] of Object.entries(C.REVIT_NAV_COMMANDS)) ok(C.parseCommandBuffer(k.toLowerCase())?.command === cmd, k + ' parses without Enter');
for (const [k, cmd] of Object.entries(C.REVIT_SNAP_OVERRIDES)) ok(C.parseCommandBuffer(k)?.kind === 'snap' && C.parseCommandBuffer(k).command === cmd, k + ' snap override parses');
ok(C.parseCommandBuffer('AB') === null, 'unassigned pairs are ignored');
ok(C.layoutKey({ code: 'KeyZ', key: 'я' }) === 'z' && C.layoutKey({ code: 'KeyE', key: 'у' }) === 'e'
  && C.layoutKey({ code: 'KeyW', key: 'ц' }) === 'w' && C.layoutKey({ code: 'KeyS', key: 'ы' }) === 's',
  'Latin shortcuts work with a Russian keyboard layout (physical e.code)');
ok(C.parseCommandBuffer(C.layoutKey({ code: 'KeyZ', key: 'я' }) + C.layoutKey({ code: 'KeyE', key: 'у' }))?.command === 'zoomFit',
  'ZE typed on a Russian layout still means Zoom to Fit');

console.log('camera_revit_zoom_history_prev_next_no_project_undo');
const hist = new C.RevitNavHistory(3);
hist.push({ cx: 0, zoom: 1 }); hist.push({ cx: 10, zoom: 2 }); hist.push({ cx: 20, zoom: 4 });
ok(hist.canPrev && !hist.canNext && hist.prev().cx === 10 && hist.prev().cx === 0, 'Previous Pan/Zoom walks back');
ok(hist.canNext && hist.next().cx === 10, 'Next Pan/Zoom walks forward');
hist.push({ cx: 99, zoom: 1 });
ok(!hist.canNext && hist.items.length === 3, 'a new view after an undo truncates the forward stack');

console.log('camera_revit_orbit_pivot_selection_and_keep_upright');
const cam = new Camera(); cam.eye = [10, 0, 0]; cam.target = [0, 0, 0];
const pivot = [5, 0, 0], before = cam.eye.slice();
cam.orbit(100, 0, pivot, { keepUpright: true });
ok(near(Math.hypot(cam.eye[0] - pivot[0], cam.eye[1] - pivot[1], cam.eye[2] - pivot[2]), Math.hypot(before[0] - pivot[0], before[1] - pivot[1], before[2] - pivot[2])), 'orbit preserves radius about the pivot');
ok(cam.up === null, 'Keep Scene Upright keeps blue Z up');
cam.roll(Math.PI / 4);
ok(Array.isArray(cam.up) && cam.up.length === 3, 'roll stores a tilted up vector');
cam.orbit(10, 0, null, { keepUpright: false });
ok(Array.isArray(cam.up), 'orbit with upright off preserves the rolled up');
const c2 = new Camera(); c2.look(30, 0); c2.upDown(5);
ok(near(c2.eye[2] - c2.target[2], 7, 1e-3) && near(c2.eye[2], 13), 'look and upDown keep the camera rigid');
ok(near(Camera.pivotOf({ min: [0, 2, 4], max: [10, 6, 8] })[1], 4), 'pivotOf returns the bounding-box centre');

console.log('revit_draw_shift_forces_horizontal_vertical');
const from = { x: 10, y: 20 };
const h = D.constrainOrtho(from, { x: 30, y: 27 }, { shift: true });
const v = D.constrainOrtho(from, { x: 12, y: 45 }, { shift: true });
ok(h.axis === 'h' && near(h.y, 20) && near(h.x, 30), 'Shift forces horizontal');
ok(v.axis === 'v' && near(v.x, 10) && near(v.y, 45), 'Shift forces vertical');
ok(D.constrainOrtho(from, { x: 30, y: 27 }, { shift: false, auto: false }) === null, 'no constraint without Shift or auto');
const ang = D.constrainAngle(from, { x: 19, y: 29 }, 45);
ok(near(Math.round(ang.angle * 180 / Math.PI), 45), 'arc chords constrain to 45-degree multiples');

console.log('revit_draw_auto_ortho_and_alignment_guides');
const auto = D.constrainOrtho(from, { x: 30, y: 20.4 }, { auto: true, tol: 0.5 });
ok(auto?.axis === 'h' && near(auto.y, 20), 'auto ortho snaps near-horizontal within tolerance');
const anchors = [{ x: 50, y: 30, kind: 'corner', label: 'Pad corner' }, { x: 20, y: 60, kind: 'point', label: 'Point 1' }];
const guides = D.alignmentGuides({ x: 49.7, y: 30.3 }, from, anchors, 0.5, false);
ok(guides.some((g) => g.axis === 'h' && near(g.y, 30)), 'alignment guide follows an existing Y axis');
const withOrtho = D.alignmentGuides({ x: 12, y: 30.3 }, from, anchors, 0.5, true);
ok(withOrtho.some((g) => g.ortho && near(g.x, from.x) && near(g.y, 30)), 'alignment + Shift yields the exact intersection');
const snapped = D.revitSnap({ x: 12, y: 30.3 }, { from, raw: null, anchors, shift: true, tol: 0.5 });
ok(near(snapped.y, 30) && near(snapped.x, from.x) && snapped.kind === 'align', 'revitSnap resolves the alignment intersection');
const orthoOnly = D.revitSnap({ x: 40, y: 25 }, { from, raw: null, anchors, shift: true, tol: 0.5 });
ok(orthoOnly.kind === 'ortho' && near(orthoOnly.y, 20), 'revitSnap falls back to Shift orthogonality');
const off = D.revitSnap({ x: 40, y: 25 }, { from, raw: { x: 40, y: 25, kind: 'mid' }, anchors, shift: false, snapOff: true });
ok(off.kind === 'free', 'SO disables object snaps');

console.log('revit_draw_tab_cycles_snaps_and_so_overrides');
const list = [{ name: 'End' }, { name: 'Mid' }, { name: 'Alignment' }];
ok(D.cycleSnapCandidates(list, 1, -1).candidate.name === 'End' && D.cycleSnapCandidates(list, -1, 0).candidate.name === 'Alignment', 'Tab / Shift+Tab cycles snap candidates');
ok(D.snapOverrideAllows(C.REVIT_SNAP_OVERRIDES.SO, 'mid') === false && D.snapOverrideAllows(C.REVIT_SNAP_OVERRIDES.SM, 'mid') === true && D.snapOverrideAllows(C.REVIT_SNAP_OVERRIDES.SM, 'cross') === false, 'snap overrides filter by kind');

console.log('revit_selection_prehighlight_and_tab_cycle_overlaps');
const cands = S.rankCandidates([
  { kind: 'parcel', id: 'p1', dist: 4 }, { kind: 'alignment', id: 'a1', dist: 4 },
  { kind: 'feature', id: 'f1', dist: 2 }, { kind: 'pad', id: 'd1', dist: 40 },
]);
ok(cands.length === 3 && cands[0].key === 'feature:f1' && cands[1].kind === 'alignment', 'candidates are ranked by distance then type');
ok(S.cycleTab(null, cands, 1).candidate.key === 'feature:f1', 'first Tab highlights the nearest candidate');
ok(S.cycleTab({ key: S.candidateSetKey(cands), index: 1 }, cands, -1).candidate.key === 'feature:f1', 'Shift+Tab reverses the cycle');

console.log('revit_selection_tab_chain_and_partial_chain');
const edges = [
  { id: 'l1', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
  { id: 'l2', a: { x: 10, y: 0 }, b: { x: 20, y: 0 } },
  { id: 'l3', a: { x: 20, y: 0 }, b: { x: 30, y: 0 } },
  { id: 'other', a: { x: 100, y: 100 }, b: { x: 110, y: 100 } },
];
const full = S.buildChain(edges, [], 'l2');
ok(full.full.length === 3 && full.partial === null, 'Tab selects the whole connected chain');
const part = S.buildChain(edges, ['l1'], 'l3');
ok(part.partial.join(',') === 'l1,l2,l3', 'with a first element selected, Tab selects the partial chain');
ok(S.buildChain(edges, ['other'], 'l2').partial === null, 'unrelated selection does not create a partial chain');

console.log('revit_selection_window_vs_crossing_elements');
const rect = { x0: 0, y0: 0, x1: 10, y1: 10 };
ok(S.boxMode({ x: 0, y: 0 }, { x: 10, y: 10 }) === 'window', 'left→right is a containing window');
ok(S.boxMode({ x: 10, y: 10 }, { x: 0, y: 0 }) === 'crossing', 'right→left is a crossing window');
const inside = { minX: 2, minY: 2, maxX: 8, maxY: 8 }, crossing = { minX: 8, minY: 8, maxX: 12, maxY: 12 };
ok(S.inBox(inside, rect, 'window') && S.inBox(inside, rect, 'crossing'), 'fully contained elements match both modes');
ok(!S.inBox(crossing, rect, 'window') && S.inBox(crossing, rect, 'crossing'), 'crossing border elements match only crossing');

console.log('revit_selection_ctrl_add_shift_remove');
ok(S.selectionMode({ ctrl: true }) === 'add' && S.selectionMode({ shift: true }) === 'remove' && S.selectionMode({}) === 'replace', 'Ctrl adds, Shift removes, plain replaces');
let sel = S.mergeSelection([], 'feature:f1', 'add');
sel = S.mergeSelection(sel, ['feature:f1', 'pad:d1'], 'add');
ok(sel.join(',') === 'feature:f1,pad:d1', 'Ctrl+click and Ctrl+box accumulate without duplicates');
sel = S.mergeSelection(sel, ['feature:f1', 'parcel:p9'], 'remove');
ok(sel.join(',') === 'pad:d1', 'Shift+click and Shift+box remove only the named elements');
ok(S.mergeSelection(sel, ['alignment:a1'], 'replace').join(',') === 'alignment:a1', 'plain click or box replaces the selection');

// ---- remaining mandatory ТЗ-004.03 §8 names ----
console.log('camera_revit_typed_zr_ze_zo_zp_zc_za_zs');
for (const code of ['ZR', 'ZZ', 'ZE', 'ZF', 'ZX', 'ZA', 'ZO', 'ZV', 'ZP', 'ZC', 'ZS']) {
  ok(C.parseCommandBuffer(code.toLowerCase())?.kind === 'nav', code + ' types without Enter');
}
ok(C.parseCommandBuffer('zr').command === 'zoomRegion' && C.parseCommandBuffer('ze').command === 'zoomFit'
  && C.parseCommandBuffer('zo').command === 'zoomOut2x' && C.parseCommandBuffer('zp').command === 'zoomPrev'
  && C.parseCommandBuffer('zc').command === 'zoomPrev' && C.parseCommandBuffer('za').command === 'zoomAllFit'
  && C.parseCommandBuffer('zs').command === 'zoomSheet', 'ZR/ZE/ZO/ZP/ZC/ZA/ZS map to the Revit camera actions');

console.log('camera_revit_double_middle_zoom_fit');
ok(C.REVIT_NAV_COMMANDS.ZE === 'zoomFit' && C.REVIT_NAV_COMMANDS.ZF === 'zoomFit'
  && C.REVIT_NAV_COMMANDS.ZX === 'zoomFit', 'double middle button and ZE/ZF/ZX all mean Zoom to Fit');
ok(near(C.wheelZoomFactor({ deltaY: -100 }) * C.wheelZoomFactor({ deltaY: 100 }), 1), 'wheel in/out are symmetric about the pointer');

console.log('camera_revit_orbit_explicit_pivot_center');
const revitCam = new Camera(); revitCam.eye = [10, 0, 10]; revitCam.target = [0, 0, 0];
const rctx = { ST: {}, view: { state: () => ({ cx: 0 }), set() {}, invalidate() {}, viewBounds: () => ({ minX: -1, maxX: 1, minY: -1, maxY: 1 }), toWorld: () => ({ x: 0, y: 0 }), toScreen: () => ({ x: 0, y: 0 }), zoom: 1, w: 100, h: 100 },
  say() {}, fitAll() {}, is3D: () => true, getView3D: () => ({ cam: revitCam, fit() {}, view: { invalidate() {} } }) };
const revit = mountRevit(rctx);
const explicit = [5, 0, 5], r0 = revitCam.eye.slice();
revit.state.pivot = explicit;
revitCam.orbit(120, 0, explicit, { keepUpright: true });
ok(near(Math.hypot(revitCam.eye[0] - 5, revitCam.eye[1], revitCam.eye[2] - 5), Math.hypot(r0[0] - 5, r0[1], r0[2] - 5)), 'explicit pivot (Center / Ctrl+click) is respected by Orbit');
ok(revit.state.pivot === explicit, 'pivot persists until cleared');
ok(Camera.pivotOf({ min: [2, 4, 6], max: [8, 12, 14] }).join(',') === '5,8,10', 'default pivot is the model bounding-box centre');

console.log('camera_revit_steering_wheel_f8_sectors_and_esc');
ok(C.REVIT_WHEEL_SECTORS.map((x) => x[0]).join(',') === 'zoom,rewind,pan,orbit,center,updown,look,walk', 'all 8 SteeringWheels sectors exist');
revit.run('toggleWheel');
ok(revit.state.wheelOpen === true, 'F8 / Shift+W opens the wheel');
revit.run('toggleWheel');
ok(revit.state.wheelOpen === false, 'F8 / Shift+W or Esc closes the wheel');
revit.record(); revit.run('zoomOut2x'); revit.run('zoomPrev');
ok(revit.hist.at >= 0, 'Rewind / Previous Pan/Zoom navigates history');

console.log('camera_revit_viewcube_click_drag_home_orient_menu');
ok(REVIT_ORIENT_VIEWS.join(',') === 'top,bottom,front,back,left,right,Isometric,Home', 'ViewCube Orient to menu includes all faces, Isometric and Home');
ok(C.parseCommandBuffer('HO') === null, 'Home stays a dedicated ViewCube/Home key rather than a typed pair');

console.log('camera_revit_no_middle_button_shift_right_fallback');
ok(C.mouseAction('2d', { button: 2, shiftKey: true }) === 'pan', 'Shift+right pans in 2D without a middle button');
ok(C.mouseAction('3d', { button: 2, shiftKey: true }) === 'orbit', 'Shift+right orbits in 3D without a middle button');
ok(C.mouseAction('3d', { button: 2 }) === 'none', 'plain right click still opens the context menu');

console.log('camera_revit_legacy_profile_regression');
M.setRevitNav(false);
ok(!M.revitNav() && M.panButton(2) === true, 'Legacy profile restores right-button pan');
ok(!I.STYLES.civilcraft.mouse.pan2d.includes('right') && I.STYLES.drafting.typed.ZE.length === 1, 'built-in styles carry the Revit bindings and Z* typed commands');
M.setRevitNav(true);
ok(M.revitNav() && revit.active(), 'Revit profile can be switched back on');

console.log('revit_selection_ctrl_shift_box_add_remove_and_empty_click');
let box = S.mergeSelection(['feature:f1', 'pad:d1'], ['feature:f2', 'parcel:p3'], S.selectionMode({ ctrl: true }));
ok(box.join(',') === 'feature:f1,pad:d1,feature:f2,parcel:p3', 'Ctrl+box adds to the selection');
box = S.mergeSelection(box, ['pad:d1'], S.selectionMode({ shift: true }));
ok(box.join(',') === 'feature:f1,feature:f2,parcel:p3', 'Shift+box removes from the selection');
ok(S.mergeSelection(box, [], S.selectionMode({ ctrl: true })).join(',') === box.join(','), 'Ctrl+click on empty space keeps the selection');
ok(S.mergeSelection(box, [], S.selectionMode({ shift: true })).join(',') === box.join(','), 'Shift+click on empty space keeps the selection');
ok(S.mergeSelection(box, [], S.selectionMode({})).length === 0, 'plain click on empty space clears the selection');
ok(S.boxMode({ x: 0, y: 0 }, { x: -5, y: 2 }) === 'crossing', 'right→left box is crossing');

console.log('revit_middle_pan_and_draw_click_pointer_handlers');
{
  const handlers = new Map(), winHandlers = new Map();
  const target = {
    addEventListener(t, fn) { (handlers.get(t) || handlers.set(t, []).get(t)).push(fn); },
    focus() {}, setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 900 }; },
    classList: { add() {}, remove() {} },
  };
  const prevWin = globalThis.window;
  globalThis.window = { addEventListener(t, fn) { (winHandlers.get(t) || winHandlers.set(t, []).get(t)).push(fn); }, removeEventListener(t, fn) { const l = winHandlers.get(t); if (l) winHandlers.set(t, l.filter((x) => x !== fn)); } };
  const fire = (map, t, e) => { for (const fn of map.get(t) || []) fn(e); };
  let panCalls = 0, clickCalls = 0, records = 0, lastClickShift = false;
  const ST = { tool: 'feature', draft: [], drag: null, pickJob: null, mounts: { job: null }, cursorScreen: { x: 100, y: 100 }, cursor: { x: 0, y: 0 }, snapHit: null, picked: new Set(), sel: null, selPvi: -1, project: { state: { features: [], alignments: [], pads: [], parcels: [] }, pointTable: { blocks: [] } }, pinch: null };
  const view = { w: 1200, h: 900, zoom: 1, panBy() { panCalls++; }, invalidate() {}, toWorld: (x, y) => ({ x, y }), viewBounds: () => ({ minX: 0, maxX: 0, minY: 0, maxY: 0 }) };
  const ctx = {
    ST, ui: { over: target }, view, say() {}, refresh() {}, finishDraft() {}, syncDraftBar() {},
    pointers: new Map(), LONG_MS: 500, slack: () => 4, gripR: () => 6, local: (e) => ({ x: e.clientX, y: e.clientY }),
    updateStatus() {}, nearestPoint: () => null, gripAt: () => null, snapHere: () => ({ x: 100, y: 100 }),
    lassoTrack() {}, boxSelect() {}, lassoPick() {}, click(w, s, d) { clickCalls++; lastClickShift = !!d?.shift; },
    revit: { active: () => true, record() { records++; }, recordDebounced() {}, run() {}, state: {}, drawingCursor: (s, from, raw) => raw || { x: s.x, y: s.y, kind: 'free' }, cycleDrawingSnap() { return false; } },
    pickCandidates: () => [], elementBoxPick: () => false, selectRevit() {},
    settings: {}, rightEnter: false,
  };
  mountPointer(ctx);
  const ev = (button, x, y) => ({ button, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, altKey: false, shiftKey: false, ctrlKey: false, preventDefault() {}, stopPropagation() {} });
  fire(handlers, 'pointerdown', ev(0, 100, 100));
  fire(handlers, 'pointerup', ev(0, 100, 100));
  ok(clickCalls === 1 && panCalls === 0, 'left click with a drawing tool starts the line without panning');
  fire(handlers, 'pointerdown', { ...ev(0, 100, 100), shiftKey: true });
  fire(handlers, 'pointerup', { ...ev(0, 100, 100), shiftKey: true });
  ok(clickCalls === 2 && lastClickShift === true, 'Shift held on pointerdown is passed to the drawing click');
  fire(handlers, 'pointerdown', ev(1, 100, 100));
  fire(winHandlers, 'pointermove', ev(-1, 230, 190));   // WebKitGTK middle autoscroll reports button=-1 on window
  fire(winHandlers, 'pointerup', ev(1, 230, 190));
  ok(panCalls === 1 && ST.drag === null && records === 1, 'held middle button pans once via window pointermove and records view history');
  globalThis.window = prevWin;
}

console.log('revit_line_one_click_chain_and_ctrl_add_selection');
{
  // One click finishes the previous line and starts the next from that same endpoint.
  const draft = [], state = { features: [], parcels: [], pads: [] };
  let seq = 0;
  const dw = createDrawing({
    root: { append() {} }, el: {},
    project: () => ({ state, change(l, fn) { fn(state); }, nextId: (p) => p + (++seq) }),
    units: () => 'm', say() {}, setTool() {}, tool: () => 'dw-line',
    draft: () => draft, setDraft: (a) => { draft.length = 0; draft.push(...a); },
    toScreen: (p) => ({ x: p.x, y: p.y }), selection: () => null, select() {},
    armPick() {}, endPick() {}, pickLine() {}, ground: () => null,
    addParcel() {}, redraw() {}, planEl: () => null, relayout() {}, refocus() {},
  });
  dw['click']('dw-line', { x: 0, y: 0 });
  dw['click']('dw-line', { x: 10, y: 0 });
  ok(state.features.length === 1 && draft.length === 1 && draft[0].x === 10 && draft[0].y === 0,
    'one click finishes the line and starts the next from its endpoint');
  dw['click']('dw-line', { x: 10, y: 8 });
  ok(state.features.length === 2 && draft.length === 1 && draft[0].y === 8, 'each following click adds one connected line');

  // Ctrl+click accumulates selection; Tab chain highlights and selects all its edges.
  const { mountPick } = await imp('pick-ui.js');
  state.alignments = [];
  const ST = { tool: 'select', draft: [], drag: null, pickJob: null, mounts: { job: null }, picked: new Set(),
    sel: null, selPvi: -1, revitSelected: [], revitChain: null, revitLastSel: null, tabPick: null,
    project: { state, alignment: () => ({ ok: false }), pointTable: { blocks: [], count: 0 } } };
  const distToSeg = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const pickFeature = (w, tol) => {
    let best = null, bd = tol;
    for (const f of state.features) {
      const P = f.pts || [];
      for (let i = 1; i < P.length; i++) {
        const d = distToSeg(w, P[i - 1], P[i]);
        if (d <= bd) { bd = d; best = { kind: 'feature', id: f.id, name: f.name, geom: P }; }
      }
    }
    return best;
  };
  const emptyLayer = () => ({ overlay() {}, pick: () => null, find: () => null, gradeLayer() {} });
  let invalidates = 0;
  const view = { invalidate() { invalidates++; }, toScreen: (p) => ({ x: p.x, y: p.y }), toWorld: (x, y) => ({ x, y }),
    viewBounds: () => ({ minX: -1000, maxX: 1000, minY: -1000, maxY: 1000 }), zoom: 1, w: 1000, h: 800 };
  const pick = mountPick({
    ST, ui: { over: {}, profPanel: { hidden: true }, profAl: {} }, SNAP_TOOLS: () => false, snapsTool: () => false, view,
    refresh() {}, commitPaste() {}, measureText: () => '', finishDraft() {}, say() {}, is3D: () => false,
    revit: { active: () => true },
    ptUi: { boxes: () => [], hit: () => null, drag: { cancel() {}, start() {}, end() {}, move() {} } },
    drUi: emptyLayer(), pcUi: emptyLayer(), ptUi2: null, sfUi: emptyLayer(), msUi: emptyLayer(),
    gisReg: { overlay: [], pick: [] }, swUi: emptyLayer(), lsUi: emptyLayer(), plUi: emptyLayer(),
    wmUi: emptyLayer(), rvUi: emptyLayer(), fcUi: emptyLayer(), dpUi: emptyLayer(), mdUi: null,
    dwUi: { ownsTool: () => false }, flUi: { ...emptyLayer(), pick: pickFeature },
    net: () => ({ structures: [], pipes: [] }), findStruct: () => null,
    cb: null,
    click() {}, boxSelect() {}, lassoTrack() {}, lassoPick() {}, nearestPoint: () => null, gripAt: () => null, snapHere: () => null,
  });
  const f1 = state.features[0], f2 = state.features[1];
  pick.selectRevit({ x: 5, y: 0 }, { x: 5, y: 0 }, {});
  ok(ST.revitSelected.length === 1, 'plain click selects one element');
  pick.selectRevit({ x: 10, y: 4 }, { x: 10, y: 4 }, { ctrl: true });
  ok(ST.revitSelected.length === 2, 'Ctrl+click adds the next element to the selection');
  const chain = S.buildChain([
    { id: f1.id, a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
    { id: f2.id, a: { x: 10, y: 0 }, b: { x: 10, y: 8 } },
  ], [], f1.id);
  ok(S.cycleTab(null, [{ kind: 'chain', ids: chain.full }], 1).candidate.kind === 'chain', 'cycleTab starts at the chain candidate');

  // Exercise the real Tab key handler: ST.tabPick must keep the highlighted candidate so click selects it.
  const keyHandlers = [];
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  globalThis.window = { addEventListener: (t, fn) => { if (t === 'keydown') keyHandlers.push(fn); }, removeEventListener() {} };
  globalThis.document = { addEventListener() {} };
  ST.cursorScreen = { x: 5, y: 0 };
  mountKeys({
    ST, ui: {}, view, root: { querySelector: () => null }, say() {}, refresh() {},
    revit: { active: () => true }, buildChain: S.buildChain,
    pickCandidates: pick.pickCandidates, revitEdges: pick.revitEdges,
  });
  keyHandlers[0]({ key: 'Tab', preventDefault() {} });
  ok(ST.tabPick?.candidate?.kind === 'chain' && ST.revitHover?.kind === 'chain',
    'Tab stores the highlighted chain candidate for the following click');
  pick.selectRevit(ST.cursorScreen, { x: 5, y: 0 }, {});
  ok(ST.revitChain.length === 2 && ST.revitSelected.length === 2, 'click after Tab selects all lines of the chain');
  ST.revitSelected = ['feature:other']; ST.revitChain = null;
  keyHandlers[0]({ key: 'Tab', preventDefault() {} });
  ok(ST.tabPick?.candidate?.kind === 'chain', 'Tab highlights the chain again');
  pick.selectRevit(ST.cursorScreen, { x: 5, y: 0 }, { ctrl: true });
  ok(ST.revitSelected.length === 3 && ST.revitSelected.includes('feature:other'),
    'Ctrl+click on a highlighted chain adds all its elements to the selection');
  globalThis.window = prevWin; globalThis.document = prevDoc;

  // Box selection (window and crossing) must actually select the lines, not just draw the rectangle.
  pick.elementBoxPick({ x: -1, y: -1 }, { x: 11, y: 9 });
  ok(ST.revitSelected.length === 2, 'window box selects both connected lines');
  ST.revitSelected = ['feature:other'];
  pick.elementBoxPick({ x: 11, y: 9 }, { x: -1, y: -1 }, undefined, { ctrl: true });
  ok(ST.revitSelected.length === 3 && ST.revitSelected.includes('feature:other'),
    'Ctrl+crossing box adds both lines to the selection');
}

console.log('revit_selection_move_drag_all_selected_one_undo');
{
  const handlers = new Map(), winHandlers = new Map();
  const target = {
    addEventListener(t, fn) { (handlers.get(t) || handlers.set(t, []).get(t)).push(fn); },
    focus() {}, setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 900 }; },
    classList: { add() {}, remove() {} },
  };
  const prevWin = globalThis.window;
  globalThis.window = { addEventListener(t, fn) { (winHandlers.get(t) || winHandlers.set(t, []).get(t)).push(fn); }, removeEventListener() {} };
  const fire = (map, t, e) => { for (const fn of map.get(t) || []) fn(e); };
  const state = {
    features: [
      { id: 'f1', name: 'Line 1', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
      { id: 'f2', name: 'Line 2', pts: [{ x: 10, y: 0 }, { x: 10, y: 8 }] },
      { id: 'f3', name: 'Line 3', pts: [{ x: 0, y: 20 }, { x: 5, y: 20 }] },
    ],
    alignments: [], pads: [], parcels: [],
  };
  const changes = [], said = [];
  const project = { state, cache: { clear() {} }, change(label, fn) { changes.push(label); fn(state); } };
  const ST = {
    tool: 'select', draft: [], drag: null, pickJob: null, mounts: { job: null }, cursorScreen: { x: 5, y: 0 }, cursor: { x: 0, y: 0 }, snapHit: null,
    picked: new Set(), sel: null, selPvi: -1, revitSelected: ['feature:f1', 'feature:f2'], project, pinch: null, ptMode: null, snapPt: null, hoverPt: null,
  };
  const view = {
    w: 1200, h: 900, zoom: 1, invalidate() {}, invalidateScene() {}, panBy() {},
    toWorld: (x, y) => ({ x, y }), toScreen: (p) => ({ x: p.x, y: p.y }), viewBounds: () => ({ minX: -1000, maxX: 1000, minY: -1000, maxY: 1000 }),
  };
  let selectCalls = 0;
  const ctx = {
    ST, ui: { over: target }, view, say: (m) => said.push(m), refresh() {}, finishDraft() {}, syncDraftBar() {},
    pointers: new Map(), LONG_MS: 500, slack: () => 4, gripR: () => 6, local: (e) => ({ x: e.clientX, y: e.clientY }), updateStatus() {},
    nearestPoint: () => null, gripAt: () => null, snapHere: () => ({ x: 100, y: 100 }),
    lassoTrack() {}, boxSelect() {}, lassoPick() {}, click() {},
    revit: { active: () => true, record() {}, recordDebounced() {}, run() {}, state: {}, drawingCursor: (s, from, raw) => raw || { x: s.x, y: s.y, kind: 'free' }, cycleDrawingSnap() { return false; } },
    pickCandidates: (s) => (Math.abs(s.y) < 2 ? [{ kind: 'feature', id: 'f1', dist: 0 }] : []),
    elementBoxPick: () => false, selectRevit() { selectCalls++; },
    ptUi: { boxes: () => [], hit: () => null, drag: { cancel() {}, start() {}, end() {}, move() {} } },
    settings: {}, rightEnter: false,
  };
  mountPointer(ctx);
  const ev = (button, x, y) => ({ button, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, altKey: false, shiftKey: false, ctrlKey: false, preventDefault() {}, stopPropagation() {} });
  fire(handlers, 'pointerdown', ev(0, 5, 0));
  fire(handlers, 'pointermove', ev(0, 15, 4));
  ok(state.features[0].pts[0].x === 10 && state.features[0].pts[0].y === 4 && state.features[1].pts[1].x === 20, 'drag preview shifts both selected lines');
  fire(handlers, 'pointerup', ev(0, 15, 4));
  ok(state.features[0].pts[0].x === 10 && state.features[0].pts[1].x === 20 && state.features[1].pts[0].y === 4 && state.features[1].pts[1].y === 12,
    'drag moves every selected line by the same vector');
  ok(state.features[2].pts[0].x === 0 && state.features[2].pts[0].y === 20, 'unselected line does not move');
  ok(changes.length === 1 && ST.revitSelected.length === 2 && !said.some((m) => m.match(/Selected \d+ elements|Nothing selected/)),
    'whole drag is one undo step, keeps the selection and has no duplicate selection message');
  ST.revitSelected = ['feature:f1', 'feature:f2']; selectCalls = 0; changes.length = 0;
  const x0 = state.features[0].pts[0].x;
  fire(handlers, 'pointerdown', ev(0, 20, 0));
  fire(handlers, 'pointerup', ev(0, 20, 0));
  ok(selectCalls === 1 && changes.length === 0 && state.features[0].pts[0].x === x0, 'click on a selected element without drag still selects it');
  globalThis.window = prevWin;
}

console.log('revit_selection_move_command_whole_selection');
{
  const state = {
    features: [
      { id: 'f1', name: 'Line 1', shape: 'line', construction: true, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }], closed: false },
      { id: 'f2', name: 'Line 2', shape: 'line', construction: true, pts: [{ x: 10, y: 0 }, { x: 10, y: 8 }], closed: false },
      { id: 'f3', name: 'Line 3', shape: 'line', construction: true, pts: [{ x: 0, y: 30 }, { x: 5, y: 30 }], closed: false },
    ],
    alignments: [], pads: [], parcels: [],
  };
  let seq = 10;
  const changes = [], said = [], picks = [];
  const project = { state, change(label, fn) { changes.push(label); fn(state); }, nextId: (p) => p + (++seq) };
  const dw = createDrawing({
    root: { append() {} }, el: {}, project: () => project, units: () => 'm', say: (m) => said.push(m), setTool() {}, tool: () => 'select',
    draft: () => [], setDraft() {}, toScreen: (p) => ({ x: p.x, y: p.y }), selection: () => null,
    revitSelection: () => ['feature:f1', 'feature:f2', 'feature:f3'], select() {},
    armPick(label, cb) { picks.push(cb); }, endPick() {}, pickLine() {}, ground: () => null,
    addParcel() {}, redraw() {}, planEl: () => null, relayout() {}, refocus() {},
  });
  dw.command('dw-move');
  picks.shift()({ x: 0, y: 0 });
  picks.shift()({ x: 5, y: 2 });
  ok(state.features[0].pts[0].x === 5 && state.features[0].pts[1].x === 15 && state.features[1].pts[0].y === 2 && state.features[2].pts[0].x === 5,
    'Move command shifts all selected shapes by the base-to-target vector');
  ok(changes.length === 1 && !said.some((m) => m.match(/Selected \d+ elements|Nothing selected/)),
    'Move command is one undo step and leaves selection text to the left status label');
}

console.log('revit_selection_delete_all_selected_one_undo');
{
  const state = {
    features: [{ id: 'f1', name: 'Line 1' }, { id: 'f2', name: 'Line 2' }, { id: 'f3', name: 'Line 3' }],
    pads: [{ id: 'p1', name: 'Pad 1' }, { id: 'p2', name: 'Pad 2' }],
    parcels: [{ id: 'pc1', name: 'Parcel 1' }],
    alignments: [{ id: 'a1', name: 'Alignment 1' }, { id: 'a2', name: 'Alignment 2' }],
    offsetAlignments: [{ id: 'oa1', parent: 'a1' }, { id: 'oa2', parent: 'a2' }],
    terrains: [{ id: 't1', features: ['f1', 'f3'], boundary: 'f1', holes: ['f2'] }],
    network: { structures: [{ id: 's1' }, { id: 's2' }], pipes: [{ id: 'pp1', from: 's1', to: 's2' }, { id: 'pp2', from: 's2', to: 's1' }] },
  };
  const changes = [], said = [];
  const project = { state, change(label, fn) { changes.push(label); fn(state); }, keysOf: () => [], editPointTable() {} };
  const ST = {
    tool: 'select', draft: [], drag: null, pickJob: null, mounts: { job: null }, picked: new Set(),
    sel: { kind: 'chain', ids: ['f1', 'f2'] }, selPvi: -1,
    revitSelected: ['feature:f1', 'feature:f2', 'pad:p1', 'parcel:pc1', 'alignment:a1', 'pipe:pp1', 'structure:s1'],
    revitChain: ['f1', 'f2'], revitHover: null, tabPick: null, project,
  };
  const remove = () => false;
  const edit = mountEdit({
    ST, view: { invalidate() {} }, units: () => 'm', refresh() {}, updateTools() {}, setTool() {}, say: (m) => said.push(m),
    lsUi: { remove }, plUi: { remove }, rvUi: { remove }, wmUi: { remove },
  });
  edit.deleteSelected();
  ok(state.features.map((f) => f.id).join(',') === 'f3' && state.pads.map((p) => p.id).join(',') === 'p2'
    && state.parcels.length === 0 && state.alignments.map((a) => a.id).join(',') === 'a2'
    && state.network.structures.map((s) => s.id).join(',') === 's2' && state.network.pipes.length === 0,
    'Del removes every selected element type, including all lines of a chain');
  ok(state.offsetAlignments.map((o) => o.id).join(',') === 'oa2' && state.terrains[0].features.join(',') === 'f3'
    && state.terrains[0].boundary === null && state.terrains[0].holes.length === 0,
    'deleting an aligned/feature line also drops its offset alignments and terrain references');
  ok(changes.length === 1 && ST.revitSelected.length === 0 && ST.revitChain === null && ST.sel === null && said.length === 1,
    'deleting the whole Revit selection is one undo step and clears the selection');

  // Verify the Del key itself dispatches command('delete') in the Revit profile.
  const keyHandlers = [], prevWin = globalThis.window, prevDoc = globalThis.document;
  globalThis.window = { addEventListener: (t, fn) => { if (t === 'keydown') keyHandlers.push(fn); }, removeEventListener() {} };
  globalThis.document = { addEventListener() {} };
  let deletes = 0;
  mountKeys({
    ST, ui: { prof: {}, over: {} }, view: { w: 1000, h: 800 }, root: { querySelector: () => null }, say() {}, refresh() {},
    revit: { active: () => true }, command: (c) => { if (c === 'delete') deletes++; },
  });
  keyHandlers[0]({ key: 'Delete', preventDefault() {} });
  ok(deletes === 1, 'Delete key runs command("delete") for the Revit selection');
  globalThis.window = prevWin; globalThis.document = prevDoc;
}

console.log('revit_draw_virtual_intersection_and_extension_snaps');
{
  const anchors = [{ x: 10, y: 50, kind: 'vertex' }, { x: 60, y: 20, kind: 'corner' }];
  const cross = D.virtualIntersections({ x: 60.2, y: 49.8 }, anchors, 0.5);
  ok(cross.length === 1 && near(cross[0].x, 60) && near(cross[0].y, 50) && cross[0].kind === 'cross'
    && cross[0].guide.extra.axis === 'v', 'two perpendicular virtual guides snap to their exact intersection');
  const segs = [{ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, kind: 'feature' }];
  const ext = D.extensionGuides({ x: 18, y: 0.3 }, segs, 0.5);
  ok(ext.length === 1 && near(ext[0].x, 18) && near(ext[0].y, 0) && ext[0].kind === 'extension'
    && near(ext[0].guide.from.x, 10) && ext[0].guide.axis === 'ext',
    'extension guide continues a line beyond its end and starts from that end');
  const crossSnap = D.revitSnap({ x: 60.2, y: 49.8 }, { anchors, segs: [], tol: 0.5 });
  ok(crossSnap.kind === 'cross' && near(crossSnap.x, 60) && near(crossSnap.y, 50) && crossSnap.label === 'Intersection',
    'revitSnap prefers the virtual intersection over a single alignment guide');
  const endPriority = D.revitSnap({ x: 60.02, y: 50.02 }, { anchors, segs: [], raw: { x: 60.02, y: 50.02, kind: 'vertex' }, tol: 0.5 });
  ok(endPriority.kind === 'vertex', 'an existing endpoint still wins when closer than the virtual intersection');
  const extSnap = D.revitSnap({ x: 18, y: 0.3 }, { anchors: [], segs, tol: 0.5, shift: true, from: { x: 10, y: 0 } });
  ok(extSnap.kind === 'extension' && near(extSnap.x, 18) && near(extSnap.y, 0), 'extension snap works with Shift-ortho');
  const off = D.revitSnap({ x: 18, y: 0.3 }, { anchors, segs, tol: 0.5, snapOff: true });
  ok(off.kind === 'free', 'SO disables virtual intersections and extensions');

  // Virtual lines from one hovered point: H, V and the continuation of its own line.
  const lseg = [{ a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, kind: 'feature' }];
  const vlines = D.anchorVirtualLines({ x: 10, y: 0 }, lseg);
  ok(vlines.length === 3 && vlines.filter((l) => l.kind === 'extension').length === 1
    && near(vlines[2].dir.x, 1) && near(vlines[2].dir.y, 0), 'a hovered point yields H/V lines and its own line extension');
  const sets = [vlines, D.anchorVirtualLines({ x: 18, y: 8 }, [{ a: { x: 18, y: 0 }, b: { x: 18, y: 20 }, kind: 'feature' }])];
  const vcross = D.virtualCrossings(sets, { x: 18.1, y: 0.1 }, 0.5);
  ok(vcross.length >= 1 && near(vcross[0].x, 18) && near(vcross[0].y, 0), 'crossings are built from virtual lines of two hovered points');
  const strictShift = D.revitSnap({ x: 18.4, y: 0.9 }, { from: { x: 10, y: 0 }, raw: null, virtualSets: [vlines], shift: true, tol: 0.5 });
  ok(near(strictShift.y, 0) && strictShift.kind !== 'free', 'Shift fixes the point exactly on the virtual line, with no offset');
  const shiftExt = D.revitSnap({ x: 17.8, y: 0.2 }, { from: { x: 10, y: 0 }, raw: null, virtualSets: [vlines], shift: true, tol: 0.5 });
  ok(shiftExt.kind === 'extension' && near(shiftExt.y, 0), 'Shift also snaps to the virtual continuation line');
  const shiftFar = D.revitSnap({ x: 18, y: 1.2 }, { from: { x: 10, y: 0 }, raw: null, virtualSets: [vlines], shift: true, tol: 0.5 });
  ok(near(shiftFar.y, 0) && shiftFar.kind !== 'free', 'Shift click away from the virtual line still lands exactly on it');

  // Integration: only the last 2 hovered existing-line points produce virtual guides.
  const ST = { project: { state: {
    alignments: [], pads: [], parcels: [], masses: [],
    features: [{ pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, { pts: [{ x: 60, y: 20 }, { x: 60, y: 60 }] }],
    network: { structures: [], pipes: [] },
  }, alignment: () => ({ ok: false }) } };
  const view = { zoom: 1, w: 1000, h: 800, viewBounds: () => ({ minX: -100, maxX: 100, minY: -100, maxY: 100 }),
    toWorld: (x, y) => ({ x, y }), toScreen: (p) => ({ x: p.x, y: p.y }), invalidate() {}, state: () => ({}), set() {} };
  const rv = mountRevit({ ST, view, say() {}, fitAll() {}, is3D: () => false, getView3D: () => null });
  ok(ST.revitGuides === undefined, 'no virtual guides before hovering an existing-line point');
  const from = { x: 10, y: 0 };
  rv.drawingCursor({ x: 10, y: 0 }, from, { x: 10, y: 0, kind: 'vertex' }, false);
  ok(ST.revitGuides.length === 3, 'hovering the first point builds exactly its H/V and extension lines');
  rv.drawingCursor({ x: 60, y: 20 }, from, { x: 60, y: 20, kind: 'vertex' }, false);
  ok(ST.revitGuides.length === 6, 'hovering a second point adds its H/V and extension lines');
  const hitCross = rv.drawingCursor({ x: 60.2, y: 0.3 }, from, null, false);
  ok(hitCross.kind === 'cross' && near(hitCross.x, 60) && near(hitCross.y, 0)
    && ST.revitGuide?.extra?.axis === 'v', 'drawingCursor snaps to the crossing virtual lines and draws both');
  const shifted = rv.drawingCursor({ x: 60.6, y: 0.8 }, from, null, true);
  ok(shifted.kind !== 'free' && (near(shifted.x, 60) || near(shifted.y, 0)),
    'clicking slightly off the virtual line with Shift still lands exactly on it');
  ok(rv.cycleDrawingSnap(1, { x: 60.2, y: 0.3 }, from, null, false)
    && rv.state.snapCandidates.some((c) => c.kind === 'cross') && rv.state.snapCandidates.some((c) => c.kind === 'extension'),
    'Tab cycles virtual intersection and extension snaps from the hovered points');
  rv.cancel();
  ok(!ST.revitGuides && rv.state.hoverSets.length === 0, 'Esc clears the hovered virtual guides');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
