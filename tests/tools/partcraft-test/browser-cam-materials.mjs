#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-materials.mjs — PartCraft's cutting materials of your own (0.16 MW.1038) in headless Chromium, by clicks, on the flange in /lab:
 * Face, Pocket and Drill; Setup > Your cutting materials > New from Aluminum (same speeds), Edit to 320 m/min and use it in the part (the
 * spindle speeds and feeds of the posted file rise, the Tools tab shows it), No on the question keeps the part, Undo after Yes; the part kept
 * and reopened with an empty list shows "from this part" and Keep in my list; file, Delete, Read file, bad files; Steel drops the copy.
 *   tools/gpu-remote/run.sh --session mw1038 --lab -- tools/partcraft-test/browser-cam-materials.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev/lang/en.json
// gpu-with: public_html/assets/apps/partcraft/dev/prop-codes.js
// gpu-with: public_html/assets/apps/partcraft/dev/part-units.js
// gpu-with: public_html/assets/apps/partcraft/dev/typed-size.js
// gpu-with: public_html/assets/apps/partcraft/dev/drawing-revtable.js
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
import os from 'node:os';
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

  // ---- the program as the machine would run it: the S and F words of the posted file
  const post = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
    const g = fs.readFileSync(await dl.path(), 'utf8');
    return { s: [...g.matchAll(/\bS(\d+)/g)].map((m) => Number(m[1])), f: [...g.matchAll(/\bF(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])), text: g };
  };
  const simulate = async () => { await page.click('[data-mtab="ops"]'); await tool('manufacture-simulate'); await waitResult(); };
  const speedsNow = async () => { await simulate(); return post(); };
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
  const status = () => page.textContent('[data-status]');
  const yes = async () => { await page.click('dialog button[data-key="yes"]'); await page.waitForTimeout(250); };
  const no = async () => { await page.click('dialog button[data-key="cancel"]'); await page.waitForTimeout(250); };
  const setup = async () => { await page.click('[data-mtab="setup"]'); await page.waitForSelector('[data-mmaterial]'); };
  await pc(() => { try { localStorage.removeItem('partcraft.cutmaterials'); } catch { /* none */ } });

  console.log('\n== cutting materials: Aluminum, then New from Aluminum changes nothing');
  const base = await speedsNow();
  ok(base.s.length >= 3 && base.f.length >= 3, 'the three operations post spindle speeds and feeds: S ' + base.s.join(',') + ' F ' + base.f.join(','));
  await setup();
  ok(await page.locator('[data-mmaterials]').count() === 1 && await page.locator('[data-mmatlist] option').count() === 1, 'Your cutting materials is on the Setup tab, empty');
  await page.selectOption('[data-mmatfrom]', 'aluminum');
  await page.click('[data-mmatnew]');
  await page.fill('[data-mmatname]', '7075 our mill');
  await page.press('[data-mmatname]', 'Tab');
  await page.click('[data-mmatsave]');
  await page.waitForSelector('[data-mmatdraft]', { state: 'detached' });
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials.map((m) => m.name + ':' + m.vc).join())) === '7075 our mill:200', 'the material is saved in this browser with the ready numbers');
  ok(await page.locator('[data-mmaterial] option', { hasText: '7075 our mill' }).count() === 1 && await page.locator('[data-mmaterial] option[disabled]').count() === 1, 'the Material list shows it after the ready six, below a divider');
  await page.selectOption('[data-mmaterial]', { label: '7075 our mill' });
  await page.waitForFunction(() => !!window.partcraft.part.studies.manufacture.setup.materialOwn);
  let st = await study();
  ok(st.setup.material === 'aluminum' && st.setup.materialOwn.name === '7075 our mill', 'picking it copies it into the part, base aluminum, in one edit');
  const same = await speedsNow();
  ok(JSON.stringify(same.s) === JSON.stringify(base.s) && JSON.stringify(same.f) === JSON.stringify(base.f), 'unchanged copy: the same speeds and feeds to the last digit');

  console.log('\n== cutting materials: edit to 320 m/min, use it in this part');
  await setup();
  await page.click('[data-mmatedit]');
  await setNum('[data-mmatf="vc"]', 320);
  await page.click('[data-mmatsave]');
  await page.waitForSelector('dialog button[data-key="yes"]');
  ok(/Use the changed values/.test(await page.textContent('dialog')), 'editing the material in use asks "Use the changed values in this part"');
  await yes();
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.materialOwn?.vc === 320);
  const fast = await speedsNow();
  const ratio = fast.s.map((v, i) => v / base.s[i]);
  ok(fast.s.every((v, i) => v === 24000 || Math.abs(v - base.s[i] * 1.6) <= 2) && fast.s.some((v, i) => v !== base.s[i]), 'the spindle speeds rise by 320/200 up to the machine maximum: ' + base.s.join(',') + ' -> ' + fast.s.join(','));
  ok(fast.f.some((v, i) => v > base.f[i]), 'the feeds follow: ' + base.f.join(',') + ' -> ' + fast.f.join(','));
  await setup();
  await page.click('[data-mtab="tools"]');
  await page.click('[data-mtool]');
  const tabText = await page.textContent('[data-mmatrow]');
  ok(tabText === '7075 our mill', 'the Tools tab shows the material name: ' + tabText);
  ok(/From your cutting material 7075 our mill/.test(await page.textContent('#pc-panel, .pc-panel, body')), 'the note under the speeds names the material');
  const vcText = await page.evaluate(() => [...document.querySelectorAll('.pc-dl dt')].filter((d) => /cutting speed/i.test(d.textContent)).map((d) => d.nextElementSibling.textContent).join('|'));
  ok(/\b3[12][0-9](\.\d)?\s*m\/min/.test(vcText), 'the Tools tab shows about 320 m/min: ' + vcText);

  console.log('\n== cutting materials: no on the question keeps the part; Undo after yes');
  await setup();
  await page.click('[data-mmatedit]');
  await setNum('[data-mmatf="vc"]', 250);
  await page.click('[data-mmatsave]');
  await page.waitForSelector('dialog button[data-key="yes"]');
  await no();
  st = await study();
  ok(st.setup.materialOwn.vc === 320 && (await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials[0].vc)) === 250, 'answer No: the part keeps 320, the list has 250');
  await setup();
  await page.click('[data-mmatedit]');
  await setNum('[data-mmatf="vc"]', 300);
  await page.click('[data-mmatsave]');
  await page.waitForSelector('dialog button[data-key="yes"]');
  await yes();
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.materialOwn?.vc === 300);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.materialOwn?.vc === 320);
  ok(true, 'answer Yes, then one Undo puts the part back to 320');
  // the list holds 300; make the part's copy 320 again by hand-choosing: edit once more to 320 and say yes
  await setup();
  await page.click('[data-mmatedit]');
  await setNum('[data-mmatf="vc"]', 320);
  await page.click('[data-mmatsave]');
  await page.waitForSelector('dialog button[data-key="yes"]').catch(() => null);
  if (await page.locator('dialog button[data-key="yes"]').count()) await yes();

  console.log('\n== cutting materials: the part keeps its copy; Keep in my list');
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  ok(/"materialOwn"/.test(text), 'the saved part carries materialOwn');
  await pc(() => { localStorage.removeItem('partcraft.cutmaterials'); });
  await pc((t) => window.partcraft.openText(t, 'Mill.partcraft.json'), text);
  await built();
  await choose('manufacture');
  await setup();
  ok(await page.locator('[data-mmaterial] option', { hasText: '7075 our mill, from this part' }).count() === 1, 'a fresh browser list: the Material list shows "7075 our mill, from this part"');
  const again = await speedsNow();
  ok(JSON.stringify(again.s) === JSON.stringify(fast.s) || again.s.every((v, i) => Math.abs(v - fast.s[i]) <= 1), 'the part opened with no list posts the same speeds: ' + again.s.join(','));
  await setup();
  await page.click('[data-mmatkeep]');
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials.map((m) => m.name + ':' + m.vc).join())) === '7075 our mill:320', 'Keep in my list saves it');

  console.log('\n== cutting materials: file, delete, read; bad files');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mmatexport]')]);
  const file = fs.readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(file).format === 'partcraft-cutting-materials' && JSON.parse(file).materials.length === 1, 'Save to file writes the cutting materials');
  await page.click('[data-mmatdelete]');
  await page.click('dialog button[data-key="yes"]');
  await page.waitForTimeout(200);
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials') || '{"materials":[]}').materials.length)) === 0, 'Delete (after the question) empties the list');
  st = await study();
  ok(!!st.setup.materialOwn, 'the part that uses it keeps its copy');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutmat-'));
  const feed = async (name, body) => {
    const p = path.join(dir, name); fs.writeFileSync(p, body);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-mmatimport]')]);
    await fc.setFiles(p);
    await page.waitForTimeout(400);
  };
  await feed('good.json', file);
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials.length)) === 1, 'Read file brings the material back');
  const parsed = JSON.parse(file);
  await feed('fast.json', JSON.stringify({ ...parsed, materials: [{ ...parsed.materials[0], name: 'Too fast', vc: 5000 }, { ...parsed.materials[0], name: '' }] }));
  ok(/refused/.test(await status()) && (await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials.length)) === 1, 'a too-high speed or a missing name is refused with a message: ' + await status());
  await feed('many.json', JSON.stringify({ ...parsed, materials: Array.from({ length: 300 }, (_, i) => ({ ...parsed.materials[0], name: 'm' + i })) }));
  ok(/only the first 200/.test(await status()) && (await pc(() => JSON.parse(localStorage.getItem('partcraft.cutmaterials')).materials.length)) === 200, 'a file of 300 is cut at 200 with a message');
  await feed('junk.json', 'not json at all');
  ok(/not readable|not a file/.test(await status()), 'a junk file is refused in words: ' + await status());
  ok(true, 'none of the above threw');

  console.log('\n== cutting materials: Steel drops the copy');
  await setup();
  await page.selectOption('[data-mmaterial]', 'steel');
  await page.waitForFunction(() => !window.partcraft.part.studies.manufacture.setup.materialOwn);
  const sj = await pc(() => JSON.stringify(window.partcraft.part.studies.manufacture));
  ok(!/materialOwn/.test(sj) && JSON.parse(sj).setup.material === 'steel', 'Steel: materialOwn is gone from the saved file');
  const steel = await speedsNow();
  ok(steel.s.every((v, i) => v < base.s[i]), 'steel speeds are the lower steel ones: ' + steel.s.join(','));

  await choose('design');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs() });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
