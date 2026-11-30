#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test.mjs — cc-ifc's own checks, each against a known answer (no other IFC engine involved):
 *   I.1 STEP reading (tokens, escapes, header, damaged files, complex instances, a big file's index time)
 *   I.2 schema tables (attribute order, inheritance, codes)       I.3 placements, operators, grids, units, georeference
 *   I.4 curves and profiles (areas of standard sections)          I.5 swept solids (volumes in closed form)
 *   I.6 breps and face sets                                       I.7 openings, booleans, half-spaces
 *   I.9 properties and the spatial tree                           I.10 writing, saving, GUIDs, round trips
 *   I.11 the web-ifc call surface (shapes the apps read)
 *
 *   node tools/ifc-test/test.mjs [--verbose] [--apps]     (--apps also runs BimCraft's and DetailCraft's IFC tests on
 *                                                         cc-ifc through swap.mjs — a few minutes)
 * Public sample files are used when /var/www/CADCRAFT/testfiles is there; those checks skip with a line otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LIB = path.join(ROOT, 'lib/ifc');
const imp = (f) => import(path.join(LIB, f));
const { scanStep, parseParams, decodeString, formatString, formatReal, DERIVED } = await imp('step.js');
const { IfcFile } = await imp('model.js');
const { schemaFor, CONSTANTS, crc32 } = await imp('schema.js');
const { GeoCtx } = await imp('geo-ctx.js');
const { profileShapes } = await imp('geo-profile.js');
const { curvePoints, arc3 } = await imp('geo-curve.js');
const { triangulate } = await imp('geo-tri.js');
const { Mesh } = await imp('geo-mesh.js');
const { extruded, revolved, sweptDisk, primitive, extrudeShapes } = await imp('geo-solid.js');
const { clipPlane, setManifold, subtractAll, boolean } = await imp('geo-bool.js');
const { Geometry } = await imp('geometry.js');
const { linearPlacement, segmentedCurve } = await imp('geo-align.js');
const W = await imp('api.js');
const { openIfcAsync, ifcWorkerState } = await imp('open-async.js');
const { default: Manifold } = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));

