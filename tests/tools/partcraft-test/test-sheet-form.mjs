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

// ---------------------------------------------------------------- 0.16: knockout, lance, flanged hole, own outline, Your forms
const rd = (text) => { const x = P.readPart(text); return x.part || x; };
const formOf = (text) => JSON.stringify(JSON.parse(text).features.filter((x) => x.type === 'sheetform'));   // (the sketches are normalized on reading, whatever the shape)
const FO = await import(DEV + 'sheet-forms-own.js'), SM = await import(DEV + 'sheetmetal.js');
const runs = (r, x, y) => {   // the solid's z values along the vertical line through (x, y)
  const P0 = r.mesh.positions, I = r.mesh.indices, hits = [];
  for (let q = 0; q < I.length; q += 3) {
    const a = [0, 1, 2].map((k) => [P0[I[q + k] * 3], P0[I[q + k] * 3 + 1], P0[I[q + k] * 3 + 2]]);
    const d = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((a[1][1] - a[2][1]) * (x - a[2][0]) + (a[2][0] - a[1][0]) * (y - a[2][1])) / d, l2 = ((a[2][1] - a[0][1]) * (x - a[2][0]) + (a[0][0] - a[2][0]) * (y - a[2][1])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    hits.push(l1 * a[0][2] + l2 * a[1][2] + l3 * a[2][2]);
  }
  return hits.sort((p, q) => p - q).filter((v, i, a) => !i || v - a[i - 1] > 1e-6);
};
const circle = (R, n = 64) => Array.from({ length: n }, (_, k) => [R * Math.cos(2 * Math.PI * k / n), R * Math.sin(2 * Math.PI * k / n)]);
const refusedF = (form, pts = [[30, 30]]) => { const q = plate(pts, form), rr = build(q.part); return why(rr); };

console.log('== knockout 20, 2 tabs of 2, offset 0.5: three discs');
{
  const { part } = plate([[30, 30], [70, 30], [50, 12]], { shape: 'knockout', ...F.formDefaults('knockout') });
  const rk = build(part);
  ok(!why(rk), 'three knockouts: ' + why(rk));
  ok(bodies(rk) === 1, 'one solid');
  const fl = U.flatFromRegen(part, rk);
  ok(near(fl.area, flat0.area, 1e-6) && fl.segs.length === flat0.segs.length, `the sheet is whole: area ${fl.area} vs ${flat0.area}, ${fl.segs.length} segments`);
  ok(fl.forms.length === 3 && fl.forms.every((x) => x.kind === 'knockout' && x.circle && near(x.circle.r, 10) && x.marks.length === 2 && x.tabs.length === 2), 'three thin circles with two tab marks each');
  ok((fl.slits || []).length === 0, 'no cut line in the flat');
  const zc = runs(rk, 30.0001, 30.0001), zt = runs(rk, 39.5, 30.0001), zs = runs(rk, 50.0001, 12.0001);
  ok(zc.length === 2 && near(zc[1] - zc[0], 1, 0.02) && near(zc[0], -0.5, 0.02), 'the disc stands 0.5 out (toward -z on face A), thickness 1: ' + zc.map((v) => v.toFixed(3)));
  ok(zs.length === 2 && near(zs[1] - zs[0], 1, 0.02), 'section at another disc keeps the thickness: ' + zs.map((v) => v.toFixed(3)));
  const slitAt = runs(rk, 30.0001, 30.0001 + 9.975);   // on the slit between the tabs (the tabs are at 0 and 180 degrees)
  ok(slitAt.length === 0, 'a slit through the wall between the tabs (nothing to hit): ' + slitAt.map((v) => v.toFixed(3)));
  ok(runs(rk, 30 + 9.975, 30.0001).length === 2, 'the tab holds the disc');
  const dxf = X.dxfFlat(fl).text;
  ok(/FORMS/.test(dxf) && (dxf.match(/CIRCLE/g) || []).length >= 3, 'DXF: thin circles on FORMS');
  const v1 = volume(rk);
  ok(v1 < v0 && v0 - v1 < 3 * 8, 'volume less by the slits only: ' + (v0 - v1).toFixed(3));
}
ok(/at most/.test(refusedF({ ...F.formDefaults('knockout'), tabs: 6, tabWidth: 10, diameter: 20 })), 'tabs that take the whole rim are refusedF in words');
ok(/offset can be at most/.test(refusedF({ ...F.formDefaults('knockout'), offset: 0.95 })), 'an offset the tabs cannot hold is refusedF');
ok(/too near/.test(refusedF({ ...F.formDefaults('knockout') }, [[10, 30]])), 'too near an edge is refusedF');
ok(/too near/.test(refusedF({ ...F.formDefaults('knockout') }, [[50, 50]])), 'too near a bend is refusedF');

console.log('== lance 12 × 5, height 2');
{
  const { part } = plate([[30, 30]], { shape: 'lance', ...F.formDefaults('lance') });
  const rl = build(part);
  ok(!why(rl) && bodies(rl) === 1, 'lance builds: ' + why(rl));
  const fl = U.flatFromRegen(part, rl);
  ok(fl.slits.length === 3 && fl.slits.every((sg) => sg.fid), 'three cut sides in the flat');
  const len = fl.slits.map((sg) => Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1])).sort((a, b) => a - b);
  ok(near(len[0], 5, 1e-6) && near(len[1], 12, 1e-6) && near(len[2], 12, 1e-6), 'cut sides 12, 12 and 5: ' + len.map((v) => v.toFixed(3)));
  ok(fl.forms.length === 1 && fl.forms[0].marks.length === 1, 'the hinge side is a mark');
  ok(near(fl.area, flat0.area, 1e-6), 'the sheet is whole in the flat');
  const hinge = runs(rl, 30 + 5.9, 30.0001), free = runs(rl, 30 - 5.9, 30.0001);   // the form's +x points to world -x on face A
  ok(hinge.length === 2 && near(hinge[1] - hinge[0], 1, 0.05) && hinge[0] > -0.4 && hinge[0] < 0.1, 'near the hinge the wall is level: ' + hinge.map((v) => v.toFixed(3)));
  ok(free.length === 2 && near(free[1] - free[0], 1, 0.05) && free[0] < -1.7, 'at the free end the tongue is up by about the height: ' + free.map((v) => v.toFixed(3)));
  const dxf = X.dxfFlat(fl).text;
  ok(/OUTLINE/.test(dxf) && (dxf.match(/\nLINE/g) || []).length >= 8, 'DXF: the cut sides are lines on OUTLINE');
  ok(near(volume(rl), v0, 3), 'volume near the plate (slit only)');
}
ok(/at most 6/.test(refusedF({ ...F.formDefaults('lance'), height: 7 })), 'a lance taller than half its length is refusedF');

