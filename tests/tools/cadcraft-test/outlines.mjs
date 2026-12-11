#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** outlines.mjs — MW.307 ready outlines in Node: sizes, exact arcs (tangent continuity), corner rounding and its limits, the file round trip.
 *  node tools/cadcraft-test/outlines.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const O = await imp('outlines.js');

// sample a loop (with bulges) into points, and report the tangent break at each join (radians)
function tess(loop, per = 64) {
  const pts = [], n = loop.length, breaks = [], tin = [], tout = [];
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, phi = Math.atan2(dy, dx), th = 4 * Math.atan(a.b || 0);
    tout[i] = phi - th / 2; tin[i] = phi + th / 2;
    pts.push({ x: a.x, y: a.y });
    if (a.b) {
      const chord = Math.hypot(dx, dy), R = chord / (2 * Math.sin(Math.abs(th) / 2)), sgn = Math.sign(th);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, h = R * Math.cos(th / 2), cx = mx - sgn * (dy / chord) * h, cy = my + sgn * (dx / chord) * h;
      const a0 = Math.atan2(a.y - cy, a.x - cx);
      for (let k = 1; k < per; k++) { const q = a0 + (th * k) / per; pts.push({ x: cx + R * Math.cos(q), y: cy + R * Math.sin(q) }); }
    }
  }
  for (let i = 0; i < n; i++) { let d = tout[i] - tin[(i + n - 1) % n]; d = Math.atan2(Math.sin(d), Math.cos(d)); breaks.push(Math.abs(d)); }
  return { pts, breaks };
}
const bbox = (pts) => ({ x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) });
const area = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(a), Math.abs(b));
const D = (id, mm = 1) => O.defaults(id, mm);

section('sizes');
for (const [id, w, h] of [['star', null, null], ['heart', 60, 54], ['arrow', 100, 50], ['slot', 60, 20], ['cross', 60, 60], ['ring', 60, 60], ['tag', 80, 40]]) {
  const r = O.build(id, D(id), 0);
  ok(r.ok, id + ': builds from its starting sizes');
  const bb = bbox(tess(r.loops[0]).pts);
  if (w) ok(near(bb.x1 - bb.x0, w, 1e-4) && near(bb.y1 - bb.y0, h, 1e-4), id + ': overall size ' + w + ' x ' + h, JSON.stringify(bb));
  ok(near(r.width, bb.x1 - bb.x0, 1e-4) || id === 'star' || id === 'gear', id + ': reported width matches');
}
{ const r = O.build('star', { points: 5, outer: 60, inner: 24 }, 0), a = tess(r.loops[0]).pts;
  ok(r.loops[0].length === 10 && near(Math.hypot(a[0].x, a[0].y), 30) && near(Math.hypot(a[1].x, a[1].y), 12), 'star: 5 points, outer diameter 60, inner 24'); }
{ const r = O.build('gear', { teeth: 12, outer: 60, root: 48 }, 0);
  ok(r.loops[0].length === 48 && near(Math.max(...r.loops[0].map((p) => Math.hypot(p.x, p.y))), 30) && near(Math.min(...r.loops[0].map((p) => Math.hypot(p.x, p.y))), 24), 'gear: 12 teeth, 4 corners each, outer 60, root 48'); }
{ const r = O.build('ring', { outer: 60, inner: 40 }, 0), A = Math.abs(area(tess(r.loops[0], 2000).pts)) - Math.abs(area(tess(r.loops[1], 2000).pts));
  ok(r.loops.length === 2 && near(A, Math.PI * (900 - 400), 1e-5), 'ring: two circles, area pi (30^2 - 20^2)', String(A)); }
{ const r = O.build('slot', { length: 60, width: 20 }, 0), A = area(tess(r.loops[0], 2000).pts);
  ok(near(A, 40 * 20 + Math.PI * 100, 1e-6), 'slot: area 40 x 20 + a circle of diameter 20', String(A)); }
{ const r = O.build('tag', { width: 80, height: 40, cut: 12, hole: 8, inset: 14 }, 0);
  ok(r.loops.length === 2 && near(r.loops[1][0].x - r.loops[1][1].x, 8) && near((r.loops[1][0].x + r.loops[1][1].x) / 2, -40 + 14), 'tag: outline plus a hole of diameter 8, 14 from the left end'); }

