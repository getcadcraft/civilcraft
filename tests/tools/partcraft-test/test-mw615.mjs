#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw615.mjs — 0.15 MW.615: a broken-out section cut on a section view, inside a drawn window, to a depth below the cutting plane.
 * Areas are worked out by hand on a 100 x 50 x 20 block with a Ø6 hole along Y (the block of test-ors4-draw-views.mjs):
 *   a window on a plain section, one on a stepped section, hatch inside and outside the window, round windows, the file, the SVG/DXF.
 *   node tools/partcraft-test/test-mw615.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEVP = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const DEV = pathToFileURL(DEVP).href;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEVP + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
const DM = await import(DEV + 'drawing-model.js'), G = await import(DEV + 'gdt.js'), SVG = await import(DEV + 'drawing-svg.js'), DXF = await import(DEV + 'drawing-dxf.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const area = (segs) => segs.reduce((s, g) => s + (g[0] * g[3] - g[2] * g[1]) / 2, 0);
const fresh = () => ({ section: null, detail: null, notes: [] });
const date = new Date('2026-12-12T00:00:00Z');
const compose = (data, drawing) => D.composeSheet(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry });
const dataFor = (mesh, d) => D.meshViews(mesh, { M, section: d.section, drawing: d });
// x 0..100, y 0..20, z -50..0; a Ø6 hole along Y at x 30, z -20 (the section planes below lie through z = -20 and -10)
const part = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
const a = S.newSketch(); S.addPoint(a, 30, 20);
const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
const mesh = K.regenerate(part, M).mesh;
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v1]];

console.log('== a window on a plain section (an added section looked at from the front, plane z = -20 through the hole axis)');
{
  const d = fresh();
  const sec = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [100, 20]] });
  const plain = dataFor(mesh, d);
  ok(rel(area(plain.views[sec].cut), 100 * 20 - 6 * 20, 1e-6), `the section's cut face is 100 x 20 less the hole's strip = 1880 mm2 (got ${area(plain.views[sec].cut).toFixed(3)})`);
  // window x 20..45, y 5..15, 2 mm below the plane: floor at z = -22, where the hole is a strip 2 sqrt(5) wide
  const k = DM.addBreakout(d, { of: sec, at: [0, 0], r: 1, shape: 'rect', pts: rect(20, 5, 45, 15), depth: 2 });
  const data = dataFor(mesh, d), g = data.breakouts[k];
  const want = 25 * 10 - 2 * Math.sqrt(5) * 10;
  ok(g && rel(area(g.cut), want, 1e-3), `the newly cut floor at 2 mm below the plane is 25 x 10 less the hole's chord (2 sqrt(5) wide; the Ø6 hole is faceted, so within 0.1%) = ${want.toFixed(3)} mm2 (got ${g && area(g.cut).toFixed(3)})`);
  ok(g && rel(g.depth, 2, 1e-12), 'the depth kept is measured from the cutting plane');
  ok(g && g.visible.some((s) => rel(Math.hypot(s[2] - s[0], s[3] - s[1]), 10, 1e-4)), 'the pocket walls show inside the window');
  const deeper = DM.addBreakout(d, { of: sec, at: [0, 0], r: 1, shape: 'rect', pts: rect(60, 5, 80, 15), depth: 7 });
  const g2 = dataFor(mesh, d).breakouts[deeper];
  ok(g2 && rel(area(g2.cut), 20 * 10, 1e-6), `a window clear of the hole, 7 mm down: floor 20 x 10 = 200 mm2 (got ${g2 && area(g2.cut).toFixed(3)})`);
  // the sheet: hatch lines (45 degrees, 2.5 mm apart on the sheet) in the window are the floor's, the section's own stop at it
  const sh = compose(data, d), m = sh.maps[sec], s = m.s;
  const w0 = m.toSheet(20, 5), w1 = m.toSheet(45, 15), eps = 1e-6;
  const inside = (x, y) => x >= Math.min(w0[0], w1[0]) - eps && x <= Math.max(w0[0], w1[0]) + eps && y >= Math.min(w0[1], w1[1]) - eps && y <= Math.max(w0[1], w1[1]) + eps;
  const slant = sh.strokes[2].segs.filter((q) => Math.abs(q[2] - q[0]) > 1e-6 && Math.abs(q[3] - q[1]) > 1e-6);
  const inWin = slant.filter((q) => inside(q[0], q[1]) && inside(q[2], q[3])).reduce((t, q) => t + Math.hypot(q[2] - q[0], q[3] - q[1]), 0);
  ok(rel(inWin, want * s * s / 2.5, 0.04), `inside the window the hatch is the floor's alone: ${(want * s * s / 2.5).toFixed(1)} mm of line on the sheet (got ${inWin.toFixed(1)})`);
  const outsideAll = slant.filter((q) => !(inside(q[0], q[1]) && inside(q[2], q[3]))).reduce((t, q) => t + Math.hypot(q[2] - q[0], q[3] - q[1]), 0);
  const wantOut = (1880 - (250 - 60)) * s * s / 2.5;   // the section's face less the window's part of it (25 x 10 less the hole's 6 x 10 strip)
  ok(rel(outsideAll, wantOut, 0.04), `outside it the section's own hatch is kept: ${wantOut.toFixed(1)} mm (got ${outsideAll.toFixed(1)})`);
  // the file keeps it
  const back = DM.readDrawing ? DM.readDrawing(JSON.parse(JSON.stringify(d))) : null;
  const sheet0 = compose(plain, (() => { const dd = fresh(); DM.addView(dd, { type: 'section', of: 'top', line: [[0, 20], [100, 20]] }); return dd; })());
  const svg0 = SVG.sheetSvg(sheet0), svg1 = SVG.sheetSvg(sh), dxf0 = DXF.sheetDxf(sheet0), dxf1 = DXF.sheetDxf(sh);
  ok(svg1 !== svg0 && (svg1.match(/<path|<line/g) || []).length >= 1 && dxf1.length !== dxf0.length, 'the SVG and the DXF of the sheet differ from the one without the window');
  ok(back === null || (back.breakouts?.length === 2 && back.breakouts[0].of === sec), 'the window is kept in the drawing as written');
}

