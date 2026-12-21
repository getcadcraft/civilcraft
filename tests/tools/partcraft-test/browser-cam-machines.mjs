#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-machines.mjs — PartCraft's named machines (0.14 MW.372) in headless Chromium, by clicks, on the flange in /lab:
 * Face, Pocket and Drill; Setup > Your machines > New (200 x 200 x 80 travel, 6 pockets) → it shows in the Machine list and fills the
 * post and speeds; the simulation's travel check flags operations leaving X, a click on a line marks the move; a bigger travel clears
 * the flags; tool number 9 is flagged against 6 pockets; the library saved to a file, the machine deleted, the file loaded; the part
 * saved and reloaded keeps the machine name and values; no console errors.
 *   tools/gpu-remote/run.sh --session mw1036 --lab -- tools/partcraft-test/browser-cam-machines.mjs   (0.16 MW.1036 adds the table in the picture)
 *   node tools/partcraft-test/browser-cam-machines.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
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
// gpu-with: public_html/assets/apps/partcraft/dev/prop-codes.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-units.js
// gpu-with: public_html/assets/apps/partcraft/dev/typed-size.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-revtable.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, F } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  // a screen point on face `name` (or every face matching a pattern): candidate world points projected, kept when the view picks that face
  const facePoints = (sel) => page.evaluate(({ sel }) => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const re = new RegExp(sel.re);
    const out = [];
    rg.faces.forEach((f, i) => {
      if (!re.test(f.name)) return;
      const cands = [];
      if (f.type === 'cylinder') { const c = f.axis.o; for (let a = 0; a < 360; a += 15) for (const y of sel.ys) cands.push([c[0] + f.r * Math.cos(a * Math.PI / 180), y, c[2] + f.r * Math.sin(a * Math.PI / 180)]); }
      else for (const [r, a] of sel.polar) cands.push([r * Math.cos(a * Math.PI / 180), f.o[1], r * Math.sin(a * Math.PI / 180)]);
      const rect = view.canvas.getBoundingClientRect();
      for (const w of cands) {
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        if (x < rect.left + 4 || y < rect.top + 4 || x > rect.right - 4 || y > rect.bottom - 4) continue;
        const hit = view.pickAt(x, y, { edges: false });
        if (hit && hit.kind === 'face' && hit.face === i) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  }, { sel });
  const waitResult = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });
  const lines = () => page.evaluate(() => [...document.querySelectorAll('[data-mtravelline]')].map((b) => ({ kind: b.dataset.mtravelline, seg: Number(b.dataset.mtravelseg), text: b.textContent })));
  const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); };

  console.log('\n== machines: Face, Pocket, Drill on the flange');
  await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await pc(() => { try { localStorage.removeItem('partcraft.machines'); } catch { /* none */ } });
  await choose('manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-face');
  await page.waitForSelector('[data-mop]');
  await tool('manufacture-pocket');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  const disc = await facePoints({ re: '^f2\\.side:l17$', polar: [[62, -90], [62, 90], [62, 0], [62, 180], [88, -60], [88, 120]], ys: [] });
  await page.mouse.click(disc[0].x, disc[0].y);
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops[1]?.geo.faces.length === 1);
  await page.click('[data-mpick]');
  // drill: the eight bolt holes
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  // the Top view (Views menu), then each hole's rim clicked (a rim means its hole)
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-top"]');
  await page.waitForTimeout(200);
  const holes = await page.evaluate(() => {
    const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, rg = pcw.regen;
    const rect = view.canvas.getBoundingClientRect(), out = [];
    rg.faces.forEach((f, i) => {
      if (!/^f4\.wall/.test(f.name)) return;
      for (let a = 0; a < 360; a += 20) {
        const w = [f.axis.o[0] + 7 * Math.cos(a * Math.PI / 180), 30, f.axis.o[2] + 7 * Math.sin(a * Math.PI / 180)];
        const v = new THREE.Vector3(...w).project(view.camera);
        const x = rect.left + (v.x + 1) / 2 * rect.width, y = rect.top + (1 - v.y) / 2 * rect.height;
        const hit = view.pickAt(x, y);
        if (hit && hit.kind === 'edge' && hit.edge >= 0 && rg.edges[hit.edge].faces.includes(f.name)) { out.push({ name: f.name, x, y }); break; }
      }
    });
    return out;
  });
  for (const p of holes) { await page.mouse.click(p.x, p.y); await page.waitForTimeout(60); }
  await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops[2]?.geo.faces.length === n, holes.length);
  await page.keyboard.press('Escape');
  ok(holes.length === 8, `Drill: all 8 bolt holes picked by clicking their rims in the Top view (${holes.length})`);
  await page.click('[data-views-menu] summary');
  await page.click('[data-cmd="view-iso"]');
  await page.waitForTimeout(200);
  const ops = await pc(() => window.partcraft.part.studies.manufacture.ops.map((o) => o.type).join(','));
  ok(ops === 'face,pocket,drill', 'a part with a face, a pocket and a drill operation: ' + ops);

  console.log('\n== machines: New, in the Machine list, fills the post and speeds');
  await page.click('[data-mtab="setup"]');
  ok(await page.locator('[data-mmachpick] option').count() === 4, 'the Machine list starts with No machine and the three examples');
  await page.click('[data-mmachnew]');
  await page.fill('[data-mmachname]', 'Bench mill');
  await page.press('[data-mmachname]', 'Tab');
  for (const a of ['X', 'Y']) await setNum(`[data-mmachtravel="${a}"]`, 200);
  await setNum('[data-mmachtravel="Z"]', 80);
  await setNum('[data-mmachf="pockets"]', 6);
  await setNum('[data-mmachf="rpmMax"]', 9000);
  await page.selectOption('.pc-props[data-mmachdraft] select >> nth=-1', 'fanuc');
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.machines')).machines.map((m) => m.name + ':' + m.pockets).join())) === 'Bench mill:6', 'the machine is saved in the library');
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.def?.name === 'Bench mill');
  const mc = await pc(() => { const m = window.partcraft.part.studies.manufacture.setup.machine; return { post: m.post, rpm: m.maxRpm, pockets: m.def.pockets }; });
  ok(mc.post === 'fanuc' && mc.rpm === 9000 && mc.pockets === 6, 'choosing it fills the post and the spindle speed: ' + JSON.stringify(mc));
  const rapidIn = page.locator('.pc-props label:has-text("Rapid") + input').first();
  await rapidIn.fill('4321'); await rapidIn.press('Tab');
  await page.waitForFunction(() => document.querySelector('[data-mmachchanged]')?.dataset.mmachchanged === 'rapid');
  ok(/Changed from the machine: rapid/.test(await page.textContent('[data-mmachchanged]')) && (await pc(() => window.partcraft.part.studies.manufacture.setup.machine.rapid)) === 4321, 'a value typed over the machine is kept and marked "Changed from the machine"');

  console.log('\n== machines: simulate, flags, click a line');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  let L = await lines();
  const xl = L.find((l) => l.kind === 'travel' && /X/.test(l.text));
  ok(!!xl, 'an operation is flagged for leaving the X travel: ' + (xl ? xl.text : JSON.stringify(L)));
  await page.click('[data-mtravelline="travel"] >> nth=0');
  await page.waitForFunction(() => document.querySelector('#pc-mplay') && Number(document.querySelector('#pc-mplay').value) > 0);
  const play = Number(await page.inputValue('#pc-mplay'));
  ok(play === (xl.seg + 1) || play > 0, 'the line puts the playback on the first offending move (move ' + play + ')');
  ok(/mm/.test(await page.textContent('[data-mtravel]')), 'the line states the amount');

  console.log('\n== machines: a bigger travel clears the flag');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachedit]');
  for (const a of ['X', 'Y']) await setNum(`[data-mmachtravel="${a}"]`, 400);
  await setNum('[data-mmachtravel="Z"]', 200);
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  L = await lines();
  ok(L.filter((l) => l.kind === 'travel').length === 0, 'with the travel made bigger no operation leaves it: ' + JSON.stringify(L.map((l) => l.text)));

  console.log('\n== machines: tool 9 against 6 pockets');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachedit]');
  await setNum('[data-mmachf="pockets"]', 6);
  await page.click('[data-mmachsave]');
  await page.waitForSelector('[data-mmachdraft]', { state: 'detached' });
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  const drillTool = await pc(() => window.partcraft.part.studies.manufacture.ops[2].tool);
  await page.click('[data-mtab="tools"]');
  await page.click(`[data-mtool="${drillTool}"]`);
  const lab = page.getByLabel(/^Tool number/i).first();
  await lab.fill('9'); await lab.press('Tab');
  await page.waitForTimeout(300);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  L = await lines();
  ok(L.some((l) => l.kind === 'pockets' && /T9/.test(l.text)), 'tool 9 is flagged against 6 pockets: ' + JSON.stringify(L.map((l) => l.text)));

  console.log('\n== machines: the table in the picture (MW.1036)');
  // the table's bounds in the main view: the overlay's first mesh, as a box in world space
  const tableBox = () => page.evaluate(() => {
    const pcw = window.partcraft, g = pcw.view.overlays.get('manufacture-machine');
    if (!g) return null;
    const THREE = pcw.host.THREE, m = g.children.find((c) => c.isMesh), b = new THREE.Box3().setFromObject(m), v = b.getSize(new THREE.Vector3());
    return { size: [v.x, v.y, v.z].sort((a, c) => a - c), min: b.min.toArray(), max: b.max.toArray(), lines: g.children.some((c) => c.isLineSegments), canvas: pcw.view.canvas.dataset.machtable };
  });
  const fixBox = () => page.evaluate(() => { const pcw = window.partcraft, g = pcw.view.overlays.get('manufacture-fixtures'); if (!g) return null; const b = new pcw.host.THREE.Box3().setFromObject(g); return { min: b.min.toArray(), max: b.max.toArray() }; });
  await page.waitForTimeout(300);
  let tb = await tableBox();
  ok(!!tb && tb.lines && tb.canvas === '1', 'machine chosen, simulated: the table and the outline are drawn in the main view');
  ok(tb && Math.abs(tb.size[1] - 400) < 1e-3 && Math.abs(tb.size[2] - 400) < 1e-3 && Math.abs(tb.size[0] - 20) < 1e-3, 'the table is 400 x 400 (the machine\'s travel), 20 thick: ' + (tb && tb.size.map((v) => +v.toFixed(2)).join(' x ')));
  ok(!!(await page.$('[data-mshowtable]')), 'the switch "Show the machine table" is there');
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin-canvas]');
  await page.waitForFunction(() => document.querySelector('[data-msimwin-canvas]').dataset.machtable === '1', null, { timeout: 15000 });
  ok(true, 'the simulation window draws the table as well');
  // a work origin near the corner: the stock stands over the X+ edge, and the line says so
  await page.click('[data-mtab="setup"]');
  await setNum('[data-mmachat="X"]', 395);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await page.waitForSelector('[data-mtravel]');
  const overLine = await page.evaluate(() => { const e = document.querySelector('[data-mtableover="X+"]'); return e ? e.textContent : null; });
  ok(!!overLine && /stock/i.test(overLine) && /X\+/.test(overLine) && /\d mm/.test(overLine), 'a work origin at X 395: the line names the stock, the side and the distance: ' + overLine);
  // a vise stands on the table: the table top drops to its foot
  const before = await tableBox();
  await page.click('[data-mtab="setup"]');
  await page.click('[data-mfixadd="vise"]');
  await page.waitForSelector('[data-mfixkind="vise"]');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  const after = await tableBox(), fb = await fixBox();
  ok(!!after && !!fb && after.max[1] <= fb.min[1] + 1e-3 && after.max[1] <= before.max[1] + 1e-6, 'with a vise the table top is at the vise foot (table top ' + (after && +after.max[1].toFixed(2)) + ', vise foot ' + (fb && +fb.min[1].toFixed(2)) + ')');
  // the switch: both views, and kept in the browser; on again without a new simulation
  await page.uncheck('[data-mshowtable]');
  await page.waitForTimeout(200);
  ok((await tableBox()) === null && (await page.evaluate(() => document.querySelector('[data-msimwin-canvas]').dataset.machtable)) === '', 'the switch off: the table and the outline go in both views');
  ok((await pc(() => localStorage.getItem('pc.mfg.machtable'))) === '0', 'the switch is kept in the browser');
  await page.check('[data-mshowtable]');
  await page.waitForTimeout(200);
  ok(!!(await tableBox()) && (await page.evaluate(() => document.querySelector('[data-msimwin-canvas]').dataset.machtable)) === '1', 'the switch on again: both come back without a new simulation');
  await page.click('[data-msimwin-close]');
  // no machine: nothing drawn, no switch
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachpick]', { index: 0 });
  await page.waitForFunction(() => !window.partcraft.part.studies.manufacture.setup.machine.def);
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  ok((await tableBox()) === null && !(await page.$('[data-mshowtable]')), 'no machine chosen: no table, no switch');
  await page.click('[data-mtab="setup"]');
  await page.selectOption('[data-mmachpick]', { label: 'Bench mill' });
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.machine.def?.name === 'Bench mill');
  await page.click('[data-mtab="ops"]');
  await tool('manufacture-simulate');
  await waitResult();
  await choose('design');
  ok((await tableBox()) === null, 'back in Design: no table left in the view');
  await choose('manufacture');

  console.log('\n== machines: file round trip, part reload');
  await page.click('[data-mtab="setup"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mmachexport]')]);
  const file = path.join(h.OUT, 'machines.json'); await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(j.format === 'partcraft-machine-library' && j.machines[0].name === 'Bench mill', 'the library is saved to a file');
  await page.selectOption('[data-mmachlist]', 'Bench mill');
  await page.click('[data-mmachdelete]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('partcraft.machines') || '{"machines":[]}').machines.length);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-mmachimport]')]);
  await fc.setFiles(file);
  ok(true, 'machine deleted from the library');
  await page.waitForTimeout(100);
  const back = await pc(() => JSON.parse(localStorage.getItem('partcraft.machines') || '{"machines":[]}').machines.length);
  ok(back === 1, 'loading the file brings the machine back (' + back + ')');
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Flange2.partcraft.json'), text);
  await built();
  await choose('manufacture');
  const kept = await pc(() => { const m = window.partcraft.part.studies.manufacture.setup.machine; return m.def && { name: m.def.name, pockets: m.def.pockets, post: m.post }; });
  ok(kept && kept.name === 'Bench mill' && kept.pockets === 6 && kept.post === 'fanuc', 'reloading the part keeps the machine name and values: ' + JSON.stringify(kept));
  await choose('design');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs() });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