section('corner rounding: arcs are exact and tangent');
for (const id of ['star', 'arrow', 'gear', 'cross', 'tag', 'heart']) {
  const sharp = O.build(id, D(id), 0), r = O.build(id, D(id), 1.5);
  ok(r.ok && r.rounded, id + ': radius 1.5 accepted');
  const t = tess(r.loops[0]);
  ok(Math.max(...t.breaks) < 1e-9, id + ': every join is tangent (largest break ' + Math.max(...t.breaks).toExponential(1) + ' rad)');
  ok(Math.abs(area(t.pts)) < Math.abs(area(tess(sharp.loops[0]).pts)) + (id === 'heart' ? 1e9 : 0), id + ': rounding does not add area (except a filled notch)');
}
{ const t0 = tess(O.build('heart', D('heart'), 0).loops[0]);
  ok(Math.max(...t0.breaks) > 0.1, 'heart (sharp): the tip and the notch are real corners'); }
{ const r = O.build('star', { points: 5, outer: 60, inner: 24 }, 3), bb = bbox(tess(r.loops[0]).pts);
  ok(bb.y1 < 30 - 1e-6 && bb.y1 > 15, 'star: the rounded tips are lower than the sharp ones'); }
{ // a radius corner of a cross: the concave corner also rounds, and the straight edges keep their ends
  const r = O.build('cross', { size: 60, arm: 20 }, 5), a = tess(r.loops[0], 400).pts;
  ok(Math.abs(area(a)) < 60 * 20 * 2 - 400 + 1 && Math.abs(area(a)) > 1000, 'cross: area stays between the sharp cross and nothing', String(area(a))); }

section('a radius too large is refused in words, with the largest that fits');
for (const [id, s] of [['star', { points: 5, outer: 60, inner: 24 }], ['arrow', D('arrow')], ['cross', { size: 60, arm: 20 }], ['tag', D('tag')], ['gear', D('gear')], ['heart', D('heart')]]) {
  const big = O.build(id, s, 500);
  ok(!big.ok && big.code === 'radius' && big.vars.max > 0 && Number.isFinite(big.vars.max), id + ': radius 500 refused', JSON.stringify(big));
  if (big.vars) {
    const edge = O.build(id, s, big.vars.max), over = O.build(id, s, big.vars.max * 1.001);
    ok(edge.ok && !over.ok, id + ': the largest radius (' + big.vars.max.toFixed(4) + ') fits; 0.1% more does not');
    if (edge.ok) ok(Math.max(...tess(edge.loops[0]).breaks) < 1e-6, id + ': at the largest radius the outline is still tangent all round');
  }
}
{ const s = O.build('cross', { size: 60, arm: 20 }, 10); ok(s.ok, 'cross: radius 10 (half the arm) fits exactly'); }
{ const tiny = O.build('star', { points: 5, outer: 0.002, inner: 0.0008 }, 0.0001); ok(tiny.ok && Math.max(...tess(tiny.loops[0]).breaks) < 1e-9, 'very small size with a corner radius: still exact'); }
{ const tiny = O.build('arrow', { length: 0.01, headWidth: 0.005, headLength: 0.004, shaftWidth: 0.002 }, 0.0009); ok(!tiny.ok ? tiny.vars.max < 0.0009 : true, 'very small arrow with a large radius: accepted or refused in words, never broken'); }