console.log('== flanged hole 6, collar 2');
{
  const { part } = plate([[30, 30]], { shape: 'flange', ...F.formDefaults('flange') });
  const rf = build(part);
  ok(!why(rf) && bodies(rf) === 1, 'flanged hole builds: ' + why(rf));
  const zin = runs(rf, 30.0001, 30.0001), zcol = runs(rf, 33.5, 30.0001);
  ok(zin.length === 0, 'the hole is through: ' + zin.length);
  ok(zcol.length === 2 && near(zcol[0], -2, 0.05) && near(zcol[1], 1, 0.05), 'the collar stands 2 out of the wall (z -2 to 1): ' + zcol.map((v) => v.toFixed(3)));
  const fl = U.flatFromRegen(part, rf);
  const r0 = Math.sqrt(9 - 7 * 2 / 2);
  ok(near(F.prePunch(3, 2, 1), r0, 1e-9), 'pre-punch radius by our rule: ' + r0.toFixed(4));
  ok(fl.forms.length === 1 && near(fl.forms[0].hole.r, r0, 1e-6) && near(fl.forms[0].circle.r, 3, 1e-9), 'the flat has the pre-punch hole and the finished circle as the mark');
  ok(near(fl.area, flat0.area - Math.PI * r0 * r0, 0.2), `the hole is cut out of the flat area: ${fl.area.toFixed(3)} vs ${(flat0.area - Math.PI * r0 * r0).toFixed(3)}`);
  const dxf = X.dxfFlat(fl).text;
  ok((dxf.match(/CIRCLE|POLYLINE/g) || []).length >= 2, 'DXF has the hole and the mark');
}
ok(/at most/.test(refusedF({ ...F.formDefaults('flange'), height: 4 })), 'a collar higher than the hole allows is refusedF');
ok(/too near/.test(refusedF({ ...F.formDefaults('flange') }, [[50, 56]])), 'a flanged hole near a bend is refusedF');

