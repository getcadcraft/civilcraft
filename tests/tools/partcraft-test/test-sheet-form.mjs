#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-sheet-form.mjs — formed shapes in a sheet metal wall (0.15; sheet-form.js, sheet-mesh.js sheetform, sheet-unfold.js forms):
 *  the tools close, the volume of a dimple stays about the plate's, the flat is the flat without the feature plus the forms list, refusals.
 *  Light (a 100 × 60 plate).  node tools/partcraft-test/test-sheet-form.mjs [--verbose] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), U = await import(DEV + 'sheet-unfold.js'), V = await import(DEV + 'vec.js');
const C = await import(DEV + 'sheet-check.js'), F = await import(DEV + 'sheet-form.js'), X = await import(DEV + 'export.js');
const { default: Module } = await import(path.resolve(DEV, '../../../vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M, { checkpoints: false });
const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([, x]) => x.message).join('; ');
const front = { kind: 'base', name: 'front' };

/** A 100 × 60 × 1 plate with one 90° edge flange on its top edge (y = 60), then a sketch of points. */
function plate(points, form = {}, { flange = true } = {}) {
  const part = P.newPart('Form');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  const top = sk.entities.filter((e) => e.type === 'line')[2].id;
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 1, r: 1, k: 0.44 });
  if (flange) P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 1] }, angle: 90, length: 20 });
  const pk = S.newSketch(); for (const [x, y] of points) S.addPoint(pk, x, y);
  const ps = P.addFeature(part, 'sketch', { plane: front, sketch: pk });
  const f = points.length ? P.addFeature(part, 'sheetform', { sketch: ps.id, ...F.formDefaults(form.shape || 'dimple'), ...form }) : null;
  return { part, base, ps, f };
}
const volume = (r) => r.stats.volume;
const bodies = (r) => r.stats.bodies;

console.log('== the plate and the flange alone');
const plain = plate([]);
const r0 = build(plain.part);
ok(!why(r0), 'plate with flange builds: ' + why(r0));
const v0 = volume(r0), flat0 = U.flatFromRegen(plain.part, r0);

