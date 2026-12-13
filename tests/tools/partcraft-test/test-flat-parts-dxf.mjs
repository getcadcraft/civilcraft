#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-flat-parts-dxf.mjs — MW.343 lane 1: Flat parts as DXF (flat-parts-dxf.js) on the mesh kernel, in Node with manifold-3d.
 * A plywood panel 100 x 60 x 12 with a finger notch, a 10 mm through hole, a 3 mm pocket and a pocket 5 deep with a hole in its floor;
 * a knob (a cone) is left out; equal panels are written once with their quantity; the DXF is read back with the shipped reader.
 *   node tools/partcraft-test/test-flat-parts-dxf.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const FP = await import(DEV + 'flat-parts-dxf.js'), DX = await import(DEV + 'dxfread/dxf-model.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const START = 'start';

/** the panel: 100 x 60 x 12, a 20 x 10 notch in a corner, a hole d10, a pocket 40 x 20 x 3, a pocket 20 x 20 x 5 with a d6 hole through its floor */
function panel(name = 'Side') {
  const part = P.newPart(name);
  const a = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [100, 60]));
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 12 });
  const top = (draw) => sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, draw);
  const cut = (sk, depth) => P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', depth });
  cut(top((s) => S.addRect(s, [0, 0], [20, 10])), 12);
  cut(top((s) => S.addCircle(s, [30, 40], 5)), 12);
  cut(top((s) => S.addRect(s, [50, 10], [90, 30])), 3);
  const p5 = top((s) => S.addRect(s, [60, 38], [80, 58]));
  cut(p5, 5);
  const h = top((s) => S.addCircle(s, [70, 48], 3));
  cut(h, 12);
  return part;
}
const knob = () => {
  const part = P.newPart('Knob');
  const s = sketchOn(part, { kind: 'base', name: 'front' }, (sk) => { S.addLine(sk, [0, -5], [0, 35], { construction: true }); S.addLine(sk, [0, 0], [15, 0]); S.addLine(sk, [15, 0], [5, 30]); S.addLine(sk, [5, 30], [0, 30]); S.addLine(sk, [0, 30], [0, 0]); });
  P.addFeature(part, 'revolve', { sketch: s.id, angle: 360 });
  return part;
};
const build = (part) => K.regenerate(part, M);
const okAll = (r) => r && [...r.results.values()].every((x) => x.status === 'ok');
const read = (text) => DX.readDxfModel(text);
const ents = (model) => { const out = []; const walk = (o) => { if (!o) return; if (Array.isArray(o)) o.forEach(walk); else if (o.type) out.push(o); else for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v); }; walk(model.blocks); walk(model.entities); return out; };

section('detect');
const rP = build(panel());
ok(okAll(rP), 'the panel builds');
const fl = FP.flatOf(rP.mesh);
ok(!fl.why && near(fl.thickness, 12, 1e-6), 'a flat part: thickness 12 (' + (fl.why || fl.thickness) + ')');
ok(near(fl.w, 100, 1e-6) && near(fl.h, 60, 1e-6), 'size 100 x 60');
const rK = build(knob());
ok(okAll(rK), 'the knob builds');
ok(FP.flatOf(rK.mesh).why === 'curved' || FP.flatOf(rK.mesh).why === 'few', 'a turned knob is not flat: ' + FP.flatOf(rK.mesh).why);