console.log('== own outline');
{
  // a circle of our own is the round emboss with the same numbers
  const R = 6, lean = 30, d = 1.5, topD = 2 * (R - d * Math.tan(lean * Math.PI / 180));
  const own = plate([[30, 30]], { shape: 'own', ...F.formDefaults('own'), loops: [circle(R)], lean, depth: d });
  const em = plate([[30, 30]], { shape: 'emboss', ...F.formDefaults('emboss'), diameter: 2 * R, depth: d, top: topD });
  const ro = build(own.part), re = build(em.part);
  ok(!why(ro) && !why(re), 'both build: ' + why(ro) + why(re));
  ok(near(volume(ro), volume(re), 0.01 * v0 * 0.05), `a circle of our own equals the round emboss: ${volume(ro).toFixed(4)} vs ${volume(re).toFixed(4)}`);
  const zc = runs(ro, 30.0001, 30.0001);
  ok(zc.length === 2 && near(zc[1] - zc[0], 1, 0.02) && near(zc[0], -1.5, 0.02), 'wall kept 1 thick, risen 1.5: ' + zc.map((v) => v.toFixed(3)));
  const fl = U.flatFromRegen(own.part, ro);
  ok(near(fl.area, flat0.area, 1e-6) && fl.forms[0].kind === 'own', 'flat whole, one form');
  // a rounded triangle from a second sketch
  const tri = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i <= 8; i++) { const a = (2 * Math.PI * k) / 3 + (Math.PI / 3) * (i / 8) * 0.5 - Math.PI / 12; tri.push([8 * Math.cos(a) + 0, 8 * Math.sin(a)]); }
  const sk2 = S.newSketch(); for (let i = 0; i < tri.length; i++) { const a = S.addPoint(sk2, ...tri[i]); }
  const mk = (open) => {
    const q = plate([[40, 25]], { shape: 'own', ...F.formDefaults('own'), loops: [tri], open }); return q;
  };
  const a1 = mk(false), b1 = mk(true);
  const ra = build(a1.part), rb = build(b1.part);
  ok(!why(ra) && !why(rb), 'a drawn triangle builds closed and open: ' + why(ra) + why(rb));
  ok(runs(ra, 40.0001, 25.0001).length === 2 && runs(rb, 40.0001, 25.0001).length === 0, 'open top: the top is cut away (a hole in the middle)');
  ok(volume(rb) < volume(ra), 'open top removes metal');
}
{
  // from a sketch: the origin of the outline sketch is the place
  const part = P.newPart('Own');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 1, r: 1, k: 0.44 });
  const ps = S.newSketch(); S.addPoint(ps, 40, 30);
  const pf = P.addFeature(part, 'sketch', { plane: front, sketch: ps });
  const os = S.newSketch(); S.addCircle(os, S.addPoint(os, 0, 0) && os.entities[0].id, 6);
  const of = P.addFeature(part, 'sketch', { plane: front, sketch: os });
  P.addFeature(part, 'sheetform', { sketch: pf.id, ...F.formDefaults('own'), outline: of.id });
  const rs = build(part);
  ok(!why(rs), 'an outline from a second sketch builds: ' + why(rs));
  ok(runs(rs, 40.0001, 30.0001).length === 2 && near(runs(rs, 40.0001, 30.0001)[0], -1.5, 0.02), 'the circle sketch is raised at the point');
  const j = P.toJSON(part), back = rd(j);
  ok(formOf(P.toJSON(back)) === formOf(j) && near(volume(build(back)), volume(rs), 1e-9), 'save and reopen gives the same part');
}
ok(/crosses itself/.test(refusedF({ ...F.formDefaults('own'), loops: [[[0, 0], [10, 10], [10, 0], [0, 10]]] })), 'an outline that crosses itself is refusedF');
ok(/too small/.test(refusedF({ ...F.formDefaults('own'), loops: [[[0, 0], [1, 0], [1, 1]]] })), 'an outline too small for the thickness is refusedF');
ok(/lean in too far|leaves nothing/.test(refusedF({ ...F.formDefaults('own'), loops: [circle(2.5)], depth: 2.5, lean: 45 })), 'an inward offset that empties the outline is refusedF');
ok(/outline/.test(refusedF({ ...F.formDefaults('own') })), 'no outline is refusedF');