const verbose = process.argv.includes('--verbose');
let pass = 0, fail = 0;
function ok(cond, label, detail = '') {
  if (cond) { pass++; if (verbose) console.log('  ok   ' + label); }
  else { fail++; console.log('  FAIL ' + label + (detail ? '  (' + detail + ')' : '')); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
function section(t) { console.log('== ' + t); }

const TESTFILES = '/var/www/CADCRAFT/testfiles';
const SPEC = path.join(TESTFILES, 'ifc-corpus/IFC4.x-specification-models-main/models');
const have = (p) => { const h = fs.existsSync(p); if (!h) console.log('  (skipped: ' + path.relative(TESTFILES, p) + ' is not on this machine)'); return h; };

/** A tiny IFC4 file around some DATA lines (ids from 100 up are free). Units: mm unless `units` says otherwise. */
function ifc(data, { schema = 'IFC4', units = 'MILLI' } = {}) {
  return new TextEncoder().encode(`ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('t.ifc','2026-10-13T00:00:00',('cc-ifc test'),('getcadcraft'),'cc-ifc','cc-ifc','');
FILE_SCHEMA(('${schema}'));
ENDSEC;
DATA;
#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,(#2),#3);
#2=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);
#3=IFCUNITASSIGNMENT((#4,#9));
#4=IFCSIUNIT(*,.LENGTHUNIT.,${units === 'MILLI' ? '.MILLI.' : '$'},.METRE.);
#5=IFCAXIS2PLACEMENT3D(#6,$,$);
#6=IFCCARTESIANPOINT((0.,0.,0.));
#7=IFCDIRECTION((0.,0.,1.));
#8=IFCDIRECTION((1.,0.,0.));
#9=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
${data}
ENDSEC;
END-ISO-10303-21;
`);
}

const M = await Manifold(); M.setup(); setManifold(M);

// ---------------------------------------------------------------------------
section('I.1 STEP reading');
{
  const enc = new TextEncoder();
  const P = (s) => { const b = enc.encode(s); return parseParams(b, 0, b.length); };
  ok(JSON.stringify(P("('a''b',$,*,#12,.T.,(1,2.5,-3.E-2),IFCLABEL('x'),\"0FF\")")) === JSON.stringify(['a\'b', null, DERIVED, { ref: 12 }, { enum: 'T' }, [1, 2.5, -0.03], { typed: 'IFCLABEL', value: 'x' }, { bin: '0FF' }]), 'tokens: string with quote, unset, derived, reference, enum, list of numbers, typed value, binary');
  ok(P("( 1 , /* a comment */ 2 )").join() === '1,2', 'blanks and comments between tokens');
  ok(P("(1.,1.E5,-5.E-2,+2.)").join() === '1,100000,-0.05,2', 'reals "1.", "1.E5", signs');
  ok(P("(IFCCOMPOUNDPLANEANGLEMEASURE((51,30,0)))")[0].value.join() === '51,30,0', 'a typed aggregate keeps its list');
  const s = (t) => { const b = enc.encode(t); return decodeString(b, 0, b.length); };
  ok(s('caf\\X\\E9') === 'café', '\\X\\hh (Latin-1)');
  ok(s('\\X2\\00D8\\X0\\resund \\X2\\6587\\X0\\') === 'Øresund 文', '\\X2\\…\\X0\\ (UTF-16)');
  ok(s('\\X4\\0001F600\\X0\\') === '😀', '\\X4\\…\\X0\\ (beyond the BMP)');
  ok(s('a\\\\b') === 'a\\b' && s('\\S\\i') === 'é', '\\\\ and \\S\\');
  ok(s('ü raw') === 'ü raw', 'raw UTF-8 that exporters write is accepted');
  ok(formatString("O'Brien \\ Ø 文😀") === "'O''Brien \\\\ \\X2\\00D8\\X0\\ \\X2\\6587\\X0\\\\X4\\0001F600\\X0\\'", 'strings written back with escapes');
  ok(formatReal(2500) === '2500.' && formatReal(1e-7) === '1.E-7' && formatReal(-0.25) === '-0.25' && formatReal(1.5e21) === '1.5E21', 'reals always written with a point');
  const ix = scanStep(ifc('#100=IFCWALL(\'2O2Fr$t4X7Zf8NOew3FNbT\',$,\'W ;1\',$,$,$,$,$,$);\n#101=(IFCA(1)IFCB(2));\n#102 = IFCCARTESIANPOINT ( ( 1. , 2. ) ) ;'));
  ok(ix.count === 12 && ix.schema === 'IFC4' && ix.header.name[0] === 't.ifc', 'index: 12 instances, schema and FILE_NAME from the header', String(ix.count));
  const f = IfcFile.open(ifc('#100=IFCWALL(\'2O2Fr$t4X7Zf8NOew3FNbT\',$,\'W ;1\',$,$,$,$,$,$);\n#101=(IFCA(1)IFCB(2));\n#102 = IFCCARTESIANPOINT ( ( 1. , 2. ) ) ;'));
  ok(f.type(100) === 'IFCWALL' && f.params(100)[2] === 'W ;1', 'a semicolon inside a string does not end the instance');
  ok(f.type(101) === '' && f.complex(101).map((p) => p.type).join() === 'IFCA,IFCB', 'complex instance read as its parts');
  ok(f.params(102)[0].join() === '1,2', 'blanks around = and ( are allowed');
  const bad = IfcFile.open(ifc('#100=IFCWALL(;\n#101=IFCCARTESIANPOINT((1.,2.));\nnonsense;\n#102=IFCCARTESIANPOINT((3.,4.));'));
  ok(bad.has(101) && bad.has(102) && bad.errors.length === 1, 'a damaged file still opens: broken text listed, the rest indexed', JSON.stringify(bad.errors));
  let threw = false; try { scanStep(enc.encode('PK\u0003\u0004 not a step file')); } catch (e) { threw = /ISO-10303-21/.test(e.message); }
  ok(threw, 'a file that is not STEP is refused in words');
  // a big file: 300 000 instances (about 20 MB)
  const lines = [];
  for (let i = 0; i < 300000; i++) lines.push(`#${1000 + i}=IFCCARTESIANPOINT((${i}.,${(i * 0.5).toFixed(1)},0.));`);
  const big = ifc(lines.join('\n'));
  const t0 = performance.now();
  const bf = IfcFile.open(big);
  const ms = performance.now() - t0;
  ok(bf.ofType('IFCCARTESIANPOINT').length === 300001 && bf.params(300999)[0][0] === 299999, 'a 20 MB file: every line indexed, the last one read');
  ok(ms < 3000, 'indexed in ' + ms.toFixed(0) + ' ms (scale: 210 MB in about 1.5 s)');
  const af = await openIfcAsync(big);
  ok(af.ix.count === bf.ix.count && ifcWorkerState() === 'main', 'open-async: no Worker in Node → scanned on this thread, same index');
}

// ---------------------------------------------------------------------------
section('I.2 schema tables');
{
  const s4 = schemaFor('IFC4'), s2 = schemaFor('IFC2X3'), s3 = schemaFor('IFC4X3_ADD2');
  ok(s4.entity('IFCWALLSTANDARDCASE').attrs.map((a) => a.name).join() === 'GlobalId,OwnerHistory,Name,Description,ObjectType,ObjectPlacement,Representation,Tag,PredefinedType', 'IFC4 IfcWallStandardCase: 9 attributes in file order (supertypes first)');
  ok(s2.entity('IFCWALLSTANDARDCASE').attrs.length === 8, 'IFC2X3 IfcWallStandardCase: 8 attributes (no PredefinedType)');
  ok(s4.isA('IFCWALLSTANDARDCASE', 'IFCELEMENT') && !s4.isA('IFCPROPERTYSET', 'IFCELEMENT'), 'subtype tests');
  ok(s3.name === 'IFC4X3' && s3.has('IFCROADPART') && s3.has('IFCALIGNMENT') && !s4.has('IFCROADPART'), 'IFC4X3 ADD2 table has the infrastructure entities');
  ok(CONSTANTS.IFCWALL === 2391406946 && CONSTANTS.IFCLABEL === 3258342251 && CONSTANTS.FILE_NAME === 1390159747 && crc32('IFCSPACE') === 3856911033, 'codes are the CRC-32 of the name (the numbers apps already use)');
  ok(s4.entity('IFCSIUNIT').derived.has('Dimensions'), 'derived attributes known (IfcSIUnit.Dimensions is *)');
  const p = s4.entity('IFCCARTESIANPOINTLIST3D').attrs[0].t;
  ok(p.agg === 2 && p.base === 'r' && p.tname === 'IFCLENGTHMEASURE', 'attribute types: CoordList is a list of lists of IfcLengthMeasure');
  const gen = execFileSync(process.execPath, [path.join(ROOT, 'tools/ifc-test/gen-schema.mjs'), '--check'], { encoding: 'utf8' });
  ok(/schema-ifc4x3\.js ok/.test(gen) && /constants\.js ok/.test(gen), 'generated tables match the EXPRESS sources (gen-schema.mjs --check)');
}

// ---------------------------------------------------------------------------
section('I.3 placements, operators, grids, units, georeference');
{
  const f = IfcFile.open(ifc(`
#100=IFCLOCALPLACEMENT($,#101);
#101=IFCAXIS2PLACEMENT3D(#102,#7,#103);
#102=IFCCARTESIANPOINT((1000.,2000.,300.));
#103=IFCDIRECTION((0.,1.,0.));
#110=IFCLOCALPLACEMENT(#100,#111);
#111=IFCAXIS2PLACEMENT3D(#112,$,$);
#112=IFCCARTESIANPOINT((500.,0.,0.));
#120=IFCCARTESIANTRANSFORMATIONOPERATOR3DNONUNIFORM(#121,#122,#6,0.5,#7,$,2.);
#121=IFCDIRECTION((1.,1.,0.));
#122=IFCDIRECTION((-1.,1.,0.));`));
  const g = new GeoCtx(f);
  const w = g.placement(110);
  ok(near(w[12], 1000, 1e-9) && near(w[13], 2500, 1e-9) && near(w[14], 300, 1e-9), 'placement chain: (500,0,0) in a frame turned 90° at (1000,2000,300) → (1000,2500,300)');
  ok(near(w[0], 0, 1e-12) && near(w[1], 1, 1e-12), 'RefDirection (0,1,0) turns x onto y');
  ok(g.lengthUnit === 0.001 && g.angleUnit === 1, 'units: millimetres, radians');
  const op = g.operator(120);
  const s2 = Math.hypot(op[4], op[5], op[6]), s1 = Math.hypot(op[0], op[1], op[2]), s3 = Math.hypot(op[8], op[9], op[10]);
  ok(near(s1, 0.5, 1e-12) && near(s2, 0.5, 1e-12) && near(s3, 2, 1e-12), 'non-uniform operator: Scale2 unset = Scale (0.5); Scale3 2');
  ok(near(op[0], Math.SQRT1_2 * 0.5, 1e-12) && near(op[1], Math.SQRT1_2 * 0.5, 1e-12), 'operator axes normalised (Axis1 (1,1,0))');
  const ft = IfcFile.open(ifc('#100=IFCCONVERSIONBASEDUNIT(#101,.LENGTHUNIT.,\'FOOT\',#102);\n#101=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);\n#102=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#103);\n#103=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#104=IFCCONVERSIONBASEDUNIT(#101,.PLANEANGLEUNIT.,\'DEGREE\',#105);\n#105=IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(0.0174532925199433),#9);').map((c, i, a) => c));
  const ftText = new TextDecoder().decode(ft.bytes).replace('#3=IFCUNITASSIGNMENT((#4,#9));', '#3=IFCUNITASSIGNMENT((#100,#104));');
  const gf = new GeoCtx(IfcFile.open(new TextEncoder().encode(ftText)));
  ok(near(gf.lengthUnit, 0.3048, 1e-12) && near(gf.angleUnit, Math.PI / 180, 1e-12), 'conversion-based units: foot (0.3048 m), degree');
  const grid = path.join(SPEC, 'placements-and-gis-referencing/grid-placement/grid-placement.ifc');
  if (have(grid)) {
    const gg = new GeoCtx(IfcFile.open(new Uint8Array(fs.readFileSync(grid))));
    const m = gg.placement(gg.ref(gg.a(293, 'ObjectPlacement')));
    ok(near(m[12], -14000, 1e-6) && near(m[13], 4000, 1e-6), 'grid placement: column CRE-001 on E/1 = (3000, −12000) in the grid at (−17000, 16000) → (−14000, 4000)');
  }
  const sig = path.join(SPEC, 'alignment-geometries-and-linear-positioning/linear-placement-of-signal/linear-placement-of-signal.ifc');
  if (have(sig)) {
    // IFC4X3 alignment: each referent's station (clothoids, circles, lines, gradient) against the position the authoring
    // tool cached beside it (CartesianPosition)
    const ff = IfcFile.open(new Uint8Array(fs.readFileSync(sig)));
    const gg = new GeoCtx(ff);
    let worst = 0, n = 0;
    for (const lp of ff.ofType('IFCLINEARPLACEMENT')) {
      const cp = gg.ref(gg.a(lp, 'CartesianPosition'));
      if (cp === null) continue;
      const M = linearPlacement(gg, gg.ref(gg.a(lp, 'RelativePlacement'))), C = gg.axis2(cp);
      worst = Math.max(worst, Math.hypot(M[12] - C[12], M[13] - C[13], M[14] - C[14])); n++;
    }
    ok(n === 25 && worst < 0.003, 'linear placement along an alignment: 25 referents within ' + (worst * 1000).toFixed(1) + ' mm of the cached positions');
  }
  {
    // a plain IfcMapConversion's Scale scales heights too (0.5 final sweep: a mm model read heights 1000× too high)
    const geo = (schema, conv) => new GeoCtx(IfcFile.open(new TextEncoder().encode("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('g.ifc','',(''),(''),'','','');\nFILE_SCHEMA(('" + schema + "'));\nENDSEC;\nDATA;\n"
      + "#1=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#2,$);\n#2=IFCAXIS2PLACEMENT3D(#3,$,$);\n#3=IFCCARTESIANPOINT((0.,0.,0.));\n"
      + "#4=IFCPROJECTEDCRS('EPSG:28356',$,$,$,$,$,$);\n#5=" + conv + ";\nENDSEC;\nEND-ISO-10303-21;\n"))).georef();
    const a = geo('IFC4', 'IFCMAPCONVERSION(#1,#4,300000.,6000000.,40.,1.,0.,0.001)');
    ok(near(a.matrix[0], 0.001, 1e-15) && near(a.matrix[5], 0.001, 1e-15) && near(a.matrix[10], 0.001, 1e-15) && a.matrix[14] === 40, 'map conversion Scale 0.001: X, Y and heights scaled alike (3042 mm high → 3.042 m + 40 m)');
    const b = geo('IFC4', 'IFCMAPCONVERSION(#1,#4,300000.,6000000.,40.,1.,0.,$)');
    ok(b.matrix[0] === 1 && b.matrix[10] === 1, 'map conversion without Scale: 1 on every axis');
    const c = geo('IFC4X3_ADD2', 'IFCMAPCONVERSIONSCALED(#1,#4,300000.,6000000.,40.,1.,0.,0.001,0.001,0.002,0.5)');
    ok(near(c.matrix[5], 0.002, 1e-15) && near(c.matrix[10], 0.5, 1e-15), 'IfcMapConversionScaled: its own FactorY and FactorZ');
  }
  const utm = path.join(SPEC, 'placements-and-gis-referencing/geographic-referencing-utm/geographic-referencing-utm.ifc');
  if (have(utm)) {
    const r = new GeoCtx(IfcFile.open(new Uint8Array(fs.readFileSync(utm)))).georef();
    ok(r.crs.name === 'EPSG:25832' && r.eastings === 458657.3 && r.northings === 5438232.25 && near(r.rotation, Math.atan2(0.962691746426, 0.270600445976), 1e-12), 'map conversion: EPSG:25832, eastings, northings, rotation');
  }
}

// ---------------------------------------------------------------------------
section('I.4 curves and profiles');
{
  const area = (shapes) => shapes.reduce((s, sh) => {
    const a = (r) => { let t = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; t += p[0] * q[1] - q[0] * p[1]; } return t / 2; };
    return s + a(sh.outer) + sh.holes.reduce((u, h) => u + a(h), 0);
  }, 0);
  const prof = (line) => { const f = IfcFile.open(ifc('#100=' + line + ';\n#101=IFCAXIS2PLACEMENT2D(#102,$);\n#102=IFCCARTESIANPOINT((0.,0.));')); return profileShapes(new GeoCtx(f), 100); };
  ok(near(area(prof("IFCRECTANGLEPROFILEDEF(.AREA.,$,#101,300.,200.)")), 60000, 1e-6), 'rectangle 300 × 200 = 60000 mm²');
  ok(rel(area(prof("IFCCIRCLEPROFILEDEF(.AREA.,$,#101,100.)")), Math.PI * 1e4, 0.006), 'circle r 100 within 0.6 % of π r² (36 segments)');
  ok(rel(area(prof("IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,#101,100.,10.)")), Math.PI * (1e4 - 8100), 0.006), 'hollow circle: the hole is cut');
  // IPE 220: A = 33.4 cm² in the section tables (2·b·tf + (h − 2tf)·tw + (4 − π)·r²)
  const ipe = area(prof("IFCISHAPEPROFILEDEF(.AREA.,'IPE220',#101,110.,220.,5.9,9.2,12.,$,$)"));
  ok(rel(ipe, 2 * 110 * 9.2 + (220 - 18.4) * 5.9 + (4 - Math.PI) * 144, 0.002) && near(ipe / 100, 33.4, 0.1), 'IPE 220 with root fillets: ' + (ipe / 100).toFixed(2) + ' cm² (tables: 33.4)');
  const hea = area(prof("IFCISHAPEPROFILEDEF(.AREA.,'HEA300',#101,300.,290.,8.5,14.,27.,$,$)"));
  ok(near(hea / 100, 112.5, 0.3), 'HE 300 A: ' + (hea / 100).toFixed(1) + ' cm² (tables: 112.5)');
  const t = area(prof("IFCTSHAPEPROFILEDEF(.AREA.,$,#101,150.,150.,7.1,10.7,15.,$,$,$,$)"));
  ok(rel(t, 150 * 10.7 + (150 - 10.7) * 7.1 + (2 - Math.PI / 2) * 225, 0.002), '½ IPE 300 tee: flange + web + two root fillets');
  ok(near(area(prof("IFCLSHAPEPROFILEDEF(.AREA.,$,#101,100.,80.,10.,$,$,$)")), 100 * 10 + 70 * 10, 1e-6), 'L 100 × 80 × 10 (sharp) = 1700 mm²');
  ok(near(area(prof("IFCUSHAPEPROFILEDEF(.AREA.,$,#101,200.,75.,8.5,11.5,$,$,$)")), 200 * 8.5 + 2 * (75 - 8.5) * 11.5, 1e-6), 'U 200 (sharp): web + two flanges');
  ok(near(area(prof("IFCZSHAPEPROFILEDEF(.AREA.,$,#101,200.,75.,8.,10.,$,$)")), 200 * 8 + 2 * (75 - 8) * 10, 1e-6), 'Z 200 (sharp)');
  ok(near(area(prof("IFCCSHAPEPROFILEDEF(.AREA.,$,#101,200.,70.,3.,20.,$)")), 2 * 70 * 3 + (200 - 6) * 3 + 2 * (20 - 3) * 3, 1e-6), 'C (lipped) 200 × 70 × 3, lips 20');
  ok(near(area(prof("IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,#101,200.,100.,10.,$,$)")), 200 * 100 - 180 * 80, 1e-6), 'hollow rectangle 200 × 100 × 10');
  ok(near(area(prof("IFCTRAPEZIUMPROFILEDEF(.AREA.,$,#101,400.,200.,100.,50.)")), (400 + 200) / 2 * 100, 1e-6), 'trapezium');
  const rr = area(prof("IFCROUNDEDRECTANGLEPROFILEDEF(.AREA.,$,#101,300.,200.,20.)"));
  ok(rel(rr, 60000 - (4 - Math.PI) * 400, 0.001), 'rounded rectangle: four quarter circles');
  // arbitrary with a void, mirrored, derived
  const arb = IfcFile.open(ifc(`#100=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#101,(#105));
#101=IFCPOLYLINE((#110,#111,#112,#113,#110));
#105=IFCPOLYLINE((#114,#115,#116,#117,#114));
#110=IFCCARTESIANPOINT((0.,0.));
#111=IFCCARTESIANPOINT((100.,0.));
#112=IFCCARTESIANPOINT((100.,100.));
#113=IFCCARTESIANPOINT((0.,100.));
#114=IFCCARTESIANPOINT((20.,20.));
#115=IFCCARTESIANPOINT((40.,20.));
#116=IFCCARTESIANPOINT((40.,40.));
#117=IFCCARTESIANPOINT((20.,40.));
#120=IFCMIRROREDPROFILEDEF(.AREA.,$,#100,$,$);`));
  const ga = new GeoCtx(arb);
  ok(near(area(profileShapes(ga, 100)), 10000 - 400, 1e-9), 'arbitrary closed profile with a void: 9600');
  const mir = profileShapes(ga, 120);
  ok(near(area(mir), 9600, 1e-9) && mir[0].outer.every((p) => p[0] <= 0), 'mirrored profile: same area, on the other side of y, still counter-clockwise');
  // trimmed circle in degrees vs radians (buildingSMART spec models)
  for (const k of ['degrees', 'radians']) {
    const p = path.join(SPEC, 'trimmed-curve-parameters/curve-parameters-in-' + k + '/curve-parameters-in-' + k + '.ifc');
    if (!have(p)) continue;
    const ff = IfcFile.open(new Uint8Array(fs.readFileSync(p)));
    const gg = new GeoCtx(ff);
    // the half circle of radius 1000 trimmed 315° → 135° (sense .T.): its ends are 2000 apart, every point 1000 from the centre
    const tc = ff.ofType('IFCTRIMMEDCURVE').find((id) => { const b = gg.ref(gg.a(id, 'BasisCurve')); return ff.type(b) === 'IFCCIRCLE' && gg.num(gg.a(b, 'Radius')) === 1000; });
    const b = gg.ref(gg.a(tc, 'BasisCurve'));
    const cm = gg.axis2(gg.ref(gg.a(b, 'Position')));
    const pts = curvePoints(gg, tc);
    const c = [cm[12], cm[13], cm[14]];
    const d = (p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    const ang = (p) => (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI + 360) % 360;
    ok(pts.length > 10 && pts.every((p) => near(d(p), 1000, 1e-6)) && near(Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]), 2000, 1e-6) && near(ang(pts[0]), 315, 1e-6) && near(ang(pts.at(-1)), 135, 1e-6),
      'trimmed circle with parameters in ' + k + ': 315° → 135°, a half circle (' + pts.length + ' points)');
  }
  const a = arc3([1, 0, 0], [0, 1, 0], [-1, 0, 0]);
  ok(a.length > 10 && a.every((p) => near(Math.hypot(p[0], p[1]), 1, 1e-9)) && a.every((p) => p[1] >= -1e-12), 'arc through three points stays on its circle, on the side of the middle point');
  const tri = triangulate([[0, 0], [10, 0], [10, 5], [8, 5], [8, 1], [6, 1], [6, 5], [4, 5], [4, 1], [2, 1], [2, 5], [0, 5]]);
  ok(tri.length / 3 === 10, 'ear clipping a comb: 12 corners → 10 triangles');
}

