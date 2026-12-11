#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** svgin.mjs — MW.310 SVGIN in Node: reading (sizes, shapes, transforms, <use>, groups, colors), what becomes which object (exact geometry), one undo step, a block, .svgz, the file round trip.
 *  node tools/cadcraft-test/svgin.mjs */
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const section = (s) => console.log('\n== ' + s);
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(a), Math.abs(b));
const I18n = await imp('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Doc } = await imp('doc.js');
const R = await imp('svgread.js'), S = await imp('svgin.js'), C = await imp('svgin-cmd.js');
const { readDxf, writeDxf } = await imp('dxf.js'), { writeDxf2000 } = await imp('dxf2000.js');
const { saveDwg } = await imp('dwg-save.js'), { importDwg } = await imp('dwg-import.js'), { readDwg } = await imp('dwg/read.js');
const svg = (body, attrs = 'width="100mm" height="50mm" viewBox="0 0 100 50"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const make = (body, o = {}, attrs) => { const data = R.readSvg(svg(body, attrs)); return { data, ...S.buildObjects(data, { k: 1, ...o }) }; };
const types = (r) => r.objects.map((o) => o.type).sort().join();

section('size and units');
{ const d = R.readSvg(svg('<rect width="100" height="50"/>')); ok(near(d.size.w, 100) && near(d.size.h, 50) && d.unit === 'file', 'width and height in mm with a viewBox: 100 x 50 mm', JSON.stringify(d.size));
  const i = R.readSvg(svg('<rect width="10" height="5"/>', 'width="10in" height="5in" viewBox="0 0 10 5"')); ok(near(i.size.w, 254) && near(i.size.h, 127), 'inches: 10 x 5 in = 254 x 127 mm');
  const p = R.readSvg(svg('<rect width="96" height="48"/>', 'viewBox="0 0 96 48"')); ok(near(p.size.w, 25.4) && p.unit === 'px', 'no real size: CSS pixels, 96 to the inch (25.4 mm)', JSON.stringify([p.size, p.unit]));
  const dd = R.readSvg(svg('<rect x="10" y="10" width="20" height="10"/>')); ok(near(dd.size.w, 20) && near(dd.size.h, 10), 'the size is what is drawn, not the page');
  ok(near(S.scaleFor({ width: 200 }, d, 1), 2) && near(S.scaleFor({ scale: 2 }, d, 25.4), 2 / 25.4) && near(S.scaleFor({}, d, 25.4), 1 / 25.4), 'a typed width, a typed scale, and the file\'s own size, in drawing units');
  ok(S.scaleFor({ width: -1 }, d, 1) === null && S.scaleFor({ scale: NaN }, d, 1) === null, 'a width or scale that is not above zero is refused'); }

section('which shape becomes which object');
{ ok(types(make('<rect width="20" height="10"/>')) === 'hatch,poly', 'a rectangle: a closed polyline and a solid hatch');
  const r = make('<rect width="20" height="10" fill="none" stroke="red"/>'); const p = r.objects[0];
  ok(types(r) === 'poly' && p.closed && p.pts.length === 4 && p.pts.every((q) => !q.b), 'with no fill: only the polyline, 4 corners, closed');
  const rr = make('<rect width="40" height="20" rx="4" fill="none" stroke="#000"/>');
  ok(types(rr) === 'poly' && rr.objects[0].closed && rr.objects[0].pts.filter((q) => q.b).length === 4, 'a rounded rectangle: one polyline with 4 arcs (bulges)', JSON.stringify(rr.objects[0].pts.length));
  const c = make('<circle cx="10" cy="10" r="5" fill="none" stroke="#000"/>').objects[0];
  ok(c.type === 'circle' && near(c.r, 5), 'a circle is a circle, radius 5');
  const l = make('<line x1="0" y1="0" x2="10" y2="5" stroke="#000"/>', {}).objects.find((o) => o.type === 'line');
  ok(l && near(l.x2 - l.x1, 10) && near(l.y2 - l.y1, -5), 'a line: y turned up (SVG y points down)', JSON.stringify(l));
  const pg = make('<polygon points="0,0 10,0 5,8" fill="none" stroke="#000"/>').objects[0]; ok(pg.type === 'poly' && pg.closed && pg.pts.length === 3, 'a polygon: a closed polyline, 3 points');
  const pl = make('<polyline points="0,0 10,0 5,8 9,9" fill="none" stroke="#000"/>').objects[0]; ok(pl.type === 'poly' && !pl.closed && pl.pts.length === 4, 'a polyline: open, 4 points');
  const el = make('<ellipse cx="30" cy="20" rx="12" ry="6" fill="none" stroke="#000"/>').objects[0];
  ok(el.type === 'ellipse' && near(Math.hypot(el.mx, el.my), 12) && near(el.ratio, 0.5) && near(el.t1 - el.t0, Math.PI * 2), 'an ellipse: major axis 12, ratio 0.5', JSON.stringify(el));
  const ar = make('<path d="M10 20 A10 10 0 0 1 30 20" fill="none" stroke="#000"/>').objects[0];
  ok(ar.type === 'arc' && near(ar.r, 10), 'a circular arc is an arc, radius 10', JSON.stringify(ar));
  const cu = make('<path d="M0 0 C 5 -10, 15 -10, 20 0" fill="none" stroke="#000"/>').objects[0];
  ok(cu.type === 'spline' && cu.degree === 3 && cu.ctrl.length === 4, 'a cubic curve: a spline of degree 3 on its 4 control points');
  const q = make('<path d="M0 0 Q 10 -10 20 0" fill="none" stroke="#000"/>').objects[0]; ok(q.type === 'spline' && q.degree === 2 && q.ctrl.length === 3, 'a quadratic curve: a spline of degree 2');
  const pa = make('<path d="M0 0 H10 V10 H0 Z M3 3 H7 V7 H3 Z" fill="#00f"/>'); ok(pa.counts.hatch === 1 && pa.objects.find((o) => o.type === 'hatch').loops.length === 2, 'a path with a hole: ONE hatch with two loops (even-odd)');
  const run = make('<path d="M0 0 L10 0 A5 5 0 0 1 15 5 L15 20" fill="none" stroke="#000"/>'); ok(types(run) === 'poly' && run.objects[0].pts.length === 4 && run.objects[0].pts.filter((q) => q.b).length === 1, 'lines and an arc that run on become one polyline with one bulge'); }

section('exact geometry');
{ // arc: start and end points and the side it bulges to, both turning directions
  const pt = (o) => o.pts;
  const A = make('<path d="M10 20 A10 10 0 0 1 30 20" fill="none" stroke="#000"/>', { k: 1 }).objects[0];   // sweep flag 1 = clockwise on screen = over the top in the file
  const midY = A.cy + A.r;   // in the drawing (y up) the upper half: the arc is counter-clockwise from the right end to the left end: a0 = 0, a1 = pi
  ok(near(A.a0, 0, 1e-9) && near(A.a1, Math.PI, 1e-9), 'the arc goes counter-clockwise from 0 to 180 degrees (the upper half)', JSON.stringify([A.a0, A.a1]));
  const B = make('<path d="M10 20 A10 10 0 0 0 30 20" fill="none" stroke="#000"/>', { k: 1 }).objects[0];
  ok(near(B.a0, Math.PI, 1e-9) && (near(B.a1, 0, 1e-9) || near(B.a1, 2 * Math.PI, 1e-9)), 'the other sweep flag: the lower half', JSON.stringify([B.a0, B.a1]));
  // an ellipse piece: the ends of the object equal the ends of the curve
  for (const [label, attrs] of [['an ellipse arc', '<path d="M10 20 A12 6 0 0 1 34 20" fill="none" stroke="#000"/>'], ['turned 30 degrees', '<path d="M10 20 A12 6 30 0 1 30 28" fill="none" stroke="#000"/>'], ['under a mirror', '<g transform="scale(-1,1)"><path d="M10 20 A12 6 0 0 0 34 20" fill="none" stroke="#000"/></g>'], ['under a skew', '<g transform="skewX(20)"><path d="M10 20 A12 6 0 1 1 34 24" fill="none" stroke="#000"/></g>']]) {
    const d = R.readSvg(svg(attrs)), q = d.items[0].curves[0], r = S.buildObjects(d, { k: 1 }), e = r.objects[0];
    ok(e.type === 'ellipse', label + ': an ellipse object');
    const at = (t) => { const ratio = e.ratio, mx = e.mx, my = e.my; return [e.cx + mx * Math.cos(t) - my * ratio * Math.sin(t), e.cy + my * Math.cos(t) + mx * ratio * Math.sin(t)]; };
    const s = R.ellAt(q, q.t0), f = R.ellAt(q, q.t1), a = at(e.t0), b = at(e.t1);
    const same = (p, o) => near(p[0], o[0], 1e-9) && near(p[1], o[1], 1e-9);
    ok((same(a, s) && same(b, f)) || (same(a, f) && same(b, s)), label + ': its two ends are the curve\'s two ends', JSON.stringify([a, b, s, f]));
    const mid = at((e.t0 + e.t1) / 2), qm = (same(a, s) ? R.ellAt(q, (q.t0 + q.t1) / 2) : R.ellAt(q, (q.t0 + q.t1) / 2));
    ok(same(mid, qm), label + ': and so is its middle (the same side of the ellipse)', JSON.stringify([mid, qm]));
    ok(e.t1 > e.t0 && e.t1 - e.t0 <= 2 * Math.PI + 1e-9, label + ': counter-clockwise range'); } }

section('transforms, groups, use, y up');
{ const r = make('<g transform="translate(10 5) rotate(90)"><line x1="0" y1="0" x2="10" y2="0" stroke="#000"/></g>');
  const l = r.objects.find((o) => o.type === 'line'); ok(near(Math.abs(l.y2 - l.y1), 10) && near(l.x2, l.x1), 'a rotated, moved group: the line turns 90 degrees', JSON.stringify(l));
  const u = make('<defs><circle id="c" cx="0" cy="0" r="2"/></defs><use href="#c" x="10" y="10" fill="none" stroke="#000"/><use href="#c" x="30" y="10" fill="none" stroke="#000"/>');
  ok(u.objects.filter((o) => o.type === 'circle').length === 2, '<use> places a shape twice');
  const top = make('<rect x="0" y="0" width="10" height="2" fill="none" stroke="#000"/><rect x="0" y="40" width="10" height="2" fill="none" stroke="#000"/>');
  const ys = top.objects.map((o) => o.pts[0].y); ok(ys[0] > ys[1], 'what is at the top of the file stays at the top');
  ok(top.objects.every((o) => o.pts.every((p) => p.x >= -1e-9 && p.y >= -1e-9)), 'the lower-left corner of what is drawn is at the insertion point (0, 0)');
  const at = S.buildObjects(top.data, { k: 2, at: { x: 100, y: 50 } }).objects[0]; ok(near(at.pts[0].x, 100) && near(at.pts[0].y, 50 + 42 * 2), 'scaled by 2 and moved to the click'); }

section('colors, layers, what is skipped');
{ const r = make('<g id="Walls"><rect width="10" height="10" fill="none" stroke="#ff0000"/></g><g id="a/b:c"><rect x="20" width="10" height="10" fill="none" stroke="rgb(0,128,255)"/></g><rect x="40" width="5" height="5" fill="none" stroke="black"/><rect x="50" width="5" height="5" fill="#ffffff"/>', { layers: true });
  ok(r.objects[0].color === '#ff0000' && r.objects[1].color === '#0080ff', 'colors come in as object colors (a hex and an rgb())', r.objects.map((o) => o.color).join());
  ok(r.objects[2].color === 7 && r.objects.at(-1).color === 7, 'black and white become color 7');
  ok(r.layerNames.join() === 'Walls,abc' && r.objects[0].layer === 'Walls' && r.objects[2].layer === '0', 'groups become layers (a bad character is dropped); a shape outside any group stays on the current layer', r.layerNames.join());
  const off = make('<g id="Walls"><rect width="10" height="10" fill="none" stroke="#f00"/></g>', {}); ok(off.objects[0].layer === '0' && off.layerNames.length === 0, 'with layers off everything is on the current layer');
  const f = make('<rect width="10" height="10" fill="#336699"/>'); ok(f.objects.find((o) => o.type === 'hatch').color === '#336699' && f.objects.find((o) => o.type === 'poly').color === '#336699', 'a filled shape with no stroke takes the fill color');
  const sk = R.readSvg(svg('<text x="1" y="5">hi</text><text>b</text><image href="x.png" width="5" height="5"/><linearGradient id="g"/><rect width="10" height="10" fill="url(#g)"/><g clip-path="url(#c)"><rect width="5" height="5"/></g><rect width="4" height="4" style="display:none"/>'));
  ok(sk.skipped.text === 2 && sk.skipped.image === 1 && sk.skipped.gradient === 1 && sk.skipped.clip === 1, 'text, a picture, a gradient fill and a clip are counted, not drawn', JSON.stringify(sk.skipped));
  ok(sk.items.length === 2, 'the shapes that can be drawn still come in (a hidden one does not)', String(sk.items.length)); }

section('errors');
{ for (const [txt, code] of [['<html></html>', 'svg.not_svg'], [svg('<g></g>'), 'svg.empty'], [svg('<path d="M 5 x"/>'), 'svg.empty'], ['not xml at all', 'svg.not_svg']]) { let m = ''; try { R.readSvg(txt); } catch (e) { m = e.message; } ok(m === code, JSON.stringify(txt.slice(0, 30)) + ' -> ' + code, m); }
  let m = ''; try { R.readSvg(svg('<path d="' + 'M0 0 L1 1 '.repeat(60000) + '"/>')); } catch (e) { m = e.message; } ok(m === 'svg.too_many', 'more than 50,000 pieces: refused in words', m);
  ok(C.svgError(new Error('svg.not_svg')) === 'That file is not an SVG drawing.' && C.svgError(new Error('svg.empty')).includes('no lines'), 'the error words come from the language file'); }

section('in a drawing: one undo step, loose or as a block, layers');
{ const body = '<g id="Walls"><rect width="40" height="20" fill="none" stroke="#f00"/><circle cx="10" cy="10" r="3" fill="none" stroke="#0f0"/></g><g id="Notes"><path d="M0 0 C 5 -10, 15 -10, 20 0" fill="none" stroke="#00f"/></g>';
  const data = R.readSvg(svg(body)); let d = new Doc(); d.meta.units = 'millimeters';
  const u0 = d.undoStack.length;
  const r = S.placeSvg(d, data, { k: 1, at: { x: 100, y: 200 }, layers: true });
  ok(r.ids.length === 3 && d.undoStack.length === u0 + 1, 'three objects, ONE undo step (the two new layers included)', JSON.stringify([r.ids.length, d.undoStack.length - u0]));
  ok(d.layers.has('Walls') && d.layers.has('Notes') && [...d.model.values()].find((e) => e.type === 'circle').layer === 'Walls', 'the groups became layers and hold their objects');
  const mnx = Math.min(...[...d.model.values()].filter((e) => e.type === 'poly').flatMap((e) => e.pts.map((p) => p.x))); ok(near(mnx, 100), 'placed at the insertion point', String(mnx));
  d.undo(); ok(d.model.size === 0 && !d.layers.has('Walls'), 'one undo takes the objects and the layers away'); d.redo(); ok(d.model.size === 3, 'redo');
  d = new Doc(); const rb = S.placeSvg(d, data, { k: 1, at: { x: 5, y: 6 }, layers: false, block: 'my logo.svg' });
  const ins = [...d.model.values()];
  ok(ins.length === 1 && ins[0].type === 'insert' && ins[0].block === 'my logo' && rb.blockName === 'my logo' && near(ins[0].x, 5) && d.blocks.get('my logo').entities.length === 3, 'as one block named after the file: one reference, 3 objects inside', JSON.stringify(rb.blockName));
  S.placeSvg(d, data, { k: 1, at: { x: 0, y: 0 }, block: 'my logo.svg' }); ok(d.blocks.has('my logo-2'), 'a second time the block gets a new name');
  const pts = d.blocks.get('my logo').entities.find((e) => e.type === 'poly').pts; ok(Math.min(...pts.map((p) => p.x)) >= -1e-9, 'inside the block the lower-left corner is at (0, 0)');
  d.undo(); ok(!d.blocks.has('my logo-2'), 'a block placement is one undo step too'); }

section('a zipped SVG, and the file round trip');
{ const text = svg('<rect width="20" height="10" fill="#f00" stroke="#00f"/>');
  const gz = new Uint8Array(zlib.gzipSync(Buffer.from(text)));
  ok((await C.svgTextOf(gz)) === text && (await C.svgTextOf(new TextEncoder().encode(text))) === text, '.svgz reads like .svg');
  let m = ''; try { await C.svgTextOf(new Uint8Array([0x1f, 0x8b, 1, 2, 3])); } catch (e) { m = e.message; } ok(m === 'svg.read', 'a broken zip is refused', m);
  const body = '<g id="L1"><rect width="40" height="20" rx="3" fill="#ff8800" stroke="#f00"/><circle cx="10" cy="10" r="3" fill="none" stroke="#0f0"/><ellipse cx="30" cy="10" rx="6" ry="3" fill="none" stroke="#00f"/><path d="M0 0 C 5 -10, 15 -10, 20 0" fill="none" stroke="#a0a"/><path d="M10 20 A10 10 0 0 1 30 20" fill="none" stroke="#0aa"/></g>';
  const d = new Doc(); S.placeSvg(d, R.readSvg(svg(body)), { k: 1, at: { x: 10, y: 20 }, layers: true });
  const kinds = (doc) => [...doc.model.values()].map((e) => e.type).sort().join();
  const want = kinds(d);
  for (const [label, read] of [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)], ...['2000', '2010', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' })])]) {
    let b; try { b = new Doc(); b.load(read()); } catch (err) { ok(false, label + ': reads', err.stack); continue; }
    const got = kinds(b);
    if (label === 'DXF R12') { ok(got.includes('circle') && got.includes('arc') && got.includes('poly'), label + ': circles, arcs and polylines come back (R12 has no ellipse, spline or fill: they come as polylines)', got); continue; }
    ok(got === want, label + ': the same kinds of objects come back', got + ' vs ' + want);
    const ell = [...b.model.values()].find((e) => e.type === 'ellipse'), spl = [...b.model.values()].find((e) => e.type === 'spline'), hat = [...b.model.values()].find((e) => e.type === 'hatch');
    ok(ell && near(ell.ratio, 0.5, 1e-6) && spl && spl.ctrl.length >= 4 && hat && hat.loops.length === 1 && b.layers.has('L1'), label + ': the ellipse, the spline, the hatch and the layer are kept', JSON.stringify([!!ell, !!spl, !!hat]));
  } }

section('thousands of paths');
{ const body = Array.from({ length: 6000 }, (_, i) => `<path d="M${i % 90} ${Math.floor(i / 90)} l1 0 l0 1 z" fill="none" stroke="#000"/>`).join('');
  const t0 = Date.now(), data = R.readSvg(svg(body, 'width="100mm" height="100mm" viewBox="0 0 100 100"')), d = new Doc();
  const r = S.placeSvg(d, data, { k: 1, at: { x: 0, y: 0 } });
  ok(r.ids.length === 6000 && d.undoStack.length === 1 && Date.now() - t0 < 15000, '6000 paths: 6000 polylines, one undo step, ' + (Date.now() - t0) + ' ms'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
