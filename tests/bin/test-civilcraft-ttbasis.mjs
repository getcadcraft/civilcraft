#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-ttbasis.mjs — CivilCraft 0.12, pass 163 (#2116): the bottom of a terrain template's layers is part of the bottom
 * surface cut and fill are measured to, like a corridor template's components: in the cross sections' table and in the grid
 * earthwork volumes; top-surface volumes are as before. DOM-free.
 *
 *   node bin/test-civilcraft-ttbasis.mjs [--build dev]
 *
 * Every number is worked by hand in the comment above its check. The ground is flat at 100; the pad is 40 × 40 at 102.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const MC = await imp('model-cut.js');
const TP = await imp('templates.js');
const S3 = await imp('site3d.js');
const S3T = await imp('site3d-templates.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const shoelace = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.o * q.z - q.o * p.z; }, 0) / 2);

function site(surface = 'fg', clip = { kind: 'pad', id: 'p1' }) {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  const topsoil = TP.exampleTemplates('ft').find((x) => x.kind === 'terrain' && /topsoil/.test(x.name));
  p.change('all', (s) => {
    s.pads.push({ id: 'p1', name: 'Pad', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 });
    s.templates = [{ ...TP.cleanTemplate(JSON.parse(JSON.stringify(topsoil)), 'ft'), id: 'tp1', source: 'project' }];
    s.terrainTemplates = [{ id: 'tt1', name: 'Topsoil', tpl: 'tp1', surface, clip }];
    // a sample line wholly inside the pad: x 45 to 75 along y = 60 (stations 0..30), a section every 10, 40 each side (the pad is 40 wide)
    s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 45, y: 60, r: 0 }, { x: 75, y: 60, r: 0 }], pvis: [], sampling: { step: 10, left: 40, right: 40, extra: [] }, corridor: null });
  });
  return p;
}
const basis = (p, b) => { p.setDisplay('secBasis', b); return p; };
const CELL = 1;   // the pad's corners are whole feet: every 1 ft cell is wholly in or out of it, so the grid counts the pad exactly

section('Flat ground 100, a pad at 102 (40 x 40), topsoil 0.5 ft deep on the pad (laid on the pad surface)');
{
  const p = site('fg'), a = p.state.alignments[0];
  // by hand: the layer's bottom is 101.5, so measured to it the fill over the pad is 1.5 high, not 2: 0.5 x 1600 = 800 less
  const top = basis(p, 'top').volumes(CELL), bot = basis(p, 'bottom').volumes(CELL);
  ok(near(top.fill - bot.fill, 0.5 * 1600, 1e-6) && near(top.cut, bot.cut, 1e-9), 'grid fill: to the top ' + top.fill.toFixed(2) + ', to the bottom ' + bot.fill.toFixed(2) + ': 800 less = depth 0.5 x area 1600', { top: top.fill, bot: bot.fill });
  const rowT = top.items.find((x) => x.id === 'p1'), rowB = bot.items.find((x) => x.id === 'p1');
  ok(near(rowT.fill - rowB.fill, 800, 1e-6) && near(bot.items.reduce((s, r) => s + r.fill, 0), bot.fill, 1e-6), 'the pad\'s own row follows, and the rows add up to the total');
  // the sections: at each one the layer is 40 wide (the pad) and 0.5 deep: 20 less fill area; over the 30 ft between the first and last, 600 less volume
  const sT = basis(p, 'top').sections(a), sB = basis(p, 'bottom').sections(a);
  ok(sT.sections.length === 4 && sB.sections.length === 4, 'four sections 45, 55, 65, 75');
  ok(sT.sections.every((s, i) => near(s.fill - sB.sections[i].fill, 20, 1e-9)) && sT.sections.every((s, i) => near(s.cut, sB.sections[i].cut, 1e-9)), 'each section\'s fill area is 20 less to the bottom (0.5 x 40)', sT.sections.map((s, i) => s.fill - sB.sections[i].fill));
  ok(near(sT.totals.fill - sB.totals.fill, 0.5 * 40 * 30, 1e-9), 'the section table\'s volume is 600 less = depth 0.5 x width 40 x length 30 (' + sT.totals.fill.toFixed(1) + ' to ' + sB.totals.fill.toFixed(1) + ')');
  ok(sB.sections.every((s) => near(s.fillTop, s.fill + 20, 1e-9)) && sT.sections.every((s, i) => near(s.fillTop, sB.sections[i].fillTop, 1e-9)), 'cutTop / fillTop stay the top surface\'s in both');
  ok(sT.sections.every((s) => s.basis === s.design) && sB.sections.every((s) => s.basis !== s.design), 'the basis line is drawn only when measured to the bottom');
  // the top surface is as it was before there was a template at all
  const none = site('fg'); none.change('none', (s) => { delete s.terrainTemplates; });
  const n0 = basis(none, 'top').volumes(CELL), ns = basis(none, 'top').sections(none.state.alignments[0]);
  ok(near(n0.fill, top.fill, 1e-9) && near(ns.totals.fill, sT.totals.fill, 1e-9), 'top-surface volumes are the same with or without the template');
  const nb = basis(none, 'bottom').volumes(CELL);
  ok(near(nb.fill, top.fill, 1e-9), 'no template, bottom basis: nothing changes');
  // the grid and the section table agree on the layer: depth x width x length / depth x area of the same pad
  ok(near((top.fill - bot.fill) / 1600, (sT.totals.fill - sB.totals.fill) / (40 * 30), 1e-9), 'both say 0.5 ft of the template is taken out of the fill');
}