// ---------------------------------------------------------------------------
section('I.5 swept solids');
{
  const f = IfcFile.open(ifc(`
#100=IFCEXTRUDEDAREASOLID(#101,#5,#7,2000.);
#101=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,300.,200.);
#110=IFCREVOLVEDAREASOLID(#111,#5,#112,1.5707963267949);
#111=IFCRECTANGLEPROFILEDEF(.AREA.,$,#114,100.,100.);
#112=IFCAXIS1PLACEMENT(#113,#115);
#113=IFCCARTESIANPOINT((0.,0.,0.));
#114=IFCAXIS2PLACEMENT2D(#116,$);
#115=IFCDIRECTION((0.,1.,0.));
#116=IFCCARTESIANPOINT((500.,0.));
#120=IFCSWEPTDISKSOLID(#121,10.,$,$,$);
#121=IFCPOLYLINE((#122,#123,#124));
#122=IFCCARTESIANPOINT((0.,0.,0.));
#123=IFCCARTESIANPOINT((1000.,0.,0.));
#124=IFCCARTESIANPOINT((1000.,1000.,0.));
#130=IFCEXTRUDEDAREASOLID(#101,#5,#131,1000.);
#131=IFCDIRECTION((0.,0.,-1.));
#140=IFCRIGHTCIRCULARCYLINDER(#5,1000.,100.);
#141=IFCBLOCK(#5,100.,200.,300.);
#142=IFCSPHERE(#5,100.);
#150=IFCSWEPTDISKSOLID(#121,10.,6.,$,$);`));
  const g = new GeoCtx(f);
  ok(near(extruded(g, 100).volume(), 300 * 200 * 2000, 1e-3), 'extrusion 300 × 200 × 2000 = 1.2e8 mm³');
  ok(near(extruded(g, 130).volume(), 300 * 200 * 1000, 1e-3), 'extrusion downward: faces still outward (positive volume)');
  // Pappus: area × centroid path (r̄ = 500, quarter turn)
  ok(rel(revolved(g, 110).volume(), 100 * 100 * 500 * Math.PI / 2, 0.01), 'revolution: 100 × 100 at r 500, a quarter turn (Pappus, within 1 %)');
  const sd = sweptDisk(g, 120).volume();
  ok(rel(sd, Math.PI * 100 * 2000, 0.02), 'swept disk r 10 along an L of 2 × 1000 (π r² L within 2 %): ' + sd.toFixed(0));
  ok(rel(sweptDisk(g, 150).volume(), Math.PI * (100 - 36) * 2000, 0.02), 'hollow swept disk (inner radius 6)');
  ok(rel(primitive(g, 140).volume(), Math.PI * 1e4 * 1000, 0.006), 'CSG cylinder');
  ok(near(primitive(g, 141).volume(), 100 * 200 * 300, 1e-3), 'CSG block');
  ok(rel(primitive(g, 142).volume(), 4 / 3 * Math.PI * 1e6, 0.03), 'CSG sphere (within 3 %)');
}

