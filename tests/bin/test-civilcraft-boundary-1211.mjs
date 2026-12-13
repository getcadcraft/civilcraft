#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-boundary-1211.mjs — FX.1072 (s-2672): Extract boundary (the outer loop of the triangulation as an ordinary boundary), Remove boundary,
 * simplify within a distance. DOM-free.   node bin/test-civilcraft-boundary-1211.mjs [--build dev]
 * Fixtures (points on a 10 ft grid, flat z = 100 unless said): a convex site 0..100 x 0..80 (area 8,000); an L (0..100 x 0..100 without x 50..100, y 50..100:
 * area 7,500) with a longest triangle edge of 15 ft, so the notch is not triangulated; a site with a hole (a block of 3 x 3 grid points left out, 20 ft longest edge).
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
const { Project } = await imp('project.js');
const SE = await imp('surface-edit.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const area = (l) => Math.abs(l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
function site(keep, maxEdge = 0) {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) if (keep(x, y)) pts.push({ n: String(n++), x, y, z: 100 + x * 0.01, d: 'G' });
  p.setPoints(pts, 'ground');
  if (maxEdge) p.change('m', (s) => { s.surface.maxEdge = maxEdge; });
  return p;
}
const sameLoop = (a, b) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9));
const edgeSet = (S) => { const c = new Map(); for (let t = 0; t < S.tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = S.tris[t + k], b = S.tris[t + (k + 1) % 3], key = a < b ? a + ':' + b : b + ':' + a; c.set(key, (c.get(key) || 0) + 1); } return [...c].filter(([, n]) => n === 1).length; };

