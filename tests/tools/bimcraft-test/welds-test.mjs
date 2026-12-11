#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * welds-test.mjs — weld markers (0.14 CVT.2, ifc-welds.js) on a made-up IFC: curve-only IfcFastener welds get a marker kept apart
 * from the model's own meshes; a weld with no line gets none; glue is left alone; plan lines; joined parts. `node tools/bimcraft-test/welds-test.mjs`
 * `--write <file.ifc> [--schema=IFC4]` writes the fixture (for a browser check).
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');

/** A plate and a beam stub, welded: a straight weld, one all round (closed line), one with no line, a glue fastener. mm. */
function fixture(schema = 'IFC4') {
  const v4 = schema === 'IFC4';
  const L = [];
  let n = 0;
  const add = (s) => { L.push('#' + (++n) + '=' + s + ';'); return '#' + n; };
  const pt = (...c) => add('IFCCARTESIANPOINT((' + c.map((x) => x.toFixed(3)).join(',') + '))');
  const g = (i) => "'" + ('0weldfixture00000000' + String(i).padStart(2, '0')).slice(-22).padStart(22, '0') + "'";
  let gi = 0;
  const G = () => g(++gi);
  const unit = add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)');
  const ua = add(`IFCUNITASSIGNMENT((${unit}))`);
  const o = pt(0, 0, 0);
  const ax = add(`IFCAXIS2PLACEMENT3D(${o},$,$)`);
  const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax},$)`);
  const prj = add(`IFCPROJECT(${G()},$,'Weld fixture',$,$,$,$,(${ctx}),${ua})`);
  const place = (rel, x, y, z) => add(`IFCLOCALPLACEMENT(${rel},${add(`IFCAXIS2PLACEMENT3D(${pt(x, y, z)},$,$)`)})`);
  const pb = place('$', 0, 0, 0);
  const bld = add(`IFCBUILDING(${G()},$,'Building',$,$,${pb},$,$,.ELEMENT.,$,$,$)`);
  const st = add(`IFCBUILDINGSTOREY(${G()},$,'Level 0',$,$,${pb},$,$,.ELEMENT.,0.)`);
  add(`IFCRELAGGREGATES(${G()},$,$,$,${prj},(${bld}))`);
  add(`IFCRELAGGREGATES(${G()},$,$,$,${bld},(${st}))`);
  const dirZ = add('IFCDIRECTION((0.,0.,1.))');
  const box = (type, name, x, y, z, w, d, h) => {
    const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${add(`IFCAXIS2PLACEMENT2D(${pt(w / 2, d / 2)},$)`)},${w}.,${d}.)`);
    const solid = add(`IFCEXTRUDEDAREASOLID(${prof},${ax},${dirZ},${h}.)`);
    const rep = add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solid}))`);
    return add(`${type}(${G()},$,'${name}',$,$,${place(pb, x, y, z)},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`)},'${name}-mark'${v4 ? ',$' : ''})`);
  };
  const plate = box('IFCPLATE', 'Base plate', 0, 0, 0, 600, 600, 20);
  const beam = box('IFCCOLUMN', 'Stub', 200, 200, 20, 200, 200, 600);
  const weld = (name, points, x, y, z, size) => {
    let shape = '$';
    if (points) {
      const line = add(`IFCPOLYLINE((${points.map((p) => pt(...p)).join(',')}))`);
      shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Axis','Curve3D',(${line}))`)}))`);
    }
    const w = add(`IFCFASTENER(${G()},$,'${name}',$,$,${place(pb, x, y, z)},${shape},$${v4 ? (name === 'Glue' ? ',.GLUE.' : ',.WELD.') : ''})`);
    if (size) {
      const p = add(`IFCPROPERTYSINGLEVALUE('Size Above Line',$,IFCPOSITIVELENGTHMEASURE(${size}.),$)`);
      add(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${w}),${add(`IFCPROPERTYSET(${G()},$,'Weld Properties',$,(${p}))`)})`);
    }
    add(`IFCRELCONNECTSWITHREALIZINGELEMENTS(${G()},$,$,$,$,${plate},${beam},(${w}),'Weld')`);
    return w;
  };
  const straight = weld('Weld', [[0, 0, 0], [200, 0, 0]], 200, 200, 20, 8);
  const round = weld('Weld', [[0, 0, 0], [200, 0, 0], [200, 200, 0], [0, 200, 0], [0, 0, 0]], 200, 200, 620, 0);
  const bare = weld('Weld', null, 200, 400, 20, 6);
  const glue = weld('Glue', [[0, 0, 0], [100, 0, 0]], 0, 0, 20, 0);
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${[plate, beam, straight, round, bare, glue].join(',')}),${st})`);
  const text = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('welds.ifc','2026-12-07T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('${schema}'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  const id = (r) => Number(r.slice(1));
  return { text, ids: { plate: id(plate), beam: id(beam), straight: id(straight), round: id(round), bare: id(bare), glue: id(glue), storey: id(st) } };
}