section('The template laid on the existing ground under the pad');
{
  const p = site('eg'), a = p.state.alignments[0];
  // 2026-12-09 (#2593): the layer is the 0.5 under the ground (100 to 99.5): it is STRIPPED, a cut of 0.5 x 1600 = 800, and the 2.5 high pad is built on the
  // stripped ground, so the fill grows by the same 800 (before this date the fill under the pad read 0: the surface was capped at the stripped ground)
  const top = basis(p, 'top').volumes(CELL), bot = basis(p, 'bottom').volumes(CELL);
  ok(near(bot.fill - top.fill, 800, 1e-6) && near(bot.cut - top.cut, 800, 1e-6) && near(bot.net, top.net, 1e-6), 'to the bottom the fill and the cut are both 800 more (the strip), the net is the same (' + top.fill.toFixed(0) + ' to ' + bot.fill.toFixed(0) + ')', { top: [top.cut, top.fill], bot: [bot.cut, bot.fill] });
  const rowT = top.items.find((x) => x.id === 'p1'), rowB = bot.items.find((x) => x.id === 'p1');
  ok(near(rowB.fill - rowT.fill, 800, 1e-6) && near(bot.items.reduce((s, r) => s + r.fill, 0), bot.fill, 1e-6), 'the pad\'s own row follows, and the rows add up to the total');
  const sB = basis(p, 'bottom').sections(a), sT = basis(p, 'top').sections(a);
  // the 2:1 fill slopes outside the pad (4 ft wide each side, 2 high: 4 each... 0.5 x 4 x 2 = 4 per side) are no part of the pad's layer
  ok(sB.sections.every((s) => near(s.cut, 0.5 * 40, 1e-9) && near(s.fill, 2.5 * 40 + 8, 1e-9)), 'each section: the stripped topsoil is a cut of 20 (0.5 x 40), fill 2.5 x 40 + the two slopes (8) = 108', sB.sections.map((s) => [s.cut, s.fill]));
  ok(sB.sections.every((s) => near(s.fill - s.cut, 88, 1e-9)), 'cut and fill still net to the top surface\'s 88');
  ok(sT.sections.every((s) => near(s.fill, 88, 1e-9) && near(s.cut, 0, 1e-9)), 'to the top: 88 of fill (2 x 40 + the slopes 8), no cut, as before', sT.sections.map((s) => [s.cut, s.fill]));
}

section('A template with no shape (the whole ground) and one with a shape that does not reach the pad');
{
  const p = site('fg', { kind: 'parcel', id: 'zz' }); // the shape is gone: nothing is laid, nothing changes
  const t = basis(p, 'top').volumes(CELL), b = basis(p, 'bottom').volumes(CELL);
  ok(near(t.fill, b.fill, 1e-9), 'a template whose shape is gone changes nothing');
  const w = site('fg', null);
  const tw = basis(w, 'top').volumes(CELL), bw = basis(w, 'bottom').volumes(CELL);
  ok(near(tw.net - bw.net, 0.5 * tw.area, 1e-6) && tw.area > 1600, 'no shape: the layer runs under the whole surface, counted inside the daylight lines (pad and slopes): depth 0.5 x the graded area ' + tw.area.toFixed(1) + ' (net: fill less cut)', tw.net - bw.net);
}

section('The first volumes() call: two outlines far apart, total = the rows (a JIT miscompile in the browser gave one pad only)');
{
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('two', (s) => { s.pads.push({ id: 'p1', name: 'A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'B', pts: sq(120, 40, 160, 80), z: 104, cut: 2, fill: 2 }); });
  const v = p.volumes(1), sum = v.items.reduce((s, r) => s + r.fill, 0);
  ok(near(v.fill, sum, 1e-6) && v.items.length === 2 && v.fill > 13000, 'the first call: total ' + v.fill.toFixed(2) + ' = the two rows ' + sum.toFixed(2));
  ok(near(v.items[1].fill - v.items[0].fill, 9226.656762407853 - 3873.53581613555, 1e-6), 'Pad B (4 high) fills more than Pad A (2 high), by the amounts worked out');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