console.log('== a window on sheet 1\'s section, round and outlined');
{
  const d = fresh();
  d.section = { of: 'front', at: -20 };
  const k = DM.addBreakout(d, { of: 'section', at: [30, 10], r: 8, depth: 5 });
  const g = dataFor(mesh, d).breakouts[k];
  // the section looks along Z at z = -20; the window is a disc of r 8 (96 flats) at the hole's axis; 5 mm down the hole is gone
  // (it spans z -23..-17), so the floor at z = -25 is the whole disc
  const disc = 96 / 2 * 64 * Math.sin(2 * Math.PI / 96);
  ok(g && rel(area(g.cut), disc, 2e-3), `a round window 5 mm below the plane, under the hole: the whole disc, ${disc.toFixed(2)} mm2 (got ${g && area(g.cut).toFixed(2)})`);
  const g3 = dataFor(mesh, (() => { const dd = fresh(); dd.section = { of: 'front', at: -20 }; DM.addBreakout(dd, { of: 'section', at: [30, 10], r: 8, depth: 1 }); return dd; })()).breakouts.k1;
  ok(g3 && area(g3.cut) < disc && area(g3.cut) > disc - 2 * Math.sqrt(8) * 16 - 1, `1 mm down the hole still cuts the disc (chord 2 sqrt(8)): the floor is smaller than the disc (${g3 && area(g3.cut).toFixed(2)} < ${disc.toFixed(2)})`);
  const dd = fresh(); dd.section = { of: 'front', at: -20 };
  const ko = DM.addBreakout(dd, { of: 'section', shape: 'outline', pts: [[60, 4], [90, 4], [90, 16], [75, 12], [60, 16]], depth: 3 });
  const go = dataFor(mesh, dd).breakouts[ko];
  const SH = await import(DEV + 'drawing-shapes2d.js');
  const poly = SH.outlinePoly(dd.breakouts[0]);
  ok(go && rel(area(go.cut), SH.polyArea(poly), 1e-4), `a drawn outline: the floor is the outline's own area = ${SH.polyArea(poly).toFixed(2)} (got ${go && area(go.cut).toFixed(2)})`);
}