// ---------------------------------------------------------------------------
section('I.6 breps and face sets');
{
  const pts = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  let data = pts.map((p, i) => `#${200 + i}=IFCCARTESIANPOINT((${p.map((x) => x * 1000 + '.').join(',')}));`).join('\n') + '\n';
  faces.forEach((fc, k) => { data += `#${300 + k}=IFCPOLYLOOP((${fc.map((i) => '#' + (200 + i)).join(',')}));\n#${310 + k}=IFCFACEOUTERBOUND(#${300 + k},.T.);\n#${320 + k}=IFCFACE((#${310 + k}));\n`; });
  data += `#330=IFCCLOSEDSHELL((${faces.map((_, k) => '#' + (320 + k)).join(',')}));\n#331=IFCFACETEDBREP(#330);\n`;
  data += `#340=IFCCARTESIANPOINTLIST3D((${pts.map((p) => '(' + p.map((x) => x * 1000 + '.').join(',') + ')').join(',')}));\n`;
  data += `#341=IFCTRIANGULATEDFACESET(#340,$,.T.,(${faces.flatMap((fc) => [[fc[0], fc[1], fc[2]], [fc[0], fc[2], fc[3]]]).map((t) => '(' + t.map((i) => i + 1).join(',') + ')').join(',')}),$);\n`;
  data += faces.map((fc, k) => `#${350 + k}=IFCINDEXEDPOLYGONALFACE((${fc.map((i) => i + 1).join(',')}));`).join('\n') + '\n';
  data += `#360=IFCPOLYGONALFACESET(#340,.T.,(${faces.map((_, k) => '#' + (350 + k)).join(',')}),$);\n`;
  const f = IfcFile.open(ifc(data));
  const geo = new Geometry(f);
  for (const [id, name] of [[331, 'faceted brep'], [341, 'triangulated face set'], [360, 'polygonal face set']]) {
    const m = geo.leaf(id, f.type(id), 0);
    ok(near(m.volume(), 1e9, 1e-3) && m.triangles === 12, name + ': a 1 m cube, 12 triangles, outward');
  }
  const spec = path.join(SPEC, 'tessellated-shape/polygonal-face-tessellation/polygonal-face-tessellation.ifc');
  if (have(spec)) {
    const ff = IfcFile.open(new Uint8Array(fs.readFileSync(spec)));
    const gg = new Geometry(ff);
    const id = gg.products()[0];
    ok(gg.pieces(id).length >= 1, 'buildingSMART polygonal face set sample drawn');
  }
}