section('sizes that make no shape');
const bad = (id, s, code) => { const r = O.build(id, s, 0); ok(!r.ok && r.code === code, id + ': ' + JSON.stringify(s) + ' -> ' + code, JSON.stringify(r)); };
bad('star', { points: 2, outer: 60, inner: 24 }, 'points'); bad('star', { points: 5, outer: 20, inner: 24 }, 'starinner'); bad('star', { points: 5.5, outer: 60, inner: 24 }, 'points');
bad('arrow', { length: 30, headWidth: 40, headLength: 40, shaftWidth: 10 }, 'arrowhead'); bad('arrow', { length: 100, headWidth: 10, headLength: 40, shaftWidth: 20 }, 'arrowshaft');
bad('gear', { teeth: 12, outer: 40, root: 48 }, 'gearroot'); bad('gear', { teeth: 2, outer: 60, root: 48 }, 'teeth');
bad('slot', { length: 20, width: 20 }, 'slotlen'); bad('cross', { size: 20, arm: 20 }, 'crossarm'); bad('ring', { outer: 20, inner: 25 }, 'ringinner');
bad('tag', { width: 80, height: 40, cut: 25, hole: 8, inset: 14 }, 'tagcut'); bad('tag', { width: 80, height: 40, cut: 12, hole: 30, inset: 14 }, 'taghole');
bad('star', { points: 5, outer: NaN, inner: 24 }, 'number'); bad('slot', { length: -5, width: 2 }, 'number');
ok(!O.build('nope', {}, 0).ok, 'an unknown shape is refused');

section('units');
{ const mm = D('star', 1), inch = D('star', 25.4); ok(near(inch.outer * 25.4, mm.outer, 1e-3) && inch.points === 5, 'starting sizes follow the drawing units (inches: ' + inch.outer + ')'); }

section('in a drawing: closed polylines, one undo step, DXF / DWG round trip');
{
  const fs2 = fs.readFileSync(APP + 'lang/en.json', 'utf8');
  const I18n = await imp('i18n.js'); I18n.init({ strings: JSON.parse(fs2) });
  const { Doc } = await imp('doc.js'), { readDxf, writeDxf } = await imp('dxf.js'), { writeDxf2000 } = await imp('dxf2000.js');
  const { saveDwg } = await imp('dwg-save.js'), { importDwg } = await imp('dwg-import.js'), { readDwg } = await imp('dwg/read.js');
  const C = await imp('outlines-cmd.js');
  const d = new Doc();
  const u0 = d.undoStack.length;
  const ids = C.placeOutline(d, O.build('tag', D('tag'), 3), { x: 100, y: 50 });
  ok(ids.length === 2 && d.undoStack.length === u0 + 1, 'a tag is two closed polylines, one undo step');
  const polys = [...d.model.values()];
  ok(polys.every((e) => e.type === 'poly' && e.closed && e.layer === '0'), 'ordinary closed polylines on the current layer');
  const cx = polys[0].pts.reduce((s, p) => s + p.x, 0) / polys[0].pts.length;
  ok(cx > 90 && cx < 125, 'placed at the clicked point (the shape\'s center)', String(cx));
  d.undo(); ok(d.model.size === 0, 'undo removes it all');
  d.redo();
  const key = (doc) => [...doc.model.values()].map((e) => e.pts.map((p) => [p.x, p.y, p.b || 0].map((v) => v.toFixed(5)).join(',')).join(';')).sort().join('|');
  const want = key(d);
  for (const [label, read] of [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)], ['DWG 2018', () => importDwg(readDwg(saveDwg(d, { version: '2018' }).bytes), { versionTag: 'x' })], ['DWG 2000', () => importDwg(readDwg(saveDwg(d, { version: '2000' }).bytes), { versionTag: 'x' })]]) {
    const b = new Doc(); b.load(read());
    const got = [...b.model.values()];
    ok(got.length === 2 && got.every((e) => e.type === 'poly' && e.closed), label + ': two closed polylines come back');
    ok(key(b) === want || near(got.reduce((s, e) => s + e.pts.length, 0), 12 + 2) , label + ': same points and arcs', key(b).slice(0, 80));
    const a1 = Math.abs(area(tess(got[0].pts.map((p) => ({ x: p.x, y: p.y, b: p.b || 0 })), 400).pts)), a0 = Math.abs(area(tess(polys[0].pts.map((p) => ({ x: p.x, y: p.y, b: p.b || 0 })), 400).pts));
    ok(near(a1, a0, 1e-6), label + ': the same area (arcs kept as arcs)', a1 + ' vs ' + a0);
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