section('one panel');
const one = FP.flatDxf(rP, { units: 'mm' });
ok(one.files && one.files.length === 1 && near(one.w, 100, 1e-6) && near(one.h, 60, 1e-6), 'one file 100 x 60, no back file (no pockets on the back)');
const txt = one.files[0].text, model = read(txt);
const E = ents(model);
if (VERBOSE) console.log(E.map((e) => e.type + " " + e.layer + " " + (e.radius ?? e.vertices?.length) + " " + (e.center ? JSON.stringify(e.center) : JSON.stringify((e.vertices || []).map((v) => [v.x, v.y])))).join("\n"));
const layers = new Set(E.map((e) => e.layer));
ok(layers.has('CUT') && layers.has('POCKET_3.00') && layers.has('POCKET_5.00'), 'layers CUT, POCKET_3.00, POCKET_5.00: ' + [...layers].join(','));
const circles = E.filter((e) => /circle/i.test(e.type));
const cutCircles = circles.filter((e) => e.layer === 'CUT');
ok(cutCircles.length === 2 && cutCircles.some((c) => near(c.radius ?? c.r, 5, 1e-3)) && cutCircles.some((c) => near(c.radius ?? c.r, 3, 1e-3)), 'both holes are CIRCLE entities on CUT (r5 and the floor hole r3)');
const polys = E.filter((e) => /poly/i.test(e.type));
const area = (p) => { const v = p.vertices || p.points || []; let s = 0; for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; s += (a.x ?? a[0]) * (b.y ?? b[1]) - (b.x ?? b[0]) * (a.y ?? a[1]); } return Math.abs(s) / 2; };
const cut = polys.filter((e) => e.layer === 'CUT');
ok(cut.length === 1 && near(area(cut[0]), 100 * 60 - 20 * 10, 0.01), 'the outline is one closed polyline, area 5800 (face area less the notch)');
const p3 = polys.filter((e) => e.layer === 'POCKET_3.00'), p5 = polys.filter((e) => e.layer === 'POCKET_5.00');
ok(p3.length === 1 && near(area(p3[0]), 800, 0.01) && p5.length === 1 && near(area(p5[0]), 400, 0.01), 'pocket areas 800 and 400');
const xs = polys.flatMap((p) => (p.vertices || p.points || []).map((v) => v.x ?? v[0]));
ok(near(Math.min(...xs), 0, 1e-6) && near(Math.max(...xs), 100, 1e-6), 'x runs 0 to 100');
ok(/\r\n 70\r\n4\r\n/.test(txt) || /\$INSUNITS\r\n 70\r\n4/.test(txt), 'millimetres in the header');

section('inches');
const inch = FP.flatDxf(rP, { units: 'in' });
ok(near(inch.w, 100 / 25.4, 1e-9) && near(inch.thickness, 12 / 25.4, 1e-9), 'size in inches');
ok(/POCKET_0\.118/.test(inch.files[0].text) && /\$INSUNITS\r\n 70\r\n1/.test(inch.files[0].text), 'pocket layer 0.118 and $INSUNITS 1');

section('arcs stay arcs');
const arcPart = P.newPart('Round');
{
  const a = sketchOn(arcPart, { kind: 'base', name: 'front' }, (s) => { S.addRect(s, [0, 0], [60, 40]); });
  const ex = P.addFeature(arcPart, 'extrude', { sketch: a.id, depth: 6 });
  void ex;
}
const arc = FP.fitLoop(Array.from({ length: 64 }, (_, i) => [10 + 5 * Math.cos(i * Math.PI / 32), 10 + 5 * Math.sin(i * Math.PI / 32)]));
ok(arc.circle && near(arc.circle.r, 5, 1e-6) && near(arc.circle.x, 10, 1e-6), 'a 64-gon on a circle is one circle');
const rr = [[0, 0], [20, 0]];   // a rectangle with one quarter-round corner: 16 points on the arc
for (let i = 0; i <= 16; i++) { const a = i * Math.PI / 32; rr.push([20 + 5 * 0 + 0, 0]); rr.pop(); void a; }
const rect = FP.fitLoop([[0, 0], [30, 0], [30, 20], [0, 20]]);
ok(rect.v && rect.v.length === 4 && rect.v.every((p) => p.b === 0), 'a rectangle is four straight sides (never an arc)');
const pts = [[0, 0], [25, 0]];
for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + i * Math.PI / 32; pts.push([25 + 5 * Math.cos(a), 5 + 5 * Math.sin(a)]); }
pts.push([30, 20], [0, 20]);
const rounded = FP.fitLoop(pts);
ok(rounded.v && rounded.v.filter((p) => p.b !== 0).length === 1 && near(rounded.v.find((p) => p.b !== 0).b, Math.tan(Math.PI / 8), 1e-6), 'a rounded corner is one arc, bulge tan(sweep/4)');
ok(rounded.v.length === 5, 'the arc has its two ends only: ' + rounded.v.length + ' vertices');