// ---------------------------------------------------------------------------
section('I.7 openings, booleans and half-spaces');
{
  const box = (x, y, z, dx, dy, dz) => extrudeShapes([{ outer: [[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy]], holes: [] }], [0, 0, 1], dz).transform([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
  const wall = box(0, 0, 0, 4000, 200, 3000);
  const hole = box(1000, -100, 500, 1000, 400, 1500);
  const cut = subtractAll(wall, [hole]);
  ok(near(cut.volume(), 4000 * 200 * 3000 - 1000 * 200 * 1500, 1e-2), 'wall minus a window opening: exact volume (manifold-3d)');
  const half = clipPlane(box(0, 0, 0, 1, 1, 1), [0, 0, 0.25], [0, 0, 1]);
  ok(near(half.volume(), 0.75, 1e-9), 'half-space clip keeps 0.75 of a unit cube and caps the cut');
  const slant = clipPlane(box(0, 0, 0, 1, 1, 1), [0.5, 0.5, 0.5], [1, 1, 1]);
  ok(near(slant.volume(), 0.5, 1e-9), 'a cube cut through its centre on the diagonal: 0.5');
  // a broken mesh (two copies of one face): openings are still cut from the triangles
  const broken = box(0, 0, 0, 4000, 200, 3000);
  broken.polygon([[[0, 0, 0], [4000, 0, 0], [4000, 0, 3000], [0, 0, 3000]].reverse()]);
  const bc = subtractAll(broken, [hole]);
  ok(bc.triangles > broken.triangles && bc.bounds().max[0] === 4000, 'an element that is not a closed solid gets convex openings cut from its triangles');
  const f = IfcFile.open(ifc(`
#100=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#101,#102);
#101=IFCEXTRUDEDAREASOLID(#103,#5,#7,1000.);
#103=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,1000.,1000.);
#102=IFCHALFSPACESOLID(#104,.F.);
#104=IFCPLANE(#105);
#105=IFCAXIS2PLACEMENT3D(#106,$,$);
#106=IFCCARTESIANPOINT((0.,0.,600.));
#110=IFCBOOLEANRESULT(.DIFFERENCE.,#101,#111);
#111=IFCBLOCK(#112,200.,200.,2000.);
#112=IFCAXIS2PLACEMENT3D(#113,$,$);
#113=IFCCARTESIANPOINT((-100.,-100.,-500.));
#120=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#101,#121);
#121=IFCPOLYGONALBOUNDEDHALFSPACE(#104,.F.,#5,#122);
#122=IFCPOLYLINE((#123,#124,#125,#126,#123));
#123=IFCCARTESIANPOINT((0.,-600.));
#124=IFCCARTESIANPOINT((600.,-600.));
#125=IFCCARTESIANPOINT((600.,600.));
#126=IFCCARTESIANPOINT((0.,600.));`));
  const geo = new Geometry(f);
  // AgreementFlag .F.: the plane's normal (+z) points into the half-space's material → keep below z 600
  ok(near(geo.leaf(100, 'IFCBOOLEANCLIPPINGRESULT', 0).volume(), 1000 * 1000 * 600, 1), 'IfcHalfSpaceSolid (AgreementFlag .F.) cuts a 1 m cube at 600 mm');
  ok(near(geo.leaf(110, 'IFCBOOLEANRESULT', 0).volume(), 1e9 - 200 * 200 * 1000, 1), 'IfcBooleanResult: a 200 × 200 shaft through the cube');
  ok(near(geo.leaf(120, 'IFCBOOLEANCLIPPINGRESULT', 0).volume(), 1e9 - 500 * 1000 * 400, 1), 'IfcPolygonalBoundedHalfSpace: only the part over the boundary (x 0–500) is cut');
  for (const [file, check] of [
    ['fixed-reference-swept-area-solid', (m) => near(m.bounds().max[0] - m.bounds().min[0], 300, 1) ? '' : 'length ' + (m.bounds().max[0] - m.bounds().min[0]).toFixed(1)],
    ['sectioned-solid-horizontal', (m) => (m.volume() > 0 ? '' : 'empty')],
  ]) {
    const p = path.join(SPEC, 'alignment-geometries-and-linear-positioning', file, file + '.ifc');
    if (!have(p)) continue;
    const ff = IfcFile.open(new Uint8Array(fs.readFileSync(p)));
    const gg = new Geometry(ff);
    const prod = gg.products().find((x) => ff.type(x) === 'IFCBUILTELEMENT');
    const pcs = prod ? gg.pieces(prod) : [];
    const why = pcs.length ? check(gg.mesh(pcs[0].geomId)) : 'not drawn';
    ok(!why, file + ': drawn along its alignment' + (file.startsWith('fixed') ? ' from station 300 m to 600 m' : ' between its two sections') + (why ? ' (' + why + ')' : ''));
  }
  const fz = path.join(TESTFILES, 'samples/AC20-FZK-Haus.ifc');
  if (have(fz)) {
    const ff = IfcFile.open(new Uint8Array(fs.readFileSync(fz)));
    const gg = new Geometry(ff);
    let pieces = 0;
    for (const p of gg.products()) pieces += gg.pieces(p).length;
    ok(pieces > 200 && gg.notes.size === 0, 'FZK-Haus (Archicad): every opening and half-space cut, no notes', JSON.stringify([...gg.notes]));
  }
}

// ---------------------------------------------------------------------------
section('I.9 properties, types and the spatial tree');
{
  const fz = path.join(TESTFILES, 'samples/AC20-FZK-Haus.ifc');
  if (have(fz)) {
    const api = new W.IfcAPI(); await api.Init({ manifold: M });
    const mid = api.OpenModel(new Uint8Array(fs.readFileSync(fz)));
    const tree = await api.properties.getSpatialStructure(mid);
    const storeys = [];
    (function walk(n) { if (n.type === 'IfcBuildingStorey') storeys.push(n); for (const c of n.children) walk(c); })(tree);
    ok(tree.type === 'IFCPROJECT' && storeys.length === 2, 'spatial tree: project → site → building → 2 storeys');
    const wall = 15042;
    const sets = await api.properties.getPropertySets(mid, wall, true);
    ok(sets.length > 0 && sets.some((s) => s.Name?.value === 'Pset_WallCommon') && sets.every((s) => Array.isArray(s.HasProperties) || Array.isArray(s.Quantities)), 'property sets of a wall, flattened (Pset_WallCommon with its properties)');
    const types = await api.properties.getTypeProperties(mid, wall, true);
    ok(Array.isArray(types), 'type properties (none or more)');
    const line = api.GetLine(mid, wall);
    ok(line.constructor.name === 'IfcWallStandardCase' && line.Name.value === 'Wand-Int-ERDG-4' && line.OwnerHistory.type === 5, 'a line: class name, labels { type, name, value }, references { type: 5, value }');
    const flat = api.GetLine(mid, line.ObjectPlacement.value, true);
    ok(flat.RelativePlacement.Location.Coordinates.length === 3, 'flatten: references replaced by their lines, nested');
  }
}

// ---------------------------------------------------------------------------
section('I.10 writing and saving');
{
  const api = new W.IfcAPI(); await api.Init({ manifold: M });
  const mid = api.OpenModel(ifc('#100=IFCWALL(\'2O2Fr$t4X7Zf8NOew3FNbT\',$,\'Old\',$,$,$,$,$,$);\n#101=IFCPROPERTYSINGLEVALUE(\'Width\',$,IFCLENGTHMEASURE(200.),$);'));
  const w = api.GetLine(mid, 100);
  w.Name.value = 'Nouvelle façade — 1/2 \'B\'';
  api.WriteLine(mid, w);
  const p = api.CreateIfcEntity(mid, W.IFCPROPERTYSINGLEVALUE, api.CreateIfcType(mid, W.IFCIDENTIFIER, 'FireRating'), null, api.CreateIfcType(mid, W.IFCLABEL, 'EI 60'), null);
  ok(p.expressID === -1, 'a created entity has no id until it is written');
  api.WriteLine(mid, p);
  ok(p.expressID === 102, 'written: the next free id (102)');
  const len = api.CreateIfcEntity(mid, W.IFCPROPERTYSINGLEVALUE, api.CreateIfcType(mid, W.IFCIDENTIFIER, 'Height'), null, api.CreateIfcType(mid, W.IFCLENGTHMEASURE, 3000), null);
  api.WriteLine(mid, len);
  const ps = api.CreateIfcEntity(mid, W.IFCPROPERTYSET, api.CreateIFCGloballyUniqueId(mid), null, api.CreateIfcType(mid, W.IFCLABEL, 'Pset_Test'), null, [new W.Handle(101), new W.Handle(p.expressID), new W.Handle(len.expressID)]);
  api.WriteLine(mid, ps);
  // #1986: a value made as another defined type than its attribute's (an IfcLabel for Tag : IfcIdentifier, for Description : IfcText) is written bare
  const tagged = api.CreateIfcEntity(mid, W.IFCWALL, api.CreateIFCGloballyUniqueId(mid), null, api.CreateIfcType(mid, W.IFCLABEL, 'W-1'), api.CreateIfcType(mid, W.IFCLABEL, 'Said as a label'), null, null, null, api.CreateIfcType(mid, W.IFCLABEL, 'B-1'), null);
  api.WriteLine(mid, tagged);
  ok(/^[0-9A-Za-z_$]{22}$/.test(ps.GlobalId.value) && '0123'.includes(ps.GlobalId.value[0]), 'GUIDs: 22 characters of the IFC base-64 alphabet, first 0–3');
  api.DeleteLine(mid, 101);
  const bytes = api.SaveModel(mid);
  const text = new TextDecoder().decode(bytes);
  ok(/#103=IFCPROPERTYSINGLEVALUE\('Height',\$,IFCLENGTHMEASURE\(3000\.\),\$\);/.test(text), 'a REAL is written with its point: IFCLENGTHMEASURE(3000.)');
  ok(text.includes("'Nouvelle fa\\X2\\00E7\\X0\\ade \\X2\\2014\\X0\\ 1/2 ''B'''"), 'edited name written with Part 21 escapes');
  ok(!/^#101=/m.test(text), 'a deleted line is gone');
  ok(new RegExp('#' + tagged.expressID + "=IFCWALL\\('[^']{22}',\\$,'W-1','Said as a label',\\$,\\$,\\$,'B-1',\\$\\);").test(text) && /IFCPROPERTYSINGLEVALUE\('FireRating',\$,IFCLABEL\('EI 60'\),\$\)/.test(text),
    '#1986: Tag and Description made as IfcLabel are written as plain strings; a property value (a SELECT) keeps IFCLABEL(...)');
  const mid2 = api.OpenModel(bytes);
  const back = api.GetLine(mid2, 100);
  ok(back.Name.value === 'Nouvelle façade — 1/2 \'B\'', 'reopened: the name reads back exactly');
  const pset = api.GetLine(mid2, ps.expressID, true);
  ok(pset.HasProperties.length === 3 && pset.HasProperties[0].type === 5 && !pset.HasProperties[0].NominalValue && pset.HasProperties[1].NominalValue.value === 'EI 60' && pset.HasProperties[2].NominalValue.value === 3000, 'reopened: the new property set with its values (the deleted one is a dangling reference, as written)');
  const t0 = new TextDecoder().decode(ifc(''));
  const unchanged = new TextDecoder().decode(IfcFile.open(ifc('')).save({ timeStamp: null }));
  ok(unchanged.split('DATA;')[1] === t0.split('DATA;')[1].replace(/\n\n/g, '\n'), 'an unchanged file saves its DATA section line for line');
  const fz = path.join(TESTFILES, 'samples/Ifc2x3_Duplex_Architecture.ifc');
  if (have(fz)) {
    const orig = new Uint8Array(fs.readFileSync(fz));
    const a = IfcFile.open(orig), b = IfcFile.open(a.save());
    let same = 0, n = 0;
    for (const id of a.ids()) { n++; if (JSON.stringify(a.params(id)) === JSON.stringify(b.params(id))) same++; }
    ok(same === n && n > 38000, 'Duplex (IFC2X3, ' + n + ' lines): saved and reopened, every line identical');
  }
}

// ---------------------------------------------------------------------------
section('I.11 the web-ifc call surface');
{
  const api = new W.IfcAPI(); await api.Init({ manifold: M });
  const mid = api.OpenModel(ifc(`#100=IFCWALL('2O2Fr$t4X7Zf8NOew3FNbT',$,'W',$,$,#101,#104,$,$);
#101=IFCLOCALPLACEMENT($,#5);
#102=IFCEXTRUDEDAREASOLID(#103,#5,#7,3000.);
#103=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4000.,200.);
#104=IFCPRODUCTDEFINITIONSHAPE($,$,(#105));
#105=IFCSHAPEREPRESENTATION(#2,'Body','SweptSolid',(#102));`), { COORDINATE_TO_ORIGIN: true });
  const v = api.GetLineIDsWithType(mid, W.IFCWALL);
  ok(v.size() === 1 && v.get(0) === 100, 'vectors: size() and get(i)');
  ok(api.GetModelSchema(mid) === 'IFC4' && api.GetNameFromTypeCode(W.IFCWALL) === 'IfcWall' && api.IsIfcElement(W.IFCWALL) && !api.IsIfcElement(W.IFCPROPERTYSET), 'schema, names from codes, IsIfcElement');
  ok(api.GetHeaderLine(mid, W.FILE_NAME).arguments[0].value === 't.ifc', 'header lines');
  let got = null;
  api.StreamAllMeshes(mid, (m) => { got = m; });
  const pg = got.geometries.get(0);
  const g = api.GetGeometry(mid, pg.geometryExpressID);
  const verts = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
  const m = pg.flatTransformation, C = api.GetCoordinationMatrix(mid);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < verts.length; k += 6) for (let r = 0; r < 3; r++) { const x = m[r] * verts[k] + m[4 + r] * verts[k + 1] + m[8 + r] * verts[k + 2] + m[12 + r] - C[12 + r]; lo[r] = Math.min(lo[r], x); hi[r] = Math.max(hi[r], x); }
  ok(got.expressID === 100 && verts instanceof Float32Array && verts.length % 6 === 0, 'StreamAllMeshes: expressID, interleaved Float32 x y z nx ny nz');
  ok(near(hi[0] - lo[0], 4, 1e-6) && near(hi[1] - lo[1], 3, 1e-6) && near(hi[2] - lo[2], 0.2, 1e-6), 'flatTransformation: metres, Y up (4 m long, 3 m high, 0.2 m thick)');
  ok(near(lo[1], 0, 1e-6) && near(hi[2], 0.1, 1e-6), 'world position after undoing the coordination matrix (Z up → Y up: y = z, z = −y)');
  ok(JSON.stringify(api.GetWorldTransformMatrix(mid, 101)) === JSON.stringify([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 'GetWorldTransformMatrix: file units, Z up');
}

// ---------------------------------------------------------------------------
if (process.argv.includes('--apps')) {
  section('I.11 BimCraft and DetailCraft tests on cc-ifc (swap.mjs)');
  const run = (args) => { try { return { out: execFileSync(process.execPath, ['--import', path.join(ROOT, 'tools/ifc-test/swap.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }), code: 0 }; } catch (e) { return { out: String(e.stdout || '') + String(e.stderr || ''), code: e.status }; } };
  for (const mode of ['edit', 'library', 'clipboard', 'vis', 'elements', 'tree', 'color', 'federation', 'measure', 'bcf', 'find', 'clash', 'checks', 'qto', 'compare', 'handoff', '4d']) {
    const r = run(['bin/test-bimcraft.mjs', '--' + mode]);
    const last = r.out.trim().split('\n').pop();
    ok(r.code === 0 && /passed/.test(last) && !/[1-9]\d* failed/.test(last), 'bin/test-bimcraft.mjs --' + mode + ': ' + last);
  }
  const d = run(['bin/test-detailcraft.mjs']);
  const last = d.out.trim().split('\n').filter((l) => /passed/.test(l)).pop() || d.out.trim().split('\n').pop();
  ok(d.code === 0 && / 0 failed/.test(last), 'bin/test-detailcraft.mjs: ' + last);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