const w = process.argv.indexOf('--write');
if (w > 0) {
  fs.writeFileSync(process.argv[w + 1], fixture(process.argv.find((a) => a.startsWith('--schema='))?.slice(9) || 'IFC4').text);
  process.exit(0);
}

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await import(path.join(APP, 'ifc/api.js'));
const { IfcModel } = await import(path.join(APP, 'ifc-model.js'));
const { weldJoins, isWeld } = await import(path.join(APP, 'ifc-welds.js'));
const { planCut, viewerToPlan } = await import(path.join(APP, 'model-plan.js'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };

for (const schema of ['IFC4', 'IFC2X3']) {
  console.log(schema);
  const { text, ids } = fixture(schema);
  const ifc = await IfcModel.create(WebIFC);
  const m = await ifc.load(new TextEncoder().encode(text));
  const drawn = m.welds.drawn, both = [ids.straight, ids.round];
  // IFC2x3 has no PredefinedType: the glue fastener is told from a weld by its name
  ok(JSON.stringify(drawn) === JSON.stringify(both), `markers for the two welds with a line, none for glue (${drawn})`);
  ok(JSON.stringify(m.welds.noLine) === JSON.stringify([ids.bare]), 'the weld with no line is counted, not drawn');
  ok(m.elements === 4 && m.classOf.get(ids.straight) === 'IfcFastener' && m.types.find((x) => x.name === 'IfcFastener')?.count === 2, `elements ${m.elements}: plate, column, two welds`);
  const inBatches = m.batches.some((b) => [...b.elems.ids].some((k) => both.includes(k)));
  ok(!inBatches && m.triangles === 24, `markers are not in the model's batches, whose triangle count stays the parts' (${m.triangles})`);
  const mk = m.markers[0];
  ok(m.markers.length === 1 && mk.storey === ids.storey && mk.triIds.length * 3 === mk.indices.length && mk.triIds.length === 12 * 5, `one marker batch on the storey, 12 triangles a segment (${mk.triIds.length})`);
  // thickness: size 8 mm → radius 6 mm; no size → 4 mm. Viewer space: metres, Y up.
  const ys = (key) => { const r = mk.elems.ids.indexOf(key), a = []; for (let v = mk.elems.v0[r]; v < mk.elems.v0[r] + mk.elems.vn[r]; v++) a.push(mk.positions[v * 3 + 1]); return Math.max(...a) - Math.min(...a); };
  ok(Math.abs(ys(ids.straight) - 2 * 0.006 * Math.sin(Math.PI / 3)) < 1e-4 || Math.abs(ys(ids.straight) - 0.012) < 1e-4, `marker of an 8 mm weld is about 12 mm across (${(ys(ids.straight) * 1000).toFixed(1)})`);
  let len = 0;
  const L = mk.lines, r = L.ids.indexOf(ids.straight);
  for (let s = L.s0[r]; s < L.s0[r] + L.sn[r]; s++) len += Math.hypot(L.positions[s * 6 + 3] - L.positions[s * 6], L.positions[s * 6 + 4] - L.positions[s * 6 + 1], L.positions[s * 6 + 5] - L.positions[s * 6 + 2]);
  ok(Math.abs(len - 0.2) < 1e-6 && L.sn[L.ids.indexOf(ids.round)] === 4, 'the weld line is the file\'s: 200 mm, and four sides for the one all round');
  ok(isWeld(ifc.api, m.modelID, ids.straight) && !isWeld(ifc.api, m.modelID, ids.glue) && JSON.stringify(weldJoins(ifc.api, m.modelID, ids.straight)) === JSON.stringify([ids.plate, ids.beam]), 'joins: the plate and the column');
  const M = viewerToPlan(ifc.api.GetCoordinationMatrix(m.modelID), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const c = planCut(m, { M, storey: ids.storey, cutZ: 1200, welds: true }), c0 = planCut(m, { M, storey: ids.storey, cutZ: 1200 });
  const s = c.below.get(ids.straight);
  ok(c.welded.size === 2 && s && Math.abs(Math.hypot(s[2] - s[0], s[3] - s[1]) - 200) < 0.01 && Math.abs(s[0] - 200) < 0.01 && Math.abs(s[1] - 200) < 0.01, 'plan: both weld lines where the file has them; ' + (s ? [...s].map(Math.round) : 'none'));
  ok(c0.welded.size === 0 && !c0.below.has(ids.straight), 'plan: only when asked for (sheets and links are unchanged)');
  ifc.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