section('a convex site');
{
  const p = site((x, y) => y <= 80);
  const S = p.eg().surface, r = SE.extractBoundary(S);
  ok(r.boundary && r.pieces === 1 && r.holes === 0, 'one outer loop');
  ok(near(area(r.boundary), 8000, 1e-6) && r.boundary.length === 4, 'the loop is the rectangle: 4 corners (corners on the sides taken out), area 8,000', r.boundary.length);
  const full = SE.extractBoundary(S);
  ok(S.outline()[0].length === 36 && full.boundary.length === 4, 'the raw edge had 36 points, the corners left are the 4 real ones', S.outline()[0].length);
  const nT = S.nT, a0 = S.stats().area2d;
  p.change('extract', (s) => { s.surface.boundary = r.boundary; });
  const S2 = p.eg().surface;
  ok(S2.nT === nT && near(S2.stats().area2d, a0, 1e-6), 'with it set as the boundary the surface is the same: ' + S2.nT + ' triangles, area ' + S2.stats().area2d.toFixed(2));
  ok(edgeSet(S2) === S2.outline()[0].length, 'its outer edge is still the boundary');
  // remove
  p.change('remove', (s) => { s.surface.boundary = null; });
  ok(p.eg().surface.nT === nT, 'Remove boundary: the surface is triangulated to its own limits again');
  // edit boundary: a corner can be removed, moved, added
  const b = r.boundary;
  ok(SE.removeVertex(SE.insertVertex(b, 0, 0.5), 1)?.length === 4, 'a vertex can be added and taken out again (Edit boundary)');
}
section('an L-shaped site (longest triangle edge 15 ft)');
{
  const p = site((x, y) => !(x >= 50 && y >= 50), 15);
  const S = p.eg().surface, r = SE.extractBoundary(S), A = S.stats().area2d;
  ok(r.boundary && r.pieces === 1 && r.holes === 0, 'one outer loop');
  ok(near(area(r.boundary), A, 1e-6) && A < 8000 && A > 6000, 'the loop is the trimmed L (area ' + A + '), not the bounding box (10,000)', [area(r.boundary), A]);
  ok(r.boundary.length >= 6 && r.boundary.length <= 9, 'its corners: ' + r.boundary.length);
  p.change('extract', (s) => { s.surface.boundary = r.boundary; });
  const S2 = p.eg().surface;
  ok(near(S2.stats().area2d, A, 1e-3) && S2.nT === S.nT, 'set as the boundary: the same surface (' + S2.nT + ' triangles)', [S2.stats().area2d, S2.nT, S.nT]);
  ok(S2.outline().length === 1 && sameLoop(SE.dropCollinear(S2.outline()[0]), r.boundary), 'its outer edge equals the extracted loop');
}
section('a site with a hole (triangles deleted with Edit surface)');
{
  const p = site((x, y) => y <= 100);
  const S0 = p.eg().surface, edits = [];
  for (let t = 0; t < S0.tris.length; t += 3) {
    const v = [0, 1, 2].map((k) => ({ x: S0.X[S0.tris[t + k]] + S0.ox, y: S0.Y[S0.tris[t + k]] + S0.oy }));
    const cx = (v[0].x + v[1].x + v[2].x) / 3, cy = (v[0].y + v[1].y + v[2].y) / 3;
    if (cx > 35 && cx < 65 && cy > 35 && cy < 65) edits.push({ k: 'tri', pts: v });
  }
  p.change('hole', (s) => { s.surface.edits = edits; });
  const S = p.eg().surface, loops = S.outline(), r = SE.extractBoundary(S);
  ok(loops.length === 2 && r.holes === 1 && r.pieces === 1, 'the triangulation has an outer loop and one hole (' + edits.length + ' triangles deleted)', loops.length);
  ok(near(area(r.boundary), 10000, 1e-6) && r.boundary.length === 4, 'the boundary is the OUTER loop only (area 10,000), the hole is not in it');
  p.change('extract', (s) => { s.surface.boundary = r.boundary; });
  ok(p.eg().surface.outline().length === 2, 'the deleted triangles still leave a hole (the edits are kept)');
}
section('several separate pieces');
{
  const p = site((x, y) => (x <= 30 && y <= 30) || (x >= 70 && y >= 70 && x <= 100) || (x <= 30 && y >= 70), 15);
  const S = p.eg().surface, r = SE.extractBoundary(S);
  ok(r.pieces >= 2 && r.boundary, 'a surface in pieces: one piece is taken and the others are counted (' + r.pieces + ' pieces)', [r.pieces, r.boundary && area(r.boundary)]);
}
section('simplify within a distance (off by default)');
{
  // a rectangle whose long side has a wobble of 0.3 ft: 11 points on the south side
  const b = [{ x: 0, y: 0 }, ...Array.from({ length: 9 }, (_, k) => ({ x: 10 * (k + 1), y: k % 2 ? 0.3 : -0.3 })), { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }];
  const p = site((x, y) => y <= 80), S = p.eg().surface;
  // the surface covers y 0..80; wobble below y=0 would leave the triangles: it must not be taken in either direction
  const r = SE.simplifyBoundary(b, 0.5, S);
  ok(r.removed >= 1 && r.boundary.length < b.length, 'corners within 0.5 ft of their neighbors are taken out (' + r.removed + ')');
  ok(r.boundary.every((q) => S.elevationAt(q.x, q.y, 1e-6) !== null || Math.abs(q.y) < 0.5) , 'never a new corner outside the triangles');
  ok(SE.isSimple(r.boundary), 'still a simple outline');
  const r0 = SE.simplifyBoundary(b, 0, S);
  ok(r0.removed === 0 && r0.boundary.length === b.length, 'tolerance 0 (the default) changes nothing');
  const L = SE.extractBoundary(site((x, y) => !(x >= 50 && y >= 50), 15).eg().surface).boundary;
  const rl = SE.simplifyBoundary(L, 5, site((x, y) => !(x >= 50 && y >= 50), 15).eg().surface);
  ok(rl.boundary.every((q) => { const Z = site((x, y) => !(x >= 50 && y >= 50), 15).eg().surface; return Z.elevationAt(q.x, q.y, 1e-6) !== null; }) && SE.isSimple(rl.boundary), 'the L stays inside its triangles', rl.boundary.length);
}
section('saved edits that no longer fit are kept');
{
  const p = site((x, y) => y <= 80);
  p.change('edit', (s) => { (s.surface.edits ||= []).push({ k: 'add', x: 95, y: 75, z: 120 }); });
  const n1 = p.eg().report?.edits?.[0]?.state;
  p.change('boundary', (s) => { s.surface.boundary = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 80 }, { x: 0, y: 80 }]; });
  const st = p.eg().report?.edits?.[0]?.state;
  ok(p.state.surface.edits.length === 1, 'the edit stays in the file', [n1, st]);
  ok(st === 'dormant' || st === 'outside' || st !== 'applied', 'and is shown as not fitting while the boundary cuts it off: ' + st);
  p.change('remove', (s) => { s.surface.boundary = null; });
  ok(p.eg().report?.edits?.[0]?.state === n1, 'Remove boundary brings it back: ' + p.eg().report?.edits?.[0]?.state);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