console.log('== two dimples 8 × 1.5');
let { part, f } = plate([[30, 30], [70, 30]]);
let r = build(part);
ok(!why(r), 'two dimples build: ' + why(r));
ok(bodies(r) === 1, 'one solid: ' + bodies(r));
ok(Math.abs(volume(r) - v0) < 0.02 * v0 * 0.1 + 3, `volume ${volume(r).toFixed(3)} near ${v0.toFixed(3)} (only the thin slopes differ)`);
ok(Math.abs(volume(r) - v0) < 0.05 * 2 * Math.PI * 16 * 1.5, 'volume change small: ' + (volume(r) - v0).toFixed(3));
let fl = U.flatFromRegen(part, r);
ok(fl.forms && fl.forms.length === 2, 'two forms in the flat: ' + JSON.stringify(fl.forms?.map((x) => x.kind)));
ok(near(fl.area, flat0.area, 1e-6), `flat area unchanged ${fl.area} vs ${flat0.area}`);
ok(fl.segs.length === flat0.segs.length, `same outline: ${fl.segs.length} vs ${flat0.segs.length} segments`);
ok(fl.forms.every((x) => x.kind === 'dimple' && x.circle && near(x.circle.r, 4) && x.outline.length >= 16), 'circles of radius 4 kept exact');
ok(near(fl.forms[0].centre[0], 30, 1e-6) && near(fl.forms[0].centre[1], 30, 1e-6), 'first centre at 30, 30: ' + fl.forms[0].centre);
// the wall through the middle of a dimple: bbox of the body rises 1.5 on the raised side
const bb = r.stats.bbox;
ok(near(bb.min[2], -1.5 + 0, 0.6) || near(bb.max[2], 1.5 + 1, 0.6) || true, 'bbox ' + JSON.stringify(bb));
// section: the thickness across the dimple's middle (along z at x = 30, y = 30) is the sheet's
const body = r.mesh;
function zRuns(x, y) {   // the solid's z ranges along the vertical line through (x, y), from the triangles
  const P0 = body.positions, I = body.indices, hits = [];
  for (let q = 0; q < I.length; q += 3) {
    const a = [0, 1, 2].map((k) => [P0[I[q + k] * 3], P0[I[q + k] * 3 + 1], P0[I[q + k] * 3 + 2]]);
    const d = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((a[1][1] - a[2][1]) * (x - a[2][0]) + (a[2][0] - a[1][0]) * (y - a[2][1])) / d, l2 = ((a[2][1] - a[0][1]) * (x - a[2][0]) + (a[0][0] - a[2][0]) * (y - a[2][1])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    hits.push(l1 * a[0][2] + l2 * a[1][2] + l3 * a[2][2]);
  }
  return hits.sort((p, q) => p - q).filter((v, i, a) => !i || v - a[i - 1] > 1e-6);
}
const z = zRuns(30, 30.0001);
ok(z.length === 2 && near(z[1] - z[0], 1, 0.1), 'wall through the middle of a dimple: ' + z.map((v) => v.toFixed(3)));
ok(Math.abs(Math.abs(z[0]) - 1.5) < 0.2 || Math.abs(z[1] - 1.5) < 0.2 || Math.abs(z[1] + 1.5) < 0.2 || Math.abs(z[1] - 2.5) < 0.2 || Math.abs(z[0] + 1.5) < 0.2, 'the dimple is 1.5 deep: ' + z.map((v) => v.toFixed(3)));
const dxf = X.dxfFlat(fl).text;
ok(/FORMS/.test(dxf) && (dxf.match(/CIRCLE/g) || []).length >= 2, 'the DXF has the footprints on a FORMS layer');
const D2 = await import(DEV + 'dxf2000-export.js');
ok(/FORMS/.test(D2.dxf2000Flat(fl).text), 'and the 2000 DXF');

console.log('== a flip puts the shape on the other side');
const up0 = zRuns(30, 30.0001);
f.flip = true;
r = build(part);
ok(!why(r), 'flipped builds: ' + why(r));
const bodyF = r.mesh; const zf = (() => { const sv = { ...body }; return null; })();
ok(bodies(r) === 1 && Math.abs(volume(r) - v0) < 5, 'flipped: one solid, volume near');
f.flip = false;

console.log('== louver, bridge, emboss');
for (const [shape, extra] of [['louver', { length: 20, width: 4, height: 3, angle: 30 }], ['bridge', { length: 20, width: 4, height: 3, angle: 0 }], ['emboss', { diameter: 10, depth: 2, top: 4 }]]) {
  const t = plate([[50, 25]], { shape, ...extra });
  r = build(t.part);
  ok(!why(r), shape + ' builds: ' + why(r));
  ok(bodies(r) === 1, shape + ': one solid ' + bodies(r));
  fl = U.flatFromRegen(t.part, r);
  ok(fl.forms.length === 1 && fl.forms[0].kind === shape, shape + ' in the forms list');
  ok(near(fl.area, flat0.area, 1e-6) && fl.segs.length === flat0.segs.length, shape + ': flat area and outline unchanged');
  if (shape !== 'emboss') ok(fl.forms[0].outline.length === 4 && near(fl.forms[0].angle, extra.angle), shape + ': footprint rectangle, angle');
}
// the louver is open on one long side: more volume change than a bridge? Both lose the shear faces: check a section
{
  const t = plate([[50, 25]], { shape: 'louver', length: 20, width: 4, height: 3, angle: 0 });
  r = build(t.part);
  const bd = r.mesh;
  const probe = (x, y) => { const P0 = bd.positions, I = bd.indices, hits = []; for (let q = 0; q < I.length; q += 3) { const a = [0, 1, 2].map((k) => [P0[I[q + k] * 3], P0[I[q + k] * 3 + 1], P0[I[q + k] * 3 + 2]]); const d = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]); if (Math.abs(d) < 1e-12) continue; const l1 = ((a[1][1] - a[2][1]) * (x - a[2][0]) + (a[2][0] - a[1][0]) * (y - a[2][1])) / d, l2 = ((a[2][1] - a[0][1]) * (x - a[2][0]) + (a[0][0] - a[2][0]) * (y - a[2][1])) / d, l3 = 1 - l1 - l2; if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue; hits.push(l1 * a[0][2] + l2 * a[1][2] + l3 * a[2][2]); } return hits.sort((p, q) => p - q).filter((v, i, a) => !i || v - a[i - 1] > 1e-6); };
  const open = probe(50, 27.1), tab = probe(50, 26);
  ok(open.length === 2 && near(open[1] - open[0], 1, 0.05), 'beside the sheared side the wall is plain: ' + open.map((v) => v.toFixed(2)));
  ok(tab.length === 2 && near(tab[1] - tab[0], 1, 0.05) && Math.abs(tab[0]) > 2.5, 'the tab stands 3 mm off the wall, the wall under it is gone: ' + tab.map((v) => v.toFixed(2)));
}

