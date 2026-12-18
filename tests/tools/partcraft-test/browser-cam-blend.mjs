#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-blend.mjs — Blend finishing (0.16 MW.994) at /lab/partcraft by clicks: a filleted block picked edge by edge, along
 * and across, zig-zag off, the simulation, a fanned channel, a third line that steers and its place in the list, Reverse, closed
 * loops, open with closed, undo and redo, save and reopen, the holder check and the post.
 *   tools/gpu-remote/run.sh --session mw994 --lab -- tools/partcraft-test/browser-cam-blend.mjs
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
// gpu-with: public_html/assets/apps/partcraft/dev/cam-blend.js public_html/assets/apps/partcraft/dev/cam-holder.js public_html/assets/apps/partcraft/dev/flow-curve.js
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  const op = async (i = 0) => (await study()).ops[i];
  // the paths as made: wait until the panel is not generating, then read the selected operation
  const waitResult = async () => {
    await page.waitForTimeout(900);
    await page.waitForFunction(() => { const b = document.querySelector('[data-mprogram]'); return !!document.querySelector('[data-mgouges]') && !/Generating/.test(b?.textContent || ''); }, null, { timeout: 90000 });
    await page.waitForTimeout(300);
  };
  const simulate = async () => { await tool('manufacture-simulate'); await waitResult(); };
  const panel = () => page.evaluate(() => ({
    warn: [...document.querySelectorAll('.pc-msg.is-warn, .pc-msg.is-error')].map((e) => e.textContent).join(' | '),
    say: [...document.querySelectorAll('[data-mblendsay]')].map((e) => e.dataset.mblendsay + ': ' + e.textContent),
    lines: [...document.querySelectorAll('[data-mblendline]')].map((e) => e.textContent),
    text: document.querySelector('[data-mblend]')?.closest('.pc-block')?.parentElement?.textContent || '',
    gouges: document.querySelector('[data-mgouges]')?.textContent || '',
  }));
  // the G-code, through the Post button
  const posted = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), (async () => { await tool('manufacture-post'); await page.waitForTimeout(500); if (await page.$('[data-mhold]')) await page.getByRole('button', { name: 'Post anyway' }).click(); })()]);
    return fs.readFileSync(await dl.path(), 'utf8');
  };
  // feed moves of a GRBL program as [x, y, z] ends
  const feeds = (g) => { let x = null, y = null, z = null, m = null; const out = []; for (const l of g.split('\n')) { const s = l.replace(/\(.*?\)/g, ''); const mm = s.match(/G0?([0-3])(?!\d)/); if (mm) m = +mm[1]; const a = s.match(/X(-?[\d.]+)/), b = s.match(/Y(-?[\d.]+)/), c = s.match(/Z(-?[\d.]+)/); if (!a && !b && !c) continue; const from = [x, y, z]; if (a) x = +a[1]; if (b) y = +b[1]; if (c) z = +c[1]; if (m === 1) out.push({ a: from, b: [x, y, z] }); } return out; };

  // build parts in the page, from the app's own modules
  const make = (kind) => pc(async (kind) => {
    const S = await import('/assets/apps/partcraft/dev/sketch.js'), P = await import('/assets/apps/partcraft/dev/part.js');
    const part = P.newPart(kind);
    const prism = (pts, depth, plane = { kind: 'base', name: 'top' }, sk) => { const s = sk || S.newSketch(); if (!sk) pts.forEach((p, i) => S.addLine(s, p, pts[(i + 1) % pts.length])); const f = P.addFeature(part, 'sketch', { plane, sketch: s }); return P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth }); };
    if (kind === 'block') { const s = S.newSketch(); S.addRect(s, [0, 0], [40, 60]); prism(null, 20, undefined, s); }
    if (kind === 'channel') prism([[0, 0], [60, 10], [60, 30], [0, 40]], 10);
    if (kind === 'bulge') { const s = S.newSketch(); S.addRect(s, [0, 0], [60, 40]); prism(null, 10, undefined, s); const b = S.newSketch(); S.addArc(b, [30, -4], [60, 12], [0, 12]); S.addLine(b, [0, 12], [60, 12]); prism(null, 12, undefined, b); }
    if (kind === 'boss') { const s = S.newSketch(); S.addRect(s, [-30, -30], [30, 30]); prism(null, 5, undefined, s); const c = S.newSketch(); S.addCircle(c, [0, 0], 15); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: c }); P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 13 }); }
    return JSON.stringify(part);
  }, kind);
  const openPart = async (json, file) => {
    await choose('design');
    await pc(([t, f]) => window.partcraft.openText(t, f), [json, file]);
    await built();
    await choose('manufacture');
  };
  const view = async (name) => { await page.click('[data-views-menu] summary'); await page.click(`[data-cmd="view-${name}"]`); await page.waitForTimeout(500); };
  /** Edges of the built part that pass a test (a JS expression of e, world coordinates, Y up). */
  const edgesWhere = (expr) => pc((expr) => window.partcraft.regen.edges.map((e, i) => [e, i]).filter(([e]) => new Function('e', 'return ' + expr)(e)).map(([, i]) => i), expr);
  /** Click edge i in the view, trying a few views and places along it. */
  const clickEdge = async (i, alt = false) => {
    for (const v of ['iso', 'top', 'front', 'right']) {
      await view(v);
      const pt = await pc(async (i) => {
        const pcw = window.partcraft, view = pcw.view, THREE = pcw.host.THREE, e = pcw.regen.edges[i], rect = view.canvas.getBoundingClientRect();
        const F = await import('/assets/apps/partcraft/dev/flow-curve.js');
        const pts = F.edgePoints(e);
        const along = (u) => { if (pts.length === 2) return pts[0].map((x, k) => x + (pts[1][k] - x) * u); return pts[Math.round(u * (pts.length - 1))]; };
        for (const u of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
          const q = new THREE.Vector3(...along(u)).project(view.camera), px = rect.left + (q.x + 1) / 2 * rect.width, py = rect.top + (1 - q.y) / 2 * rect.height;
          if (document.elementFromPoint(px, py) !== view.canvas) continue;
          const hit = view.pickAt(px, py);
          if (hit && hit.kind === 'edge' && hit.edge === i) return { x: px, y: py };
        }
        return null;
      }, i);
      if (!pt) continue;
      if (alt) await page.keyboard.down('Alt');
      await page.mouse.click(pt.x, pt.y);
      if (alt) await page.keyboard.up('Alt');
      await page.waitForTimeout(350);
      return true;
    }
    return false;
  };
  const addBlend = async () => {
    await page.click('[data-mnew]').catch(() => {});
    await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
    await tool('manufacture-blend');
    await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.some((o) => o.type === 'blend'));
    await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  };
  const pickAll = async (list) => { for (const i of list) ok(await clickEdge(i), 'edge ' + i + ' clicked in the view'); };
  const done = async () => { await page.click('[data-mpick]'); await page.waitForTimeout(200); };
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(200); };
  const unfocus = () => pc(() => document.activeElement?.blur());
  const undo = async (key = 'Control+z') => { await unfocus(); await page.keyboard.press(key); await page.waitForTimeout(600); };

  await pc(() => window.partcraft.exactReady());

  console.log('\n== 1. a block with a 15 mm fillet');
  const block = JSON.parse(await make('block'));
  await openPart(JSON.stringify(block), 'Fillet.partcraft.json');
  // the top edge at x = 40 (world: X right, Y up, the sketch's y along -Z)
  const [top] = await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 20) < 1e-6 && Math.abs(e.b[1] - 20) < 1e-6 && Math.abs(e.a[0] - 40) < 1e-6 && Math.abs(e.b[0] - 40) < 1e-6');
  ok(top !== undefined, 'the top edge to fillet');
  const filleted = await pc(async ([json, i]) => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const part = JSON.parse(json), e = window.partcraft.regen.edges[i];
    P.addFeature(part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }], r: 15 });
    return JSON.stringify(part);
  }, [JSON.stringify(block), top]);
  await openPart(filleted, 'Fillet.partcraft.json');
  const upper = (await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 20) < 1e-6 && Math.abs(e.b[1] - 20) < 1e-6 && Math.abs(e.a[0] - 25) < 1e-6 && Math.abs(e.b[0] - 25) < 1e-6'))[0];
  const lower = (await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 5) < 1e-6 && Math.abs(e.b[1] - 5) < 1e-6 && Math.abs(e.a[0] - 40) < 1e-6 && Math.abs(e.b[0] - 40) < 1e-6'))[0];
  ok(upper !== undefined && lower !== undefined, 'the fillet has its two long edges');
  await addBlend();
  await pickAll([upper]);
  let p = await panel();
  ok(p.say.some((s) => /^few: /.test(s)), 'one line: a sentence: ' + p.say.join());
  await pickAll([lower]);
  await done();
  p = await panel();
  ok(p.lines.length === 2 && /First .*line 1, 60 mm/.test(p.lines[0]) && /Last .*line 2, 60 mm/.test(p.lines[1]) && !p.say.length, 'two lines listed with length: ' + JSON.stringify(p.lines));
  await shot('blend-lines');
  await simulate();
  p = await panel();
  ok(!/short|other way/.test(p.warn), 'no pass cut short, no twist: ' + p.warn);
  const gougeText = p.gouges;
  ok(/^\s*(0|none|no\b)/i.test(gougeText), 'the simulation finds no gouge: ' + gougeText);
  await shot('blend-fillet');
  let g = await posted();
  // work frame: origin at the top of the stock by default; long moves run along the fillet
  const longX = (list) => [...new Set(list.filter((s) => s.a[0] !== null && Math.abs(s.b[1] - s.a[1]) > 40).map((s) => +s.b[0].toFixed(3)))].sort((a, b) => a - b);
  let xs = longX(feeds(g));
  const gaps = xs.slice(1).map((v, i) => v - xs[i]);
  ok(xs.length === 26 && Math.abs(xs[25] - xs[0] - 15) < 0.01 && Math.max(...gaps) <= 0.601, `26 passes the length of the fillet over 15 mm, widest gap ${Math.max(...gaps).toFixed(3)} (${xs.length}, ${(xs[xs.length - 1] - xs[0]).toFixed(3)})`);
  // zig-zag off
  await page.click('[data-mparam="zigzag"]');
  await waitResult();
  g = await posted();
  const dirs = new Set(feeds(g).filter((s) => s.a[0] !== null && Math.abs(s.b[1] - s.a[1]) > 40).map((s) => Math.sign(s.b[1] - s.a[1])));
  ok(dirs.size === 1, 'zig-zag off: all passes one way');
  await undo();
  ok((await op()).params.zigzag === true, 'undo: zig-zag back on');
  await waitResult();
  await page.click('[data-mparam="along"]');
  await waitResult();
  g = await posted();
  const across = feeds(g).filter((s) => s.a[0] !== null && Math.abs(s.b[1] - s.a[1]) < 1e-6 && Math.abs(s.b[0] - s.a[0]) > 0.05);
  const ys = [...new Set(across.map((s) => +s.b[1].toFixed(3)))];
  ok(ys.length >= 100, `across: passes from the upper edge to the lower at ${ys.length} places`);
  await shot('blend-across');
  await page.click('[data-mparam="along"]');
  await waitResult();

  console.log('\n== 5. reverse');
  await page.click('[data-mblendrev="1"]');
  await waitResult();
  p = await panel();
  ok(/Line 2 runs the other way/.test(p.warn), 'the twist warning names line 2: ' + p.warn);
  await shot('blend-twist');
  await page.click('[data-mblendrev="1"]');
  await waitResult();
  p = await panel();
  ok(!/runs the other way/.test(p.warn), 'unticked: gone');

  console.log('\n== 7. holder, save and reopen, undo');
  const withHolder = await pc(async () => {
    const H = await import('/assets/apps/partcraft/dev/cam-holder.js');
    const part = JSON.parse(JSON.stringify(window.partcraft.part)), st = part.studies.manufacture;
    const tl = st.tools.find((x) => x.id === st.ops[0].tool);
    tl.holder = H.newHolder(tl);
    return JSON.stringify(part);
  });
  const before = (await posted()).replace(/\(.*?\)/g, '');
  await openPart(withHolder, 'Saved.partcraft.json');
  await page.click('[data-mtab="ops"]');
  await page.locator('[data-mop]').first().click();
  await simulate();
  p = await panel();
  const hs = await page.evaluate(() => document.querySelector('[data-mholderstate]')?.dataset.mholderstate || '');
  ok(hs && hs !== 'none' && hs !== 'unchecked', 'the holder check ran: ' + hs);
  const after = (await posted()).replace(/\(.*?\)/g, '');
  if (after !== before) { const a = before.split('\n'), b = after.split('\n'); const i = a.findIndex((l, k) => l !== b[k]); console.log('  differ at line', i, JSON.stringify(a.slice(Math.max(0, i - 2), i + 4)), JSON.stringify(b.slice(Math.max(0, i - 2), i + 4)), a.length, b.length); }
  ok(after === before && after.split('\n').length > 60, 'saved and reopened: the same paths and the post writes the file (' + after.split('\n').length + ' lines)');
  ok(p.lines.length === 2, 'the lines come back');
  const now = async () => { const o = await op(); return [(o.geo.lines || []).map((l) => l.at[0] + (l.rev ? 'r' : '')).join(), o.params.stepover]; };
  const s0 = JSON.stringify(await now());
  await set('[data-mparam="stepover"]', 0.2);
  const s1 = JSON.stringify(await now());
  await page.click('[data-mblenddown="0"]');
  await page.waitForTimeout(300);
  const s2 = JSON.stringify(await now());
  ok(s2 !== s1 && (await now())[0] === '40,25', 'the order is written: ' + s2);
  await undo();
  ok(JSON.stringify(await now()) === s1, 'undo takes back the order only');
  await undo();
  ok(JSON.stringify(await now()) === s0, 'then the stepover');
  await undo('Control+y');
  ok(JSON.stringify(await now()) === s1, 'redo one step');

  console.log('\n== 3. a fanned channel');
  await openPart(await make('channel'), 'Channel.partcraft.json');
  const sides = await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 10) < 1e-6 && Math.abs(e.b[1] - 10) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 50');
  ok(sides.length === 2, 'the two slanted sides');
  await addBlend();
  await pickAll(sides);
  await done();
  await simulate();
  p = await panel();
  g = await posted();
  const fan = feeds(g).filter((s) => s.a[0] !== null && Math.abs(s.b[0] - s.a[0]) > 40);
  // at each end of the channel, the passes' places across it
  const endsAt = (xAt) => { const list = fan.map((s) => s.a[1] + (s.b[1] - s.a[1]) * (xAt - s.a[0]) / (s.b[0] - s.a[0])).sort((a, b) => a - b); return list; };
  const xsAll = fan.flatMap((s) => [s.a[0], s.b[0]]), x0 = Math.min(...xsAll), x1 = Math.max(...xsAll);
  for (const [x, w] of [[x0 + 0.5, 40], [x1 - 0.5, 20]]) {
    const l = endsAt(x), big = Math.max(...l.slice(1).map((v, i) => v - l[i]));
    ok(l.length === 68 || big <= 0.601, `across the ${w} mm end: ${l.length} passes, widest gap ${big.toFixed(3)} ≤ 0.6`);
  }
  await shot('blend-channel');

  console.log('\n== 4. a third line that steers');
  await openPart(await make('bulge'), 'Bulge.partcraft.json');
  const straight = await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 10) < 1e-6 && Math.abs(e.b[1] - 10) < 1e-6 && Math.abs(e.a[0] - e.b[0]) > 50 && (Math.abs(e.a[2]) < 1e-6 || Math.abs(Math.abs(e.a[2]) - 40) < 1e-6)');
  const arc = await edgesWhere('e.type === "circle" && Math.abs(e.a[1] - 12) < 1e-6');
  ok(straight.length === 2 && arc.length === 1, `two straight edges and the arc between (${straight.length}, ${arc.length})`);
  await addBlend();
  await pickAll([straight[0], arc[0], straight[1]]);
  await done();
  p = await panel();
  ok(p.lines.length === 3 && /In between/.test(p.lines[1]), 'first, in between, last: ' + JSON.stringify(p.lines));
  // the list is in pick order; put the one with the arc in the middle
  await simulate();
  const g1 = (await posted()).replace(/\(.*?\)/g, '');
  await shot('blend-bulge');
  const stale = page.waitForFunction(() => /Generating|old|out of date|recalc/i.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 3000 }).then(() => true, () => false);
  await page.click('[data-mblendup="1"]');
  ok(await stale, 'the results are marked old until recalculated');
  await waitResult();
  p = await panel();
  ok(/First .*line 1/.test(p.lines[0]), 'the arc is now first');
  const g2 = (await posted()).replace(/\(.*?\)/g, '');
  ok(g1 !== g2, 'and the paths changed');

  console.log('\n== 6. closed loops');
  const boss = await make('boss');
  await openPart(boss, 'Boss.partcraft.json');
  const rim = await edgesWhere('e.type === "circle" && Math.abs(e.a[1] - 13) < 1e-6');
  ok(rim.length >= 1, 'the top circle of the boss');
  const chamfered = await pc(async ([json, list]) => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const part = JSON.parse(json);
    P.addFeature(part, 'chamfer', { edges: list.map((i) => { const e = window.partcraft.regen.edges[i]; return { faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }; }), d: 5 });
    return JSON.stringify(part);
  }, [boss, rim.slice(0, 1)]);
  await openPart(chamfered, 'Boss.partcraft.json');
  const loops = [...await edgesWhere('e.type === "circle" && Math.abs(e.a[1] - 13) < 1e-6'), ...await edgesWhere('e.type === "circle" && Math.abs(e.a[1] - 8) < 1e-6')];
  ok(loops.length >= 2, 'the top and the foot circles: ' + loops.length);
  await addBlend();
  await pickAll(loops);
  await done();
  p = await panel();
  ok(p.lines.length === 2 && p.lines.every((l) => /closed loop/.test(l)) && !p.say.length, 'two closed loops: ' + JSON.stringify(p.lines) + p.say.join());
  await simulate();
  p = await panel();
  ok(!/short|other way/.test(p.warn), 'closed passes, none cut short: ' + p.warn);
  g = await posted();
  const ends = feeds(g).filter((s) => s.a[0] !== null && (s.a[0] !== s.b[0] || s.a[1] !== s.b[1])).map((s) => s.b);
  const mid = [0, 1].map((k) => (Math.min(...ends.map((q) => q[k])) + Math.max(...ends.map((q) => q[k]))) / 2);
  const radii = ends.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1]));
  ok(Math.min(...radii) > 9.9 && Math.max(...radii) < 15.1, `the passes stay between r 10 and r 15 (${Math.min(...radii).toFixed(3)} to ${Math.max(...radii).toFixed(3)})`);
  await shot('blend-boss');
  // one open, one closed
  const straightEdge = (await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 5) < 1e-6 && Math.abs(e.b[1] - 5) < 1e-6'))[0];
  await page.click('[data-mpick]');
  await pickAll([loops[1], straightEdge]);
  await done();
  await waitResult();
  p = await panel();
  ok(p.say.some((s) => /^mixed: /.test(s)) && /closed loop/.test(p.warn), 'open with closed is refused with the sentence: ' + p.say.join() + ' || ' + p.warn);

  console.log('\n== Alt-click takes the chain');
  const sq = await pc(async () => { const S = await import('/assets/apps/partcraft/dev/sketch.js'), P = await import('/assets/apps/partcraft/dev/part.js'); const part = P.newPart('round'); const s = S.newSketch(); S.addRect(s, [0, 0], [40, 30]); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s }); P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 10 }); return JSON.stringify(part); });
  await openPart(sq, 'Round.partcraft.json');
  const corners = await edgesWhere('e.type === "line" && Math.abs(e.a[1] - e.b[1]) > 9');
  const rounded = await pc(async ([json, list]) => { const P = await import('/assets/apps/partcraft/dev/part.js'); const part = JSON.parse(json); P.addFeature(part, 'fillet', { edges: list.map((i) => { const e = window.partcraft.regen.edges[i]; return { faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }; }), r: 6 }); return JSON.stringify(part); }, [sq, corners]);
  await openPart(rounded, 'Round.partcraft.json');
  const long = (await edgesWhere('e.type === "line" && Math.abs(e.a[1] - 10) < 1e-6 && Math.abs(e.b[1] - 10) < 1e-6'))[0];
  await addBlend();
  ok(await clickEdge(long, true), 'Alt-click on one top edge');
  p = await panel();
  ok((await op()).geo.edges.length === 8 && p.lines.length === 1 && /closed loop/.test(p.lines[0]), 'the eight edges of the tangent chain make one closed line: ' + (await op()).geo.edges.length + ' ' + JSON.stringify(p.lines));
  await done();

  await choose('design');
  const other = h.problems.filter((x) => !/status of 429/.test(x));
  ok(other.length === 0, 'no console errors' + (other.length ? ':\n    ' + other.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
