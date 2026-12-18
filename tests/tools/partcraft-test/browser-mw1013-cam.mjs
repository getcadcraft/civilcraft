#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1013-cam.mjs — 0.16 MW.1013 at /lab/partcraft by clicks, on a 120 x 60 plate with a 3 x 3 grid of 6 mm holes: Face
 * along the long side (and on a 60 x 120 plate) and one way, the posted program, Drill hole order and chamfer diameter, save and
 * reopen, undo and redo, no console errors.
 *   tools/gpu-remote/run.sh --session mw1013 --lab -- tools/partcraft-test/browser-mw1013-cam.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev/lang/en.json
// gpu-with: public_html/assets/apps/partcraft/dev/addon-features.js
// gpu-with: public_html/assets/apps/partcraft/dev/addons/addon-bodies.js
// gpu-with: public_html/assets/apps/partcraft/dev/addons/addon-data.js
// gpu-with: public_html/assets/apps/partcraft/dev/analysis-point.js
// gpu-with: public_html/assets/apps/partcraft/dev/analysis-symmetry.js
// gpu-with: public_html/assets/apps/partcraft/dev/ask-pins.js
// gpu-with: public_html/assets/apps/partcraft/dev/asm-config-read.js
// gpu-with: public_html/assets/apps/partcraft/dev/asm-out.js
// gpu-with: public_html/assets/apps/partcraft/dev/asm-parts-list.js
// gpu-with: public_html/assets/apps/partcraft/dev/asm-sub-read.js
// gpu-with: public_html/assets/apps/partcraft/dev/attachments.js
// gpu-with: public_html/assets/apps/partcraft/dev/boardpanel.js
// gpu-with: public_html/assets/apps/partcraft/dev/bodies.js
// gpu-with: public_html/assets/apps/partcraft/dev/body-material.js
// gpu-with: public_html/assets/apps/partcraft/dev/body-shells.js
// gpu-with: public_html/assets/apps/partcraft/dev/bom.js
// gpu-with: public_html/assets/apps/partcraft/dev/boundaryfill.js
// gpu-with: public_html/assets/apps/partcraft/dev/boxlid-caps.js
// gpu-with: public_html/assets/apps/partcraft/dev/boxlid-cells.js
// gpu-with: public_html/assets/apps/partcraft/dev/boxlid-closures.js
// gpu-with: public_html/assets/apps/partcraft/dev/boxlid-screw.js
// gpu-with: public_html/assets/apps/partcraft/dev/boxlid.js
// gpu-with: public_html/assets/apps/partcraft/dev/build-when.js
// gpu-with: public_html/assets/apps/partcraft/dev/bvh.js
// gpu-with: public_html/assets/apps/partcraft/dev/cable-parts.js
// gpu-with: public_html/assets/apps/partcraft/dev/cellgrid.js
// gpu-with: public_html/assets/apps/partcraft/dev/code-template.js
// gpu-with: public_html/assets/apps/partcraft/dev/config-rules.js
// gpu-with: public_html/assets/apps/partcraft/dev/configs.js
// gpu-with: public_html/assets/apps/partcraft/dev/connectors.js
// gpu-with: public_html/assets/apps/partcraft/dev/corner-relief.js
// gpu-with: public_html/assets/apps/partcraft/dev/cutter.js
// gpu-with: public_html/assets/apps/partcraft/dev/decals-pc.js
// gpu-with: public_html/assets/apps/partcraft/dev/defeature-model.js
// gpu-with: public_html/assets/apps/partcraft/dev/deform-body.js
// gpu-with: public_html/assets/apps/partcraft/dev/deleted-items.js
// gpu-with: public_html/assets/apps/partcraft/dev/design-features.js
// gpu-with: public_html/assets/apps/partcraft/dev/dim-figures.js
// gpu-with: public_html/assets/apps/partcraft/dev/directface.js
// gpu-with: public_html/assets/apps/partcraft/dev/display-units.js
// gpu-with: public_html/assets/apps/partcraft/dev/dome.js
// gpu-with: public_html/assets/apps/partcraft/dev/draftkit/expr.js
// gpu-with: public_html/assets/apps/partcraft/dev/draftkit/i18n.js
// gpu-with: public_html/assets/apps/partcraft/dev/draftkit/tables.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-anchors.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-bolt-circle.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-border.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-color.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-config-table.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-cut.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-dim-store.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-favorites.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-items.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-model.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-papers.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-shapes2d.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-status.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-tangent.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-units.js
// gpu-with: public_html/assets/apps/partcraft/dev/edgeprofile.js
// gpu-with: public_html/assets/apps/partcraft/dev/emboss.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer-adapter.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer/contract.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer/generated.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer/host.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer/messages.js
// gpu-with: public_html/assets/apps/partcraft/dev/engineer/notice.js
// gpu-with: public_html/assets/apps/partcraft/dev/expect.js
// gpu-with: public_html/assets/apps/partcraft/dev/export-on-save.js
// gpu-with: public_html/assets/apps/partcraft/dev/expr.js
// gpu-with: public_html/assets/apps/partcraft/dev/face-colors.js
// gpu-with: public_html/assets/apps/partcraft/dev/faces.js
// gpu-with: public_html/assets/apps/partcraft/dev/fanplate.js
// gpu-with: public_html/assets/apps/partcraft/dev/fastener-check.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/bake.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/contour.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/detmath.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/export.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/field.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/grid.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/index.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/lattice.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/measure.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/mesh-sdf.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/mfg.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/parallel.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/process.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/vdb.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/voxels.js
// gpu-with: public_html/assets/apps/partcraft/dev/field/zip.js
// gpu-with: public_html/assets/apps/partcraft/dev/filament-keep.js
// gpu-with: public_html/assets/apps/partcraft/dev/fill-surfaces.js
// gpu-with: public_html/assets/apps/partcraft/dev/font.js
// gpu-with: public_html/assets/apps/partcraft/dev/form-brep.js
// gpu-with: public_html/assets/apps/partcraft/dev/form.js
// gpu-with: public_html/assets/apps/partcraft/dev/gdt.js
// gpu-with: public_html/assets/apps/partcraft/dev/gear-math.js
// gpu-with: public_html/assets/apps/partcraft/dev/gear.js
// gpu-with: public_html/assets/apps/partcraft/dev/generated.js
// gpu-with: public_html/assets/apps/partcraft/dev/geom-vec.js
// gpu-with: public_html/assets/apps/partcraft/dev/gordon.js
// gpu-with: public_html/assets/apps/partcraft/dev/hardware.js
// gpu-with: public_html/assets/apps/partcraft/dev/helix.js
// gpu-with: public_html/assets/apps/partcraft/dev/hex-version.js
// gpu-with: public_html/assets/apps/partcraft/dev/history-folders.js
// gpu-with: public_html/assets/apps/partcraft/dev/history-imported.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/chunks.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/history.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/ids.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/ifc-journal.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/index.js
// gpu-with: public_html/assets/apps/partcraft/dev/history/journal.js
// gpu-with: public_html/assets/apps/partcraft/dev/hole-far.js
// gpu-with: public_html/assets/apps/partcraft/dev/hole-shape.js
// gpu-with: public_html/assets/apps/partcraft/dev/i18n.js
// gpu-with: public_html/assets/apps/partcraft/dev/kerfbend.js
// gpu-with: public_html/assets/apps/partcraft/dev/knurl.js
// gpu-with: public_html/assets/apps/partcraft/dev/laser/laser-controllers.js
// gpu-with: public_html/assets/apps/partcraft/dev/laser/laser-geom.js
// gpu-with: public_html/assets/apps/partcraft/dev/laser/laser-image.js
// gpu-with: public_html/assets/apps/partcraft/dev/laser/laser-model.js
// gpu-with: public_html/assets/apps/partcraft/dev/laser/laser-vartext.js
// gpu-with: public_html/assets/apps/partcraft/dev/lineage.js
// gpu-with: public_html/assets/apps/partcraft/dev/lipgroove.js
// gpu-with: public_html/assets/apps/partcraft/dev/make-rules.js
// gpu-with: public_html/assets/apps/partcraft/dev/mate-read.js
// gpu-with: public_html/assets/apps/partcraft/dev/materials.js
// gpu-with: public_html/assets/apps/partcraft/dev/meshfaces.js
// gpu-with: public_html/assets/apps/partcraft/dev/meshimport.js
// gpu-with: public_html/assets/apps/partcraft/dev/moveface.js
// gpu-with: public_html/assets/apps/partcraft/dev/named-selections.js
// gpu-with: public_html/assets/apps/partcraft/dev/named-spots.js
// gpu-with: public_html/assets/apps/partcraft/dev/named-views.js
// gpu-with: public_html/assets/apps/partcraft/dev/nest/nest-stock.js
// gpu-with: public_html/assets/apps/partcraft/dev/nest/nest.js
// gpu-with: public_html/assets/apps/partcraft/dev/nfc-pocket.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/analytic.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/basis.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/construct.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/continuity.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/curve.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/fit.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/match.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/surface.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/trim.js
// gpu-with: public_html/assets/apps/partcraft/dev/nurbs/vec.js
// gpu-with: public_html/assets/apps/partcraft/dev/open-levels.js
// gpu-with: public_html/assets/apps/partcraft/dev/open-report.js
// gpu-with: public_html/assets/apps/partcraft/dev/openbox.js
// gpu-with: public_html/assets/apps/partcraft/dev/outlines.js
// gpu-with: public_html/assets/apps/partcraft/dev/own-materials.js
// gpu-with: public_html/assets/apps/partcraft/dev/param-sweep-keep.js
// gpu-with: public_html/assets/apps/partcraft/dev/params-groups.js
// gpu-with: public_html/assets/apps/partcraft/dev/params-part.js
// gpu-with: public_html/assets/apps/partcraft/dev/params.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-annotations.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-checks.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-dimensions.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-notes.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-pmi.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-props.js
// gpu-with: public_html/assets/apps/partcraft/dev/part.js
// gpu-with: public_html/assets/apps/partcraft/dev/partlink/index.js
// gpu-with: public_html/assets/apps/partcraft/dev/path-joined.js
// gpu-with: public_html/assets/apps/partcraft/dev/pattern-extent.js
// gpu-with: public_html/assets/apps/partcraft/dev/pattern-points.js
// gpu-with: public_html/assets/apps/partcraft/dev/pattern-skip.js
// gpu-with: public_html/assets/apps/partcraft/dev/pattern-values.js
// gpu-with: public_html/assets/apps/partcraft/dev/picture-params.js
// gpu-with: public_html/assets/apps/partcraft/dev/print-geom.js
// gpu-with: public_html/assets/apps/partcraft/dev/print-layers.js
// gpu-with: public_html/assets/apps/partcraft/dev/print-lists.js
// gpu-with: public_html/assets/apps/partcraft/dev/print-walls.js
// gpu-with: public_html/assets/apps/partcraft/dev/print3d.js
// gpu-with: public_html/assets/apps/partcraft/dev/pulley.js
// gpu-with: public_html/assets/apps/partcraft/dev/qr-encode.js
// gpu-with: public_html/assets/apps/partcraft/dev/qrcode.js
// gpu-with: public_html/assets/apps/partcraft/dev/refimport.js
// gpu-with: public_html/assets/apps/partcraft/dev/refpic-file.js
// gpu-with: public_html/assets/apps/partcraft/dev/refpic.js
// gpu-with: public_html/assets/apps/partcraft/dev/report/pdf-font.js
// gpu-with: public_html/assets/apps/partcraft/dev/resizehole.js
// gpu-with: public_html/assets/apps/partcraft/dev/revolve-end.js
// gpu-with: public_html/assets/apps/partcraft/dev/rib.js
// gpu-with: public_html/assets/apps/partcraft/dev/rivet-nut.js
// gpu-with: public_html/assets/apps/partcraft/dev/scaleface.js
// gpu-with: public_html/assets/apps/partcraft/dev/screw-sizes.js
// gpu-with: public_html/assets/apps/partcraft/dev/script-components.js
// gpu-with: public_html/assets/apps/partcraft/dev/script-feature.js
// gpu-with: public_html/assets/apps/partcraft/dev/seatpad.js
// gpu-with: public_html/assets/apps/partcraft/dev/shape.js
// gpu-with: public_html/assets/apps/partcraft/dev/shapes/parts.js
// gpu-with: public_html/assets/apps/partcraft/dev/shapes/sections.js
// gpu-with: public_html/assets/apps/partcraft/dev/sheet-form.js
// gpu-with: public_html/assets/apps/partcraft/dev/sheet-limits.js
// gpu-with: public_html/assets/apps/partcraft/dev/sheetmetal.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-blend.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-block.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-color.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-curves.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-grid.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-link.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-spline.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-svg.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-text-stencil.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch-text.js
// gpu-with: public_html/assets/apps/partcraft/dev/sketch.js
// gpu-with: public_html/assets/apps/partcraft/dev/slot-frame.js
// gpu-with: public_html/assets/apps/partcraft/dev/slotted.js
// gpu-with: public_html/assets/apps/partcraft/dev/solver.js
// gpu-with: public_html/assets/apps/partcraft/dev/splitface.js
// gpu-with: public_html/assets/apps/partcraft/dev/spring.js
// gpu-with: public_html/assets/apps/partcraft/dev/surface.js
// gpu-with: public_html/assets/apps/partcraft/dev/surfaces.js
// gpu-with: public_html/assets/apps/partcraft/dev/tab-slot.js
// gpu-with: public_html/assets/apps/partcraft/dev/text-font-cff.js
// gpu-with: public_html/assets/apps/partcraft/dev/text-font-file.js
// gpu-with: public_html/assets/apps/partcraft/dev/text-font.js
// gpu-with: public_html/assets/apps/partcraft/dev/thread-sizes.js
// gpu-with: public_html/assets/apps/partcraft/dev/threads.js
// gpu-with: public_html/assets/apps/partcraft/dev/topo-refs.js
// gpu-with: public_html/assets/apps/partcraft/dev/tree-match.js
// gpu-with: public_html/assets/apps/partcraft/dev/tube-profile.js
// gpu-with: public_html/assets/apps/partcraft/dev/vec.js
// gpu-with: public_html/assets/apps/partcraft/dev/viewcube.js
// gpu-with: public_html/assets/apps/partcraft/dev/wall-rule.js
// gpu-with: public_html/assets/apps/partcraft/dev/wallmount.js
// gpu-with: public_html/assets/apps/partcraft/dev/web-page-keep.js
// gpu-with: public_html/assets/apps/partcraft/dev/weldment.js
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const settle = async () => {
    const idle = () => page.waitForFunction(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); return !m._state.busy && !!m._state.result; }, null, { timeout: 60000 });
    await idle(); await page.waitForTimeout(700); await idle();
  };
  // the toolpath of operation i as the panel has it
  const res = (i) => pc(async (i) => {
    const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'), r = m._state.result, id = window.partcraft.part.studies.manufacture.ops[i].id;
    const p = r.paths.find((x) => x.op.id === id), s = r.stock || r.model.stock;
    return { error: p.error || m._state.error || null, warnings: p.warnings, info: p.info, moves: p.moves, gouges: p.sim ? p.sim.gouges : null, rapidCuts: p.sim ? p.sim.rapidCuts : null, seconds: r.time ? r.time.seconds : null, stock: { min: s.min, max: s.max } };
  }, i);
  const setParam = async (k, v) => { await page.fill(`[data-mparam="${k}"]`, String(v)); await page.press(`[data-mparam="${k}"]`, 'Tab'); await settle(); };
  const pick = async (k, v) => { await page.selectOption(`[data-mparam="${k}"]`, v); await settle(); };
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
  const post = async (name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-mpost]')]);
    const f = path.join(h.OUT, name); await dl.saveAs(f); return fs.readFileSync(f, 'utf8');
  };
  const unfocus = () => pc(() => document.activeElement?.blur());
  const openText = async (json, name) => {
    await choose('design');
    await pc(([t, f]) => window.partcraft.openText(t, f), [json, name]);
    await built();
    await choose('manufacture');
  };
  const plate = (w, d) => pc(async ([w, d]) => {
    const u = '/assets/apps/partcraft/dev/', S = await import(u + 'sketch.js'), P = await import(u + 'part.js');
    const part = P.newPart('Plate');
    const add = (sk, plane, op, end) => { const f = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: f.id, op, end, depth: 10 }); };
    const s1 = S.newSketch(); S.addRect(s1, [0, 0], [w, d]);
    const e1 = add(s1, { kind: 'base', name: 'top' }, 'add', 'blind');
    const s2 = S.newSketch(); for (const x of [w / 6, w / 2, (5 * w) / 6]) for (const y of [d / 6, d / 2, (5 * d) / 6]) S.addCircle(s2, [x, y], 3);
    add(s2, { kind: 'face', feature: e1.id, face: 'end' }, 'cut', 'through');
    return JSON.stringify(part);
  }, [w, d]);
  const along = (moves) => { const f = moves.filter((m) => m.k === 'feed'); let x = 0, y = 0; for (let i = 1; i < f.length; i++) { x += Math.abs(f[i].p[0] - f[i - 1].p[0]); y += Math.abs(f[i].p[1] - f[i - 1].p[1]); } return x > y ? 'x' : 'y'; };

  await pc(() => window.partcraft.exactReady?.());
  await openText(await plate(120, 60), 'Plate.partcraft.json');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');

  console.log('\n== 1. Face along the long side');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  await settle();
  let r = await res(0);
  const movesX = JSON.stringify(r.moves), secX = r.seconds;
  ok(!r.error && along(r.moves) === 'x' && !('oneWay' in (await study()).ops[0].params), 'a new Face runs along X and writes no new field');
  await pick('direction', 'long');
  r = await res(0);
  let label = await text('[data-mparam="direction"] option:checked');
  ok(label === 'Along the long side (X)' && along(r.moves) === 'x', 'long on 120 x 60: ' + label);

  console.log('\n== 2. one way');
  await page.check('[data-mparam="oneWay"]');
  await settle();
  r = await res(0);
  const passes = []; let across = 0;
  for (let i = 1; i < r.moves.length; i++) {
    const a = r.moves[i - 1].p, b = r.moves[i].p;
    if (r.moves[i].k === 'feed' && Math.abs(a[2] - b[2]) < 1e-9) { if (Math.abs(a[1] - b[1]) > 1e-9) across++; else passes.push(Math.sign(b[0] - a[0])); }
  }
  ok(passes.length === r.info.rows * r.info.levels && passes.every((s) => s === 1) && !across, `${passes.length} passes all toward +X, no feed across at depth`);
  ok(r.seconds > secX, `the time is longer: ${r.seconds?.toFixed(1)} s against ${secX?.toFixed(1)} s`);
  ok(r.gouges === 0 && r.rapidCuts === 0 && !r.warnings.length, `check clean: gouges ${r.gouges}, rapid cuts ${r.rapidCuts}, warnings ${r.warnings.join(' | ')}`);
  ok(/longer/.test(await text('[data-monewaynote]')), 'the note says it takes longer');
  await shot('mw1013-oneway');
  const gOne = await post('oneway.nc');
  const g0 = gOne.split('\n').filter((l) => /\bG0?0\b/.test(l)).length;
  ok(g0 >= 2 * passes.length - 1, `the posted program lifts and goes back between passes (${g0} G0 lines for ${passes.length} passes)`);
  await unfocus(); await page.keyboard.press('Control+z'); await settle();
  ok(!('oneWay' in (await study()).ops[0].params), 'undo takes One way off');
  await unfocus(); await page.keyboard.press('Control+y'); await settle();
  ok((await study()).ops[0].params.oneWay === true, 'redo puts it back');
  const saved = JSON.stringify(await pc(() => window.partcraft.part));
  await openText(saved, 'Plate.partcraft.json');
  await page.click('[data-mtab="ops"]'); await page.click('[data-mop]'); await settle();
  ok(await page.isChecked('[data-mparam="oneWay"]') && (await page.inputValue('[data-mparam="direction"]')) === 'long', 'reopened: long and One way kept');
  await page.uncheck('[data-mparam="oneWay"]'); await settle();
  await pick('direction', 'x');
  ok(JSON.stringify((await res(0)).moves) === movesX && !('oneWay' in (await study()).ops[0].params), 'One way off and Along X: the path is the first one again');

  console.log('\n== 1b. a 60 x 120 plate');
  const tall = JSON.parse(await plate(60, 120));
  tall.studies = JSON.parse(saved).studies;
  await openText(JSON.stringify(tall), 'Tall.partcraft.json');
  await page.click('[data-mtab="ops"]'); await page.click('[data-mop]'); await settle();
  r = await res(0);
  label = await text('[data-mparam="direction"] option:checked');
  ok(along(r.moves) === 'y' && label === 'Along the long side (Y)', 'long on 60 x 120: ' + label);

  console.log('\n== 4. Drill: hole order');
  // a 10 mm 90° spot drill and a flat end mill in the part's tools
  const base = JSON.parse(await plate(120, 60));
  base.studies = JSON.parse(saved).studies;
  base.studies.manufacture.ops = [];
  base.studies.manufacture.tools.push({ id: 'spot10', number: 90, kind: 'drill', d: 10, flutes: 2, fluteLen: 30, cornerR: 0, angle: 90, tipD: 0, material: 'carbide', name: 'Spot 10' });
  await openText(JSON.stringify(base), 'Plate.partcraft.json');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(300);
  // click four rims in an order of our own
  const rims = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const rect = view.canvas.getBoundingClientRect(), out = [];
    rg.faces.forEach((f) => {
      if (f.type !== 'cylinder') return;
      const ax = f.axis.o, zs = rg.stats.bbox;
      for (let a = 0; a < 360; a += 20) {
        const w = [ax[0] + f.r * Math.cos(a * Math.PI / 180), zs.max[1], ax[2] + f.r * Math.sin(a * Math.PI / 180)];
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(x, y);
        if (hit && hit.kind === 'edge' && hit.edge >= 0 && rg.edges[hit.edge].faces.includes(f.name)) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  });
  ok(rims.length === 9, `nine hole rims found on screen (${rims.length})`);
  const clicks = [rims[4], rims[0], rims[8], rims[2]].filter(Boolean);
  for (const p of clicks) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(120); }
  await page.keyboard.press('Escape');
  await page.selectOption('.pc-props select:has(option[value="spot10"])', 'spot10');
  await settle();
  const holesOf = (r) => (r.moves.find((m) => m.k === 'cycle')?.holes || []);
  const names = (await study()).ops[0].geo.faces.map((f) => f.name);
  await pick('order', 'picked');
  r = await res(0);
  ok(names.join() === clicks.map((c) => c.name).join() && holesOf(r).length === 4 && !r.info.noPickOrder, `four holes clicked in the order ${names.join(' ')}`);
  const pickedOrder = holesOf(r).map((q) => q.at.map((v) => Math.round(v)).join(',')).join(' ');
  await pick('order', 'near');
  const nearOrder = holesOf(await res(0)).map((q) => q.at.map((v) => Math.round(v)).join(',')).join(' ');
  ok(pickedOrder !== nearOrder && !('order' in (await study()).ops[0].params), `As picked ${pickedOrder} is not the shortest ${nearOrder}; Shortest writes no field`);
  // every hole of one diameter: all nine
  await page.click('[data-mpick]'); await page.waitForTimeout(100);
  const again = await pc(() => window.partcraft.part.studies.manufacture.ops[0].geo.faces.length);
  for (const p of clicks) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(120); }
  await page.keyboard.press('Escape');
  ok(again === 4 && (await study()).ops[0].geo.faces.length === 0, 'the picks taken off again');
  await setParam('diameter', 6);
  const at = (r) => holesOf(r).map((q) => [Math.round(q.at[0] - r.stock.min[0]), Math.round(q.at[1] - r.stock.min[1])]);
  const travels = {};
  for (const how of ['near', 'x', 'y', 'picked']) {
    await pick('order', how);
    r = await res(0);
    travels[how] = await text('[data-mtravel]');
    const p = at(r);
    ok(p.length === 9 && /^Travel between holes: \d+ mm$/.test(travels[how]), `${how}: ${travels[how]} ${p.map((q) => q.join('/')).join(' ')}`);
    if (how === 'x' || how === 'y') {
      const u = how === 'x' ? 0 : 1, rows = [p.slice(0, 3), p.slice(3, 6), p.slice(6, 9)];
      ok(rows.every((row, i) => new Set(row.map((q) => q[1 - u])).size === 1 && Math.sign(row[1][u] - row[0][u]) === (i % 2 ? -1 : 1) && Math.sign(row[2][u] - row[1][u]) === (i % 2 ? -1 : 1)), `rows along ${how.toUpperCase()}: one row, then the next the other way`);
      await shot('mw1013-rows-' + how);
    }
    if (how === 'picked') ok(/no picked order/.test(await text('[data-mnopickorder]')), 'by diameter there is no picked order, and the panel says so');
  }
  ok(travels.x !== travels.y, 'the travel line changes with the choice');
  await pick('order', 'x');

  console.log('\n== 5. chamfer diameter');
  await setParam('chamferDia', 6);
  r = await res(0);
  ok(!r.error && holesOf(r).every((q) => Math.abs(q.top - q.z - 3) < 1e-6) && r.moves.find((m) => m.k === 'cycle').kind === 'drill', 'every hole 3.0 mm below its top, a plain cycle');
  ok((await text('[data-mchamdepth]')) === '3 mm deep with this tool', 'the panel: ' + (await text('[data-mchamdepth]')));
  ok(!r.warnings.some((w) => /tool/.test(w)) && r.rapidCuts === 0 && r.gouges === 0, `no size warning, gouges ${r.gouges}, rapid cuts ${r.rapidCuts} ${r.warnings.join(' | ')}`);
  await tool('manufacture-simulate'); await settle();
  await shot('mw1013-chamfer-sim');
  const g = await post('spot.nc');
  ok(/G8[12]\b/.test(g) && !/G83|G73/.test(g), 'posted as G81 / G82');
  const sheetOk = await pc(async () => {
    const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'), S = await import('/assets/apps/partcraft/dev/cam-setup-sheet.js');
    const d = S.sheetData(window.partcraft.part.studies.manufacture, m._state.result, { partName: 'p' });
    return S.sheetHtml(d);
  });
  ok(sheetOk.includes('Hole order: Rows along X') && sheetOk.includes('Chamfer 6 mm at the rim'), 'the setup sheet names the order and the chamfer');
  await unfocus(); await page.keyboard.press('Control+z'); await settle();
  ok(!('chamferDia' in (await study()).ops[0].params), 'undo takes the chamfer off');
  await unfocus(); await page.keyboard.press('Control+y'); await settle();
  ok((await study()).ops[0].params.chamferDia === 6, 'redo puts it back');
  const s2 = JSON.stringify(await pc(() => window.partcraft.part));
  await openText(s2, 'Plate.partcraft.json');
  await page.click('[data-mtab="ops"]'); await page.click('[data-mop]'); await settle();
  ok((await page.inputValue('[data-mparam="order"]')) === 'x' && (await page.inputValue('[data-mparam="chamferDia"]')) === '6', 'reopened: order and chamfer kept');
  await setParam('chamferDia', 12);
  r = await res(0);
  ok(/12 mm chamfer is wider than the 10 mm tool/.test(r.error || ''), '12 is refused: ' + r.error);
  await setParam('chamferDia', 6);
  // a flat-ended tool
  const flat = (await study()).tools.find((t) => t.kind === 'flat');
  await page.selectOption('.pc-props select:has(option[value="spot10"])', flat.id); await settle();
  r = await res(0);
  ok(!r.error && r.warnings.some((w) => /no point/.test(w)) && /no point/.test(await text('[data-mchamflat]')) && r.info.chamferDepth === undefined, 'a flat end mill: the note, drilled as before');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