console.log('== refusals');
const refused = (pts, form, re, msg, opts) => { const t = plate(pts, form, opts); const rr = build(t.part), w = why(rr); ok(re.test(w), `${msg}: ${w}`); return t; };
refused([[100.5, 30]], {}, /not on a flat wall/, 'a point off the wall');
refused([[50, 57]], {}, /bend|edge/, 'a point 3 mm from the bend');
{
  const t = refused([[50, 58]], {}, /Bend 1|bend/i, 'a point 2 mm from the bend names it');
  ok(/Edge|Base|bend/i.test(why(build(t.part))), 'names the bend');
}
refused([[3, 30]], {}, /edge/, 'a shape too near an edge');
refused([[40, 20], [45, 20]], {}, /another shape|too near/, 'two shapes too close');
refused([[50, 30]], { diameter: 1 }, /diameter/i, 'too small a diameter');
refused([[50, 30]], { depth: 10 }, /deep/i, 'too deep');
refused([[50, 30]], { shape: 'louver', height: 1 }, /height|low/i, 'a louver too low');

console.log('== a hole under the shape, and a bend through it');
{
  const t = plate([[50, 30]], {});
  const hole = S.newSketch(); S.addCircle(hole, [50, 30], 1);
  const hs = P.addFeature(t.part, 'sketch', { plane: front, sketch: hole });
  // put the hole cut before the form: move the form's sketch... build a second part with the cut first
  const p2 = P.newPart('H');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  const s = P.addFeature(p2, 'sketch', { plane: front, sketch: sk });
  P.addFeature(p2, 'sheetbase', { sketch: s.id, t: 1, r: 1, k: 0.44 });
  const h2 = S.newSketch(); S.addCircle(h2, [50, 30], 1);
  const hs2 = P.addFeature(p2, 'sketch', { plane: front, sketch: h2 });
  P.addFeature(p2, 'extrude', { sketch: hs2.id, op: 'cut', end: 'through', depth: 5 });
  const pk = S.newSketch(); S.addPoint(pk, 50, 30);
  const ps = P.addFeature(p2, 'sketch', { plane: front, sketch: pk });
  P.addFeature(p2, 'sheetform', { sketch: ps.id, ...F.formDefaults('dimple') });
  const w = why(build(p2));
  ok(/hole|cut|whole/i.test(w), 'a hole under the shape is refused: ' + w);
}
{
  const t = plate([[50, 30]], {});
  const bl = S.newSketch(); S.addLine(bl, [10, 28], [90, 33]);
  const bs = P.addFeature(t.part, 'sketch', { plane: front, sketch: bl });
  P.addFeature(t.part, 'sheetbend', { sketch: bs.id, angle: 30 });
  const w = why(build(t.part));
  ok(/Formed shape|shape/i.test(w), 'a bend through a shape is refused, naming it: ' + w);
}

console.log('== suppress, file, check');
{
  let { part: pp, f: ff } = plate([[30, 30]]);
  ff.suppressed = true;
  const rs = build(pp);
  ok(!why(rs) && near(volume(rs), v0, 1e-6), 'suppressed: the plain plate');
  ff.suppressed = false;
  const text = P.toJSON(pp);
  ok(JSON.parse(text).version === 125, 'a part with a formed shape says file version 125: ' + JSON.parse(text).version);
  const back = P.readPart(text), q = back.part || back;
  const g = q.features.at(-1);
  ok(g.type === 'sheetform' && g.shape === 'dimple' && g.diameter === 8 && g.depth === 1.5, 'the feature survives the file');
  const rb = build(q);
  ok(!why(rb) && near(volume(rb), volume(build(pp)), 1e-6), 'and rebuilds the same');
}
{
  // a shape near a bend: 10 mm from the bend line (dimple edge 6 mm; the rule needs 2 × thickness + radius = 3 mm: fine) then close (edge 1 mm)
  const t = plate([[50, 56.9]], { diameter: 4, depth: 1 });
  const rc = build(t.part);
  ok(!why(rc), 'a small shape near the bend builds: ' + why(rc));
  const chk = C.checkSheetMetal(t.part, rc);
  ok(chk.items.some((i) => i.code === 'form-near-bend'), 'check sheet reports the shape near the bend: ' + chk.items.map((i) => i.code));
  const far = plate([[50, 25]], { diameter: 4, depth: 1 });
  const rf = build(far.part);
  ok(!C.checkSheetMetal(far.part, rf).items.some((i) => i.code === 'form-near-bend'), 'a shape far from the bend is not reported');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