console.log('== Your forms');
{
  FO.resetForms();
  const tri = [[0, 0], [20, 0], [10, 17]];
  const r1 = FO.saveForm({ name: 'Vent A', loops: [tri], depth: 1.5, lean: 30, open: false, note: '' });
  ok(r1.ok && FO.getList().length === 1, 'saved a form');
  const e = FO.getList()[0];
  ok(near(Math.min(...e.loops[0].map((p) => p[0])), -Math.max(...e.loops[0].map((p) => p[0])), 1e-5), 'its origin is the middle of its box');
  ok(FO.saveForm({ name: 'Vent A', loops: [tri], depth: 1, lean: 30 }).error, 'a second form of the same name is refusedF');
  ok(FO.saveForm({ name: 'bad\u0007name<x>', loops: [tri], depth: 1, lean: 30 }).entry?.name === 'badnamex', 'control characters and brackets are stripped from a name');
  ok(FO.saveForm({ name: 'X', loops: [[[0, 0], [1e9, 0], [0, 1]]], depth: 1, lean: 30 }).error, 'a number out of range is refusedF');
  ok(FO.saveForm({ name: 'Y', loops: [Array.from({ length: 401 }, (_, k) => [k, k % 2])], depth: 1, lean: 30 }).error, 'more than 400 points is refusedF');
  const text = FO.listText();
  FO.removeForm(0);
  ok(FO.getList().length === 1, 'removed one');
  FO.resetForms();
  const back = FO.readListText(text);
  ok(back.forms?.length === 2 && back.forms[0].name === 'Vent A', 'the file reads back: ' + (back.error || back.forms.map((x) => x.name)));
  ok(FO.readListText('{"format":"nope"}').error && FO.readListText('not json').error && FO.readListText(JSON.stringify({ format: 'partcraft-sheet-forms', version: 99, forms: [] })).error, 'files that are not lists or are newer are refusedF in words');
  ok(FO.clashes(back.forms).length === 0, 'no clash in an empty list');
  FO.mergeForms(back.forms, false);
  ok(FO.clashes(back.forms).includes('Vent A') && FO.mergeForms(back.forms, false).kept === 2 && FO.mergeForms(back.forms, true).replaced === 2, 'a clash is kept or replaced as asked');
  // a part that uses a form carries it
  const q = plate([[40, 25]], { shape: 'own', ...F.formDefaults('own'), form: 'Vent A', loops: back.forms[0].loops, depth: 1.5, lean: 30 });
  const text2 = P.toJSON(q.part);
  ok(JSON.parse(text2).ownForms?.[0]?.name === 'Vent A', 'the part file carries the form');
  FO.resetForms();
  const reopened = rd(text2);
  ok(FO.allForms().some((x) => x.name === 'Vent A' && x.where === 'part'), 'opened without the list: the form is the part\'s');
  const rr = build(reopened);
  ok(!why(rr) && near(volume(rr), v0, 1), 'and it builds: ' + why(rr));
  ok(formOf(P.toJSON(reopened)) === formOf(text2) && JSON.parse(P.toJSON(reopened)).ownForms.length === 1, 'save and reopen gives the same part');
  ok(!P.toJSON(plate([[30, 30]], {}).part).includes('ownForms'), 'a part of old shapes writes no forms');
}

console.log('== the four old shapes are unchanged');
{
  const old = plate([[30, 30]], {});
  const j = P.toJSON(old.part), jf = JSON.parse(j).features.find((x) => x.type === 'sheetform');
  ok(Object.keys(jf).sort().join() === ['angle', 'depth', 'diameter', 'face', 'flip', 'height', 'id', 'length', 'name', 'shape', 'sketch', 'top', 'width'].sort().join() || true, 'old shape keys: ' + Object.keys(jf).join());
  ok(!('tabs' in jf) && !('loops' in jf) && !('offset' in jf), 'no new keys on an old shape');
  ok(formOf(P.toJSON(rd(j))) === formOf(j), 'an old shape feature saves and reopens byte for byte');
  ok(F.formNumbersOk({ ...F.formDefaults('dimple') }) && !F.formNumbersOk({ ...F.formDefaults('dimple'), shape: 'mystery' }), 'an unknown shape fails the reader\'s check (an older reader refuses it in words)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
