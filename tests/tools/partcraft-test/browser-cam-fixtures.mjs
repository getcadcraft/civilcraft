#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-fixtures.mjs — vises, clamps and blocks (0.16 MW.993) at /lab/partcraft by clicks: a 60 x 40 x 20 block, a vise
 * around the stock, the contour's warning and red moves, a clamp under facing, the post hold, the library on a second part and
 * after a reload, save and reopen, undo and redo, the setup sheet in mm and inches, a pattern of four, and a turning setup.
 *   tools/gpu-remote/run.sh --session mw993 --lab -- tools/partcraft-test/browser-cam-fixtures.mjs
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

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const refused = [];
  page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const fixtures = async () => (await study()).setup.fixtures || [];
  const waitResult = async () => {
    const was = await page.evaluate(() => document.querySelector('[data-mtab][aria-pressed="true"], [data-mtab][aria-selected="true"]')?.dataset.mtab || 'ops');
    await page.waitForTimeout(600);
    await tab('ops');
    await page.waitForFunction(() => { const b = document.querySelector('[data-mprogram]'); return !!document.querySelector('[data-mgouges]') && !/Generating/.test(b?.textContent || ''); }, null, { timeout: 90000 });
    await page.waitForTimeout(200);
    if (was !== 'ops') await tab(was);
  };
  const tab = async (name) => { await page.click(`[data-mtab="${name}"]`); };
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(150); };
  const opText = () => page.evaluate(() => [...document.querySelectorAll('.pc-msg.is-warn, [data-mfixstate]')].map((e) => e.textContent).join(' | '));
  const state = () => page.evaluate(() => document.querySelector('[data-mfixstate]')?.dataset.mfixstate || '');
  const selectOp = async (i) => { await tab('ops'); await page.locator('[data-mop]').nth(i).click(); await page.waitForTimeout(200); };
  const marks = () => pc(() => ({ n: Number(window.partcraft.view.canvas.dataset.fixtures || 0), red: Number(window.partcraft.view.canvas.dataset.fixtureHits || 0), drawn: !!window.partcraft.view.overlays.get('manufacture-fixtures') }));
  const simulate = async () => { await tool('manufacture-simulate'); await waitResult(); };
  const unfocus = () => pc(() => document.activeElement?.blur());

  const make = (name) => {
    const part = P.newPart(name);
    const s = S.newSketch(); S.addRect(s, [0, 0], [60, 40]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 20 });
    return part;
  };
  const openPart = async (json, file) => {
    await choose('design');
    await pc(([t, f]) => window.partcraft.openText(t, f), [json, file]);
    await built();
    await choose('manufacture');
  };

  await pc(() => { localStorage.removeItem('partcraft.fixtures'); });
  await pc(() => window.partcraft.exactReady());
  await openPart(JSON.stringify(make('Block')), 'Block.partcraft.json');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);

  console.log('\n== 1. a vise around the stock');
  await tab('setup');
  await page.click('[data-mfixaround]');
  await page.waitForSelector('[data-mfixrow]');
  let list = await fixtures();
  await page.waitForFunction(() => window.partcraft.view.canvas.dataset.fixtures === '1', null, { timeout: 30000 });
  ok(list.length === 1 && list[0].kind === 'vise' && list[0].opening === 44, 'a vise, opened to the stock width 44: ' + JSON.stringify(list));
  let m = await marks();
  ok(m.n === 1 && m.drawn, 'drawn: ' + JSON.stringify(m));
  await shot('fix-vise');
  await tab('ops');
  await tool('manufacture-contour');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 1);
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(400);
  // the block's top face, clicked beside the jaws' reach (the jaws end below it)
  const pt = await pc(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen, rect = view.canvas.getBoundingClientRect();
    for (let i = 0; i < rg.faces.length; i++) {
      const f = rg.faces[i];
      if (f.type !== 'plane' || !(f.n[1] > 0.9)) continue;
      for (const [x, z] of [[30, -20], [20, -15], [40, -25], [30, 20], [20, 15]]) {
        const v = new THREE.Vector3(x, 20, z).project(view.camera), px = rect.left + (v.x + 1) / 2 * rect.width, py = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(px, py, { edges: false });
        if (hit && hit.kind === 'face' && hit.face === i) return { x: px, y: py };
      }
    }
    return null;
  });
  ok(!!pt, 'the top face is found on screen');
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[0]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  await set('[data-mparam="bottom"]', -21);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await simulate();
  await selectOp(0);
  let warn = await opText();
  ok((await state()) === 'hit' && /runs into Vise: at X /.test(warn), 'the contour warns, naming the vise and the place: ' + warn);
  m = await marks();
  ok(m.red > 0, 'the moves are red in the view (' + m.red + ' pieces)');
  await shot('fix-contour-hit');
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin-canvas]');
  await page.waitForTimeout(600);
  const win = await pc(() => { const c = document.querySelector('[data-msimwin-canvas]'); return { n: c.dataset.fixtures, red: Number(c.dataset.fixtureHits) }; });
  ok(win.n === '1' && win.red > 0, 'the simulation window draws the vise and the red moves: ' + JSON.stringify(win));
  await shot('fix-simwin');
  await page.click('[data-msimwin-close]');
  await set('[data-mparam="bottom"]', -6);
  await simulate();
  await selectOp(0);
  ok((await state()) === 'clear' && !/runs into/.test(await opText()) && (await marks()).red === 0, 'cut above the jaw top: clear (' + (await opText()) + ')');
  await set('[data-mparam="bottom"]', -21);
  await waitResult();

  console.log('\n== 2. a step clamp on the stock, facing');
  await tab('setup');
  await page.click('[data-mfixadd="clamp"]');
  await page.waitForSelector('[data-mfixkind="clamp"]');
  await tab('ops');
  await tool('manufacture-face');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  await simulate();
  await selectOp(1);
  warn = await opText();
  ok(/runs into Step clamp/.test(warn), 'facing names the clamp: ' + warn);
  // a second facing: the fast move from the end of the first back to its start crosses the clamp below its bolt top
  await tool('manufacture-face');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 3);
  await simulate();
  await selectOp(2);
  warn = await opText();
  ok(/runs into Step clamp.*A fast move runs into it too/.test(warn), 'and the fast move across it is reported: ' + warn);
  await tab('setup');
  const xField = '[data-mfixkind="clamp"] [data-mfix="x"]';
  const x0 = await page.inputValue(xField);
  await set(xField, 400);
  await waitResult();
  await selectOp(1);
  ok(!/runs into Step clamp/.test(await opText()), 'the clamp moved away: the finding is gone once recalculated');
  await tab('setup');
  await set(xField, x0);
  await waitResult();

  console.log('\n== 3. posting is held');
  await tool('manufacture-post');
  await page.waitForSelector('[data-mhold]');
  const held = await page.evaluate(() => [...document.querySelectorAll('[data-mholdfinding="fixture"]')].map((e) => e.textContent));
  ok(held.length === 3 && held.some((t) => /Vise/.test(t)) && held.some((t) => /Step clamp/.test(t)), 'the list has the fixture findings: ' + JSON.stringify(held));
  await shot('fix-held');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Post anyway' }).click()]);
  const gcode = fs.readFileSync(await dl.path(), 'utf8');
  ok(/posted with \d+ open findings? of the check/.test(gcode), 'Post anyway writes the file with the note line');
  await tab('setup');
  await page.click('[data-mholdpost]');
  await waitResult();
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), tool('manufacture-post')]);
  ok(!!dl2 && !(await page.$('[data-mhold]')), 'with the hold switched off it posts at once');
  await page.click('[data-mholdpost]');
  await waitResult();

  console.log('\n== 5. undo and redo');
  const snap = async () => JSON.stringify((await fixtures()).map((f) => [f.kind, f.name, f.jawW ?? f.l]));
  await tab('setup');
  await page.click('[data-mfixadd="block"]');
  await page.waitForSelector('[data-mfixkind="block"]');
  const s1 = await snap();
  await set('[data-mfixkind="block"] [data-mfix="l"]', 55);
  const s2 = await snap();
  await page.click('[data-mfixkind="block"] [data-mfixremove]');
  await page.waitForTimeout(200);
  const s3 = await snap();
  const step = async (key) => { await unfocus(); await page.keyboard.press(key); await page.waitForTimeout(500); return snap(); };
  ok((await step('Control+z')) === s2, 'undo brings the block back');
  ok((await step('Control+z')) === s1, 'undo takes back the edit');
  const s0 = await step('Control+z');
  ok(JSON.parse(s0).length === 2, 'undo takes back the add');
  ok((await step('Control+y')) === s1 && (await step('Control+y')) === s2 && (await step('Control+y')) === s3, 'redo steps forward one at a time');
  await waitResult();

  console.log('\n== 4. the library, a second part, reload, reopen');
  await tab('setup');
  await set('[data-mfixkind="vise"] [data-mfix="name"]', 'Shop vise');
  await set('[data-mfixkind="vise"] [data-mfix="jawW"]', 120);
  await page.click('[data-mfixkind="vise"] [data-mfixsave]');
  await page.waitForTimeout(300);
  await waitResult();
  const vise = (await fixtures()).find((f) => f.kind === 'vise');
  const json = await pc(() => JSON.stringify(window.partcraft.part));
  await openPart(JSON.stringify(make('Second')), 'Second.partcraft.json');
  ok((await pc(() => window.partcraft.part.studies?.manufacture || null)) === null && (await marks()).n === 0, 'a part without a setup opens unchanged');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  ok(!('fixtures' in (await study()).setup), 'and a new setup has no fixtures field');
  await tab('setup');
  await page.selectOption('[data-mfixlib]', 'Shop vise');
  await page.click('[data-mfixfromlib]');
  await page.waitForSelector('[data-mfixrow]');
  const got = (await fixtures())[0];
  ok(['jawW', 'jawH', 'jawT', 'opening', 'base'].every((k) => got[k] === vise[k]) && got.name === 'Shop vise', 'the saved vise lands with the same sizes: ' + JSON.stringify(got));
  await page.reload();
  await page.waitForFunction(() => !!window.partcraft);
  await pc(() => window.partcraft.exactReady());
  await openPart(json, 'Block2.partcraft.json');
  await tab('setup');
  ok((await page.$$eval('[data-mfixlib] option', (o) => o.map((x) => x.value))).includes('Shop vise'), 'after a reload the library still offers Shop vise');
  ok(JSON.stringify(await fixtures()) === JSON.stringify(JSON.parse(json).studies.manufacture.setup.fixtures), 'the reopened part keeps its fixtures');
  await simulate();
  await selectOp(1);
  ok(/runs into Step clamp/.test(await opText()) && (await marks()).n === 2, 'and its findings');

  console.log('\n== 5. the setup sheet, mm and inches');
  const sheet = async () => {
    const [pop] = await Promise.all([page.waitForEvent('popup'), tool('manufacture-sheet')]);
    await pop.waitForSelector('table[data-s="fixtures"]');
    const rows = await pop.$$eval('table[data-s="fixtures"] tbody tr', (r) => r.map((x) => x.textContent));
    await pop.close();
    return rows;
  };
  let rows = await sheet();
  ok(rows.length === 2 && /Shop vise/.test(rows[0]) && /Jaw width 120/.test(rows[0]) && /Step clamp/.test(rows[1]), 'the sheet lists them: ' + JSON.stringify(rows));
  const inches = { ...JSON.parse(json), sizeUnits: { unit: 'in' } };
  await openPart(JSON.stringify(inches), 'Inch.partcraft.json');
  await tab('setup');
  const shown = await page.inputValue('[data-mfixkind="vise"] [data-mfix="jawW"]');
  ok(Math.abs(Number(shown) - 120 / 25.4) < 1e-3, 'in inches the jaw width shows ' + shown);
  await set('[data-mfixkind="vise"] [data-mfix="jawW"]', 5);
  ok(Math.abs((await fixtures())[0].jawW - 127) < 1e-9, '5 typed is 127 mm');
  await simulate();
  rows = await sheet();
  ok(/Jaw width 5/.test(rows[0]), 'the sheet in inches: ' + rows[0]);

  console.log('\n== 6. a pattern of four places');
  await openPart(json, 'Pattern.partcraft.json');
  await tab('setup');
  await page.selectOption('[data-mpattern="kind"]', 'grid');
  await page.waitForSelector('[data-mpattern="ny"]');
  await set('[data-mpattern="ny"]', 2);
  await waitResult();
  await page.waitForSelector('[data-mplacecount="4/4"]');
  m = await marks();
  ok(m.n === 2, 'four places, still one vise and one clamp: ' + JSON.stringify(m));
  await tool('manufacture-post');
  await page.waitForSelector('[data-mhold]');
  const four = await page.evaluate(() => [...document.querySelectorAll('[data-mholdfinding="fixture"]')].map((e) => e.textContent));
  ok(four.length === 3, 'one fixture finding per operation: ' + JSON.stringify(four));
  await page.getByRole('button', { name: 'Cancel' }).click();
  await shot('fix-pattern');

  console.log('\n== 7. turning');
  await openPart(json, 'Turning.partcraft.json');
  await tab('ops');
  await page.click('.pc-tools [data-cmd="manufacture-more"]');
  await page.click('[data-madd="turnface"]');
  await waitResult();
  await tab('setup');
  ok(!!(await page.$('[data-mfixunchecked="turn"]')) && /not checked/.test(await page.textContent('[data-mfixunchecked]')), 'the group says fixtures are not checked');
  ok((await marks()).red === 0 && (await marks()).n === 2, 'drawn, no red moves');
  await tool('manufacture-post');
  await page.waitForTimeout(800);
  ok((await page.$$('[data-mholdfinding="fixture"]')).length === 0, 'and no fixture finding');
  if (await page.$('[data-mhold]')) await page.getByRole('button', { name: 'Cancel' }).click();

  await pc(() => { localStorage.removeItem('partcraft.fixtures'); });
  await choose('design');
  const limited = refused.filter((x) => /^429 \/api\/(library\/connect-auto|account\/library-session)$/.test(x));
  const other = h.problems.filter((x) => !(limited.length && /status of 429/.test(x)));
  if (refused.length) console.log('  note refused requests: ' + refused.join(', '));
  ok(other.length === 0, 'no console errors' + (other.length ? ':\n    ' + other.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