console.log('== a window on a stepped section (untested before: the pieces are joined first, then the window is cut)');
{
  const d = fresh();
  // leg 1 at z = -20 (x 0..50), a step, leg 2 at z = -10 (x 50..100), moved onto the first plane
  const sec = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [50, 20], [50, 10], [100, 10]] });
  const plain = dataFor(mesh, d);
  ok(plain.views[sec] && rel(area(plain.views[sec].cut), 50 * 20 - 6 * 20 + 50 * 20, 1e-6), `the stepped section's cut face: 1880 mm2 (got ${plain.views[sec]?.cut && area(plain.views[sec].cut).toFixed(3)})`);
  const k = DM.addBreakout(d, { of: sec, at: [0, 0], r: 1, shape: 'rect', pts: rect(40, 5, 70, 15), depth: 2 });
  const data = dataFor(mesh, d), g = data.breakouts[k];
  // 10 mm of leg 1 (no hole there) + 20 mm of leg 2, each 10 high: 300 mm2 at 2 mm below the plane
  ok(g && rel(area(g.cut), 300, 1e-4), `across the step the floor is 10 x 10 + 20 x 10 = 300 mm2 (got ${g && area(g.cut).toFixed(3)})`);
  const sh = compose(data, d);
  ok(sh.maps[sec] && !data.missing.includes(k), 'the sheet is composed with the window and nothing is missing');
  const k2 = DM.addBreakout(d, { of: sec, at: [0, 0], r: 1, shape: 'rect', pts: rect(20, 5, 45, 15), depth: 2 });
  const g2 = dataFor(mesh, d).breakouts[k2];
  ok(g2 && rel(area(g2.cut), 25 * 10 - 2 * Math.sqrt(5) * 10, 1e-3), `a window on the first leg of the step, over the hole: ${(250 - 20 * Math.sqrt(5)).toFixed(3)} mm2 (got ${g2 && area(g2.cut).toFixed(3)})`);
}

console.log('== an aligned section');
{
  const d = fresh();
  const sec = DM.addView(d, { type: 'section', of: 'top', line: [[0, 20], [50, 20], [100, 30]] });
  const k = DM.addBreakout(d, { of: sec, at: [0, 0], r: 1, shape: 'rect', pts: rect(10, 5, 20, 15), depth: 3 });
  const g = dataFor(mesh, d).breakouts[k];
  ok(g && rel(area(g.cut), 100, 1e-4), `a window on the first leg, 3 mm down (under the hole's 27..33 span): 10 x 10 = 100 mm2 (got ${g && area(g.cut).toFixed(3)})`);
}

console.log('== still as before on a view that is not cut, and refused cleanly');
{
  const d = fresh();
  const k = DM.addBreakout(d, { of: 'front', at: [30, 10], r: 8, depth: -20 });
  const g = dataFor(mesh, d).breakouts[k];
  const disc = 96 / 2 * 64 * Math.sin(2 * Math.PI / 96), strip = 2 * (3 * Math.sqrt(55) + 64 * Math.asin(3 / 8));
  ok(g && rel(area(g.cut), disc - strip, 2e-3), 'a window on the front view is the same as before (depth is a place, not below a plane)');
  const dd = fresh(); dd.section = { of: 'front', at: -20 };
  const kk = DM.addBreakout(dd, { of: 'section', at: [30, 10], r: 8, depth: 1000 });
  const data = dataFor(mesh, dd);
  ok(data.breakouts[kk] && Math.abs(area(data.breakouts[kk].cut)) < 1e-9 && !data.missing.includes(kk), 'a depth past the whole part opens it right through: no floor to hatch, nothing drawn wrong');
}

console.log(`\n${fail ? 'FAIL' : 'PASS'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