section('equal parts, left out, the zip');
const entries = [
  { name: 'Side', count: 2, build: rP, material: 'Plywood 12' },
  { name: 'Side', count: 1, build: build(panel('Side')), material: 'Plywood 12' },
  { name: 'Knob', count: 1, build: rK },
  { name: 'Lid: top/1', count: 1, build: (() => { const p = P.newPart('Lid'); const a = sketchOn(p, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [80, 50])); P.addFeature(p, 'extrude', { sketch: a.id, depth: 12 }); return build(p); })(), material: 'Plywood 12' },
];
const z = FP.flatPartsZip(entries, { units: 'mm' });
ok(z.zip && z.parts.length === 2, 'two different parts (the two equal sides merged): ' + z.parts.length);
ok(z.parts[0].count === 3, 'quantity 3 for the side');
ok(z.left.length === 1 && z.left[0].name === 'Knob', 'the knob is listed as left out');
ok(z.files.includes('Side.dxf') && z.files.includes('Lid_ top_1.dxf') && z.files.includes('parts.csv'), 'files: ' + z.files.join(' | '));
ok(z.rows[0].join('|') === 'Side.dxf|Side|12|Plywood 12|3|100|60', 'csv row: ' + z.rows[0].join('|'));
const dup = FP.flatPartsZip([{ name: 'A', count: 1, build: rP }, { name: 'A', count: 1, build: (() => { const p = P.newPart('A'); const a = sketchOn(p, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [80, 50])); P.addFeature(p, 'extrude', { sketch: a.id, depth: 12 }); return build(p); })() }], {});
ok(dup.files.includes('A.dxf') && dup.files.includes('A 2.dxf'), 'two different parts of one name are numbered: ' + dup.files.join(' | '));
// the zip reads back: entries by name
const u8 = z.zip, dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const eocd = u8.length - 22; ok(dv.getUint32(eocd, true) === 0x06054b50 && dv.getUint16(eocd + 10, true) === 3, 'a zip with three entries');

section('corner relief');
const plain = FP.flatDxf(rP, { units: 'mm', relief: 0 }), rel = FP.flatDxf(rP, { units: 'mm', relief: 6 });
ok(plain.reliefs.made === 0 && rel.reliefs.made > 0, 'reliefs made with a 6 mm cutter: ' + rel.reliefs.made + ' (skipped ' + rel.reliefs.skipped + ')');
const eR = ents(read(rel.files[0].text)), pc = eR.filter((e) => /poly/i.test(e.type) && e.layer === 'CUT')[0];
ok(rel.reliefs.made === 9 && rel.reliefs.skipped === 0, 'nine reliefs: the notch corner, four in each pocket (none on the outside corners or the round holes)');
const polyArea = (p) => { const v = p.vertices; let s = 0; const n = v.length; for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; s += a.x * b.y - b.x * a.y; if (a.bulge) { const d = Math.hypot(b.x - a.x, b.y - a.y), th = 4 * Math.atan(a.bulge), r = d / (2 * Math.sin(Math.abs(th) / 2)); s += Math.sign(th) * r * r * (Math.abs(th) - Math.sin(Math.abs(th))); } } return Math.abs(s) / 2; };
const dog = 9 * (Math.PI / 2 - 1);   // r^2 (pi/2 - 1) of area each, r = 3
const cutR = eR.filter((e) => /poly/i.test(e.type) && e.layer === 'CUT')[0], p3R = eR.filter((e) => e.layer === 'POCKET_3.00')[0];
ok(cutR.vertices.length === 7 && cutR.vertices.filter((v) => v.bulge).length === 1, 'the outline gains one arc and one vertex: ' + cutR.vertices.length);
ok(near(polyArea(cutR), 5800 - dog, 0.01), 'outline area less one dog-bone: ' + polyArea(cutR).toFixed(4));
ok(near(polyArea(p3R), 800 + 4 * dog, 0.01) && p3R.vertices.filter((v) => v.bulge).length === 4, 'the 3 mm pocket gains four: ' + polyArea(p3R).toFixed(4));
ok(near(Math.abs(cutR.vertices.find((v) => v.bulge).bulge), 1, 1e-4), 'the relief arc is a half circle through the corner (bulge 1): ' + cutR.vertices.find((v) => v.bulge).bulge);
if (VERBOSE) console.log(JSON.stringify(cutR.vertices.map((v) => [v.x, v.y, v.bulge])));
const none = FP.flatDxf(rP, { units: 'mm', relief: 0 });
ok(ents(read(none.files[0].text)).every((e) => !(e.vertices || []).some((v) => v.bulge)), 'without the option no polyline has an arc');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
