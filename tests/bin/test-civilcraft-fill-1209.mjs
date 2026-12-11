#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-fill-1209.mjs — request #2593 lane 4 (2026-12-09): "project.volumes() returns fill = 0 for the pads and the corridors". DOM-free, Node.
 *   node bin/test-civilcraft-fill-1209.mjs [--build dev|0.13] [--verbose]
 *
 * Cause found: a terrain template laid on the EXISTING ground (topsoil to strip) with "Volumes measured to" = bottom surface (the default) capped the proposed
 * surface at the stripped ground, so inside the template's shape every cell was a cut of the strip depth and fill was always 0 (pad, corridor, slopes).
 * Now the strip is a cut and the design is compared with the STRIPPED ground: cut and fill both grow by the strip, the net stays the net to the top surface.
 *
 * By hand (ground z = 100 + 0.1 x on 200 x 200, pad 30 x 20 at 105.5 from x = 40 to 70, ground 104..107, crossing at x = 55): inside the pad 225 cut and 225 fill;
 * an independent grid in this file (64-bit, graded minus ground at every cell centre, tolerance 1e-9 of the volume) is what every figure is compared with.
 *   1  no template: numbers as they were (cut = fill = the grid's, to the top and to the bottom alike)
 *   2  topsoil on the existing ground: fill = grid(design - (ground - depth)), cut = grid + depth x area, net unchanged; fill > 0
 *   3  the same under a corridor on fill and a pad on a slope (partly cut, partly fill): both rows
 *   4  a template with a shape (the pad's outline): only the pad's cells are stripped
 *   5  topsoil laid on the proposed surface (under the design): as before (fill goes down by depth x area)
 *   6  to the top surface: no strip at all
 */
import fs from 'node:fs'; import path from 'node:path'; import { registerHooks } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const TP = await imp('templates.js'); const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const rel = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
const section = (s) => console.log('\n' + s);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

const topsoil = () => TP.exampleTemplates('ft').find((x) => x.kind === 'terrain' && /topsoil/.test(x.name));
let D = 0;   // the layer's depth, read from the project's own template result (set below)
function site({ slope = true, tpl = null, corridor = false, clip = null, surface = 'eg' } = {}) {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 200; y += 10) pts.push({ n: String(n++), x, y, z: slope ? 100 + 0.1 * x : 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('all', (s) => {
    s.pads.push({ id: 'p1', name: 'Pad', pts: sq(40, 60, 70, 80), z: slope ? 105.5 : 102, cut: 2, fill: 2 });
    if (corridor) s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 90, y: 150, r: 0 }, { x: 190, y: 150, r: 0 }], pvis: [{ sta: 0, z: 112, L: 0 }, { sta: 100, z: 112, L: 0 }], sampling: null, corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 } });
    if (tpl) { s.templates = [{ ...TP.cleanTemplate(JSON.parse(JSON.stringify(topsoil())), 'ft'), id: 'tp1', source: 'project' }]; s.terrainTemplates = [{ id: 'tt1', name: 'Topsoil', tpl: 'tp1', surface, clip }]; }
  });
  return p;
}
/** The independent calculation: every cell centre of the cell grid anchored at whole multiples of the cell, inside the graded outlines, graded minus ground. */
function grid(p, cell, { depth = 0, only = null } = {}) {
  const g = p.graded(), eg = p.eg().surface, regs = g.regions.filter(Boolean);
  const inside = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > y) !== (poly[j].y > y) && x < ((poly[j].x - poly[i].x) * (y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
  let cut = 0, fill = 0, cells = 0;
  for (let j = -2; j < 200 / cell + 2; j++) for (let i = -2; i < 200 / cell + 2; i++) {
    const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
    if (!regs.some((r) => inside(x, y, r))) continue;
    const z0 = eg.elevationAt(x, y), z1 = g.surface.elevationAt(x, y); if (z0 == null || z1 == null) continue;
    cells++;
    const d = only && !inside(x, y, only) ? 0 : depth;
    cut += d; const dz = z1 - (z0 - d);
    if (dz > 0) fill += dz; else cut -= dz;
  }
  return { cut: cut * cell * cell, fill: fill * cell * cell, cells, area: cells * cell * cell };
}
const basis = (p, b) => { p.setDisplay('secBasis', b); return p; };
const CELL = 1;

section('1  no template: unchanged, and the pad by hand (225 cut, 225 fill in the pad, the slopes on top)');
{
  const p = site(), a = basis(p, 'bottom').volumes(CELL), b = basis(p, 'top').volumes(CELL), g = grid(p, CELL);
  ok(rel(a.cut, g.cut) && rel(a.fill, g.fill) && rel(b.cut, g.cut) && rel(b.fill, g.fill), 'cut ' + a.cut.toFixed(3) + ' fill ' + a.fill.toFixed(3) + ' = the independent grid', { a: [a.cut, a.fill], g });
  ok(a.fill > 225 && a.cut > 225 && rel(a.net, 0, 1) , 'cut and fill both above the pad\'s 225 (slopes added)');
}

section('2  topsoil on the existing ground (the default measure: the bottom surface): the fill is there');
D = -Math.min(...site({ tpl: true }).terrainResults()[0].q.layers.map((L) => L.bottom));
ok(D > 0, 'the example topsoil layer is ' + D + ' deep');
{
  const p = site({ tpl: true }), a = basis(p, 'bottom').volumes(CELL), t = basis(p, 'top').volumes(CELL), g = grid(p, CELL, { depth: D });
  ok(a.fill > 1 && rel(a.fill, g.fill) && rel(a.cut, g.cut), 'bottom: cut ' + a.cut.toFixed(3) + ' fill ' + a.fill.toFixed(3) + ' = the grid of design - (ground - ' + D + '): ' + g.cut.toFixed(3) + ' / ' + g.fill.toFixed(3), { a: [a.cut, a.fill], g });
  ok(rel(a.fill - t.fill, a.cut - t.cut) && a.fill - t.fill > 0 && a.fill - t.fill <= D * a.area + 1e-9 && rel(a.net, t.net, 1e-9), 'the strip adds the same to cut and fill (' + (a.fill - t.fill).toFixed(3) + ', at most depth x area ' + (D * a.area).toFixed(1) + '), the net does not move');
  const rows = a.items.reduce((s, r) => ({ cut: s.cut + r.cut, fill: s.fill + r.fill }), { cut: 0, fill: 0 });
  ok(rel(rows.fill, a.fill, 1e-9) && rel(rows.cut, a.cut, 1e-9), 'the rows add up to the total');
  ok(a.items.every((r) => r.fill > 0), 'no row reads fill 0');
}

section('3  a road corridor on fill and a pad partly in cut, partly in fill, topsoil under all of it');
{
  const p = site({ tpl: true, corridor: true }), a = basis(p, 'bottom').volumes(CELL), t = basis(p, 'top').volumes(CELL), g = grid(p, CELL, { depth: D });
  ok(rel(a.fill, g.fill) && rel(a.cut, g.cut), 'total cut ' + a.cut.toFixed(2) + ' fill ' + a.fill.toFixed(2) + ' = the grid', { a: [a.cut, a.fill], g });
  const road = a.items.find((x) => /Road/.test(x.name)), pad = a.items.find((x) => x.id === 'p1');
  ok(road && road.fill > 1 && pad && pad.fill > 1 && pad.cut > 1, 'corridor fill ' + road?.fill.toFixed(1) + ', pad fill ' + pad?.fill.toFixed(1) + ' and cut ' + pad?.cut.toFixed(1));
  ok(rel(a.net, t.net, 1e-9), 'net the same as to the top surface');
  const none = basis(site({ corridor: true }), 'bottom').volumes(CELL);
  ok(rel(none.fill - t.fill, 0, 1e-9) && rel(none.cut - t.cut, 0, 1e-9), 'with no template, the top figures are these (nothing else moved)');
}

section('4  a template on the pad\'s outline: only the pad\'s cells are stripped');
{
  const p = site({ tpl: true, clip: { kind: 'pad', id: 'p1' } }), a = basis(p, 'bottom').volumes(CELL), t = basis(p, 'top').volumes(CELL);
  const g = grid(p, CELL, { depth: D, only: sq(40, 60, 70, 80) });
  ok(rel(a.fill, g.fill) && rel(a.cut, g.cut), 'cut ' + a.cut.toFixed(3) + ' fill ' + a.fill.toFixed(3) + ' = the grid', { a: [a.cut, a.fill], g });
  ok(rel(a.fill - t.fill, a.cut - t.cut) && a.fill - t.fill > 0 && a.fill - t.fill <= D * 600 + 1e-9 && rel(a.net, t.net), 'the strip adds ' + (a.fill - t.fill).toFixed(3) + ' to both (at most depth x the pad\'s area 600 = ' + (D * 600) + ')');
}

section('5  topsoil laid on the proposed surface (under the design): as it was');
{
  const p = site({ tpl: true, surface: 'fg', clip: { kind: 'pad', id: 'p1' }, slope: false }), a = basis(p, 'bottom').volumes(CELL), t = basis(p, 'top').volumes(CELL);
  ok(rel(t.fill - a.fill, D * 600) && rel(t.cut, a.cut), 'fill ' + a.fill.toFixed(3) + ' to the bottom, ' + t.fill.toFixed(3) + ' to the top: the layer (' + D + ' x 600) is taken out of the fill');
}

section('6  to the top surface there is no strip');
{
  const p = site({ tpl: true }), t = basis(p, 'top').volumes(CELL), n = basis(site(), 'top').volumes(CELL);
  ok(rel(t.cut, n.cut) && rel(t.fill, n.fill), 'the same cut and fill with or without the template');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
