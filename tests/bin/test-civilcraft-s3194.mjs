#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-s3194.mjs — CivilCraft element styles and right of way follow-up (s-3194), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-s3194.mjs [--build dev|x.y] [--verbose]
 *
 * Renamed pad styles (old files still read), topsoil both ways, profile color styles and layers, IFC classes checked against the
 * schema tables, classification in the IFC file, a right of way whose width changes (tapers, straight runs, steps, open ends, a
 * parcel a side) by hand on a straight road and a curve, and R/W and P/L marks where lines cross a section.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const ES = await mod('element-styles.js'), PC = await mod('parcels.js'), RV = await mod('row-vary.js'), AL = await mod('alignment.js');
const XB = await mod('xs-bounds.js'), PJ = await mod('project.js'), IM = await mod('ifc-civil-model.js'), IW = await mod('ifc-civil.js');
const { W } = await mod('ifc/writer.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b})`);
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)})`);

// ---- styles
const all = ES.stylesOf({});
same(ES.namesOf(all, 'Pad top'), ['Default', 'Top', 'Top gravel', 'Top pavement', 'Top concrete'], 'pad top styles');
same(ES.namesOf(all, 'Pad daylight'), ['Default', 'Daylight', 'Daylight dashed'], 'pad daylight styles');
ok(ES.findStyle(all, 'Pad top', 'Pad top gravel').name === 'Top gravel' && ES.findStyle(all, 'Pad daylight', 'Pad daylight').name === 'Daylight', 'old names find the renamed styles');
ok(ES.findStyle(all, 'Pad top', 'Pad').name === 'Pad', 'a drawing that used the removed "Pad" style still has it');
ok(ES.viewOf(all, 'Pad top', 'Pad top', false, 'plan').color === ES.viewOf(all, 'Pad top', 'Top', false, 'plan').color, 'and the look is unchanged');
ok(ES.cleanRecord({ type: 'Pad top', name: 'Pad top concrete' }).name === 'Top concrete', 'a stored change under an old name moves to the new one');
ok(['Removal topsoil', 'Topsoil'].every((n) => ES.namesOf(all, 'Template Component').includes(n)), 'Removal topsoil and Topsoil are both there');
for (const [hue, code] of [['Green', 'GREN'], ['Red', 'RED~']]) for (const p of ['VPC', 'VPI', 'VPT']) for (const [kind, suf] of [['data', 'DATA'], ['point', 'PNTS']]) {
  same(ES.viewOf(all, `Profile ${p} ${kind}`, 'Profile ' + hue, false, 'profile')?.layer, `C-PROF-${code}-${suf}`, `Profile ${p} ${kind} ${hue} layer`);
}
same(ES.viewOf(all, 'Profile line', 'Profile Green', false, 'plan').layer, 'C-PROF-GREN', 'green profile line layer');
ok(ES.layerName('c-prof-red~-pnts') === 'C-PROF-RED~-PNTS', 'a tilde stays inside a layer name');
const w = new W('IFC4X3_ADD2');
const bad = ES.IFC_CLASSES.filter((c) => { const [cls, pt] = c.split('.'), e = w.s.entity(cls.toUpperCase()); if (!e || e.abstract) return true; if (!pt) return false; const at = e.attrs[e.index.get('PredefinedType')]; return !String(w.s.table.typ[at.t.tname][2]).split(';').includes(pt); });
same(bad, [], 'every IFC class in the list is in IFC 4.3 (' + ES.IFC_CLASSES.length + ')');
const mine = {}; ES.setStyle(mine, { type: 'Alignment line', name: 'Default', ifc: 'IfcAnnotation.SURVEY', design: {}, existing: {} });
ok(ES.ifcOf(ES.findStyle(ES.stylesOf(mine), 'Alignment line', 'Default')) === 'IfcAnnotation.SURVEY', 'a chosen IFC class is kept');
const back = ES.fromCsv(ES.toCsv([ES.cleanRecord({ type: 'Pad top', name: 'Top', ifc: 'IfcSlab' })]));
ok(back.rows[0].record.ifc === 'IfcSlab', 'and goes out to CSV and back');

// ---- right of way: a straight road along x, 0 to 400
const al = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 400, y: 0 }] });
const side = (text, width = 0) => ({ width, list: RV.parseOffsets(text).list });
ok(RV.parseOffsets('1+00 20\nx').ok === false && RV.parseOffsets('1+00 20\nx').line === 2, 'a bad table line is named');
let r = RV.varyingRow(al, { left: side('', 30), right: side('', 20) });
near(r.area, 400 * 50, 1e-6, 'constant widths: the area'); near(r.leftArea, 12000, 1e-6, 'left area'); near(r.rightArea, 8000, 1e-6, 'right area');
r = RV.varyingRow(al, { left: side('1+00 30\n2+00 50 straight\n3+00 50\n3+00 30'), right: side('', 20) });
// left: 30 to sta 100, up to 50 at 200, 50 to 300, step down to 30
near(r.leftArea, 100 * 30 + 100 * 40 + 100 * 50 + 100 * 30, 1e-6, 'taper and step: left area');
near(r.rightArea, 8000, 1e-6, 'right side unchanged');
ok(r.parts[0].pts.every((p) => !p.h), 'closed: every side drawn');
r = RV.varyingRow(al, { left: side('', 30), right: side('', 20), open: true });
same(r.parts[0].pts.filter((p) => p.h).length, 2, 'open: the two end lines are not drawn');
let par = PC.cleanParcel({ id: 'r1', pts: r.parts[0].pts });
same(PC.parcelLabels(par).filter((i) => i.layer === 'V-PROP').length, 2, 'only the two right of way lines are drawn');
same(PC.addCorner(par, 0, 100).parcel.pts.filter((p) => p.h).length, 2, 'a corner added keeps the open ends');
r = RV.varyingRow(al, { left: side('', 30), right: side('', 20), split: true });
same(r.parts.map((p) => [p.side, Math.round(p.area)]), [['left', 12000], ['right', 8000]], 'a parcel for each side');
ok(r.parts.every((p) => PC.cleanParcel({ pts: p.pts }).pts.some((q) => q.h)), 'the side on the alignment is not drawn');
r = RV.varyingRow(al, { left: side('', 30), right: side('', 0) });
near(r.area, 12000, 1e-6, 'a zero width side');
// a curve: constant offsets keep exact arcs and match rightOfWay(); a taper follows the curve
const cv = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 500, y: 0, r: 200 }, { x: 800, y: 400 }] });
const plain = PC.rightOfWay(cv, { left: 30, right: 20 });
r = RV.varyingRow(cv, { left: side('', 30), right: side('', 20) });
near(r.area, plain.area, 1e-4, 'curve: same area as the constant width tool');
ok(r.parts[0].pts.some((p) => p.b), 'curve: arcs stay arcs');
r = RV.varyingRow(cv, { left: side('0+00 30\n' + cv.end.toFixed(2) + ' 60'), right: side('', 20) });
ok(r.ok && r.leftArea > PC.rightOfWay(cv, { left: 30, right: 20 }).area * 0.6 && r.leftArea > 30 * cv.end && r.leftArea < 62 * cv.end, 'curve: a taper follows the road (' + Math.round(r.leftArea) + ')');
same(RV.varyingRow(cv, { left: side('', 250), right: side('', 20) }).code, 'radius', 'wider than the curve on its inside is refused');
const k = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] });
near(RV.varyingRow(k, { left: side('', 10), right: side('', 10) }).area, PC.rightOfWay(k, { left: 10, right: 10 }).area, 1e-6, 'an angle point is mitred as before');

// ---- R/W and P/L in cross sections
const sec = { a: { x: 200, y: 100 }, b: { x: 200, y: -100 }, left: 100, right: 100 };
const open = RV.varyingRow(al, { left: side('', 30), right: side('', 20), open: true }).parts[0].pts;
const state = { parcels: [{ id: 'r1', pts: open, xs: 'rw' }, { id: 'r2', pts: [{ x: 150, y: 30 }, { x: 250, y: 30 }, { x: 250, y: 90 }, { x: 150, y: 90 }] }], features: [{ es: 'Property line', pts: [{ x: 0, y: -60 }, { x: 400, y: -60 }] }] };
same(XB.boundaryMarks(state, sec).map((m) => [Math.round(m.o), m.kind]), [[-90, 'pl'], [-30, 'rw'], [20, 'rw'], [60, 'pl']], 'marks: R/W and P/L, a shared line once');
same(XB.boundaryKind({ es: 'Easement utility line' }), 'none', 'an easement takes no mark');
same(XB.boundaryKind({ xs: 'none', es: 'Right-of-way line' }), 'none', 'the person can turn it off');

const SS = await mod('section-sheets.js');
const run = [[{ o: -100, z: 10 }, { o: 100, z: 12 }]];
const made = SS.sectionSheets({ sections: [{ sta: 0, a: sec.a, b: sec.b, left: 100, right: 100, ground: run, design: run, basis: run, parts: [], marks: [], layers: [], cut: 0, fill: 0 }] }, { name: 'x', scale: { mmPerUnit: 1, label: 'x' }, boundsOf: () => [{ o: -30, kind: 'rw' }, { o: 20, kind: 'pl' }] });
same(made.sheets[0].views[0].texts.map((x) => x.text).filter((x) => x === 'R/W' || x === 'P/L'), ['R/W', 'P/L'], 'section sheets print the marks');

// ---- classification in the IFC file
const p = PJ.Project.fromJSON({ format: 'civilcraft-project', version: 1, units: 'ft', alignments: [{ id: 'a1', name: 'Main', pis: [{ x: 0, y: 0 }, { x: 400, y: 0 }], es: 'Alignment A' }], parcels: [{ id: 'r1', name: 'Lot', es: 'Property line', pts: [{ x: 0, y: 40 }, { x: 100, y: 40 }, { x: 100, y: 90 }] }] }).project;
ES.setStyle(p.state, { type: 'Alignment line', name: 'Alignment A', ifc: 'IfcAlignment', cls: 'Civil-Site-Road-Centerline', design: {}, existing: {} });
const model = IM.civilIfcModel(p);
ok(model.classes?.length >= 1, 'the model carries classifications (' + (model.classes || []).map((c) => c.code).join(', ') + ')');
for (const schema of ['IFC4X3_ADD2', 'IFC4', 'IFC2X3']) {
  const text = IW.writeCivilIfc(model, { schema, now: new Date(0), seed: 'x' }).text;
  ok(/IFCRELASSOCIATESCLASSIFICATION/.test(text) && /IFCCLASSIFICATIONREFERENCE\([^\n]*Civil-Site-Road-Centerline/.test(text), schema + ': classification written');
}
ok(!/IFCCLASSIFICATION/.test(IW.writeCivilIfc(IM.civilIfcModel(PJ.Project.fromJSON({ format: 'civilcraft-project', version: 1, units: 'ft', alignments: [{ id: 'a1', name: 'M', pis: [{ x: 0, y: 0 }, { x: 4, y: 0 }] }] }).project), { now: new Date(0), seed: 'x' }).text), 'a drawing with no chosen styles writes none');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
